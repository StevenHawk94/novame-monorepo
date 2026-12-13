import {Canvas,Group,Image as SkiaImage,ImageSVG,useImage} from '@shopify/react-native-skia';
import {frameAperture} from '@/lib/surprise-frame-art';
import {SURPRISE_DEFAULT_FACE} from '@/lib/surprise-frame-assets';
import {memo,useMemo,useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,AppState,Linking,Platform,StyleSheet,Text,View} from 'react-native';
import {Feather} from '@expo/vector-icons';
import {CameraView,useCameraPermissions} from 'expo-camera';
import * as FS from 'expo-file-system/legacy';
import {useFocusEffect} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Pressable} from '@/components/ui/feedback-pressable';
import {BurrowBackButton} from './burrow-back-button';
import {Image} from './burrow-image';
import {sessionEpoch} from '@/lib/session-lifecycle';
import {cameraFrameLayout,type GiftFrame} from '@/lib/surprise-studio-frame';
import {pickRoomPhoto} from './room-photo';
import {studioFrameArt} from '@/lib/surprise-studio-frame';
import {withDeadline} from '@/lib/async-lifecycle';

import {surpriseCaptureSize} from '@/lib/surprise-capture-size';
import {haptics} from '@/lib/haptics';
import type {SurpriseFrame} from '@/lib/surprise-api';

export type CaptureOpening={x:number;y:number;width:number;height:number;viewWidth:number;viewHeight:number};
export const FrameIllustration=memo(function FrameIllustration({frame,width,height,sample=false}:{frame:GiftFrame;width:number;height:number;sample?:boolean}){
 const svg=studioFrameArt(frame);
 const face=useImage(sample?SURPRISE_DEFAULT_FACE:null);
 const [, ,w,h]=frame.box,[x,y,hw,hh]=frame.hole;
 const scale=Math.min(width/w,height/h),d=frame.sampleDiameter;
 const clip=useMemo(()=>sample?frameAperture(frame):undefined,[sample,frame]);
 return <Canvas pointerEvents="none" style={{width,height}}>
   <Group transform={[{translateX:(width-w*scale)/2},{translateY:(height-h*scale)/2},{scale}]}>
     {face&&clip&&<Group clip={clip}><SkiaImage image={face} x={x+(hw-d)/2} y={y+(hh-d)/2} width={d} height={d} fit="fill"/></Group>}
     {svg&&<ImageSVG svg={svg} width={w} height={h}/>}
   </Group>
 </Canvas>;
});
export function SurpriseCamera({onDone,onBack,onPresent,studioFrame}:{onPresent?:(state:'preview'|'unavailable')=>void;frame?:SurpriseFrame;studioFrame?:GiftFrame;onDone:(uri:string,opening?:CaptureOpening)=>Promise<void>;onBack?:()=>void}){
 const [bounds,setBounds]=useState({width:0,height:0});
 const layout=studioFrame?cameraFrameLayout(studioFrame,bounds.width,bounds.height):undefined;
 const {width,height,left,top}=layout??{width:0,height:0,left:0,top:0};
 const insets=useSafeAreaInsets(),camera=useRef<CameraView>(null),alive=useRef(true),focused=useRef(true),epoch=useRef(sessionEpoch()),operation=useRef(0),lock=useRef(false),switching=useRef(false);
 const [permission,ask,get]=useCameraPermissions(),asked=useRef(false),asking=useRef(false);
 const [active,setActive]=useState(AppState.currentState==='active'),[front,setFront]=useState(true),[ready,setReady]=useState(false),[failed,setFailed]=useState(false),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[frozen,setFrozen]=useState<string>(),[error,setError]=useState('');
 const [pictureSize,setPictureSize]=useState<string>();
 const captured=useRef<string|undefined>(undefined);
 const removeCapture=(uri=captured.current)=>{if(uri&&FS.cacheDirectory&&uri.startsWith(FS.cacheDirectory))void FS.deleteAsync(uri,{idempotent:true}).catch(()=>{});if(uri===captured.current)captured.current=undefined;};
 const current=(request:number)=>alive.current&&focused.current&&epoch.current===sessionEpoch()&&operation.current===request&&AppState.currentState==='active';
 const cancel=()=>{operation.current++;};
 const retry=()=>{cancel();removeCapture();setFrozen(undefined);setBusy(false);lock.current=false;switching.current=false;setReady(false);setFailed(false);setError('');setRevision(n=>n+1);};
 useFocusEffect(useCallback(()=>{focused.current=true;setActive(AppState.currentState==='active');void get().catch(()=>{});return()=>{focused.current=false;cancel();setReady(false);};},[get]));
 useEffect(()=>{alive.current=true;const sub=AppState.addEventListener('change',state=>{setActive(state==='active');if(state!=='active'){cancel();setReady(false);setRevision(n=>n+1);}else{void get().catch(()=>{});}});return()=>{alive.current=false;cancel();removeCapture();sub.remove();};},[get]);
 async function permissionRequest(){if(asking.current)return;asking.current=true;try{const response=await ask();if(!response.granted)setError('Camera access is needed to take a photo.');}catch{setError('Camera permission could not be requested. Please try again.');}finally{asking.current=false;}}
 useEffect(()=>{if(permission&&!permission.granted&&permission.canAskAgain&&!asked.current&&active){asked.current=true;void permissionRequest();}},[permission,active]);
 useEffect(()=>{
   if(failed||error||permission&&!permission.granted&&!permission.canAskAgain){onPresent?.('unavailable');return;}
   if(!onPresent||!ready||!bounds.width)return;
   const frame=requestAnimationFrame(()=>onPresent?.('preview'));
   return ()=>cancelAnimationFrame(frame);
 },[ready,failed,error,permission,bounds.width,onPresent]);
 const running=active&&focused.current&&!!permission?.granted&&!frozen&&!failed;
 const lens=`${revision}:${front}`;const live=useRef({lens,running});live.current={lens,running};
 useEffect(()=>{if(!running||ready)return;const timeout=setTimeout(()=>{setFailed(true);setError('Camera did not start. Please retry.');},8000);return()=>clearTimeout(timeout);},[running,ready,lens]);
 async function capture(){
  if(lock.current||switching.current||!ready||!running||!camera.current)return;
  lock.current=true;setBusy(true);setError('');const request=++operation.current;void haptics.medium();
  try{
   const lens=camera.current,options={quality:.9,exif:false};
   const pending=lens.takePictureAsync(options).catch(async(reason:unknown)=>{
     // AVFoundation can reject the first exposure while the new lens warms up.
     // Retry only a definitive native refusal, within the original shutter intent.
     if(!studioFrame||Platform.OS!=='ios'||typeof reason!=='object'||!reason||!('message' in reason)||reason.message!=='Image could not be captured')throw reason;
     await new Promise(resolve=>setTimeout(resolve,300));
     if(!current(request)||camera.current!==lens)throw reason;
     return lens.takePictureAsync(options);
   }).then(photo=>{if(photo&&!current(request))removeCapture(photo.uri);return photo;});
   const photo=await withDeadline(pending,10000);if(!photo||!current(request))return;
   captured.current=photo.uri;
   setFrozen(photo.uri);
   await onDone(photo.uri,layout?.opening);
   removeCapture(photo.uri);
  }catch{if(current(request)){setError('Could not prepare the photo. Please try again.');operation.current++;}}
  finally{lock.current=false;if(alive.current&&epoch.current===sessionEpoch())setBusy(false);}
 }
 async function cameraReady(lensKey:string){
  const view=camera.current;if(!view||live.current.lens!==lensKey||!live.current.running)return;
  // iOS starts its native session with the requested lens and photo preset.
  // Changing the preset after the ready callback races the first shutter press.
  if(studioFrame&&Platform.OS==='ios'){switching.current=false;setReady(true);return;}
  if(!view.getAvailablePictureSizesAsync){if(live.current.lens===lensKey&&live.current.running){switching.current=false;setReady(true);}return;}
  try{const sizes=await withDeadline(view.getAvailablePictureSizesAsync(),1500);
    if(live.current.lens===lensKey&&live.current.running&&!lock.current)setPictureSize(surpriseCaptureSize(sizes));
  }catch{/* Unsupported preset query keeps the device default. */}
  if(live.current.lens===lensKey&&live.current.running){switching.current=false;setReady(true);}
 }
 function flip(){if(lock.current||switching.current||!ready)return;switching.current=true;setReady(false);setPictureSize(undefined);setFront(n=>!n);}
 async function library(){
  if(lock.current)return;
  lock.current=true;setBusy(true);
  try{const picked=await pickRoomPhoto('library');if(picked&&alive.current&&focused.current&&epoch.current===sessionEpoch())await onDone(picked.uri);}
  catch{if(alive.current)setError('Could not open the photo. Please try again.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 return <View style={s.root} onLayout={event=>setBounds(event.nativeEvent.layout)}>
  {frozen?<Image source={{uri:frozen}} style={StyleSheet.absoluteFill} contentFit="cover"/>:running?<CameraView key={Platform.OS==='android'?String(revision):lens} ref={camera} style={StyleSheet.absoluteFill} facing={front?'front':'back'} mirror={front} active mode="picture" pictureSize={pictureSize} onCameraReady={()=>{void cameraReady(lens);}} onMountError={()=>{if(live.current.lens===lens)setFailed(true);}}/>:null}
  <View pointerEvents="none" style={{position:"absolute",left,top}}>{studioFrame&&width>0&&<FrameIllustration frame={studioFrame} width={width} height={height}/>}</View>
  <View style={[s.header,{top:insets.top+12}]}><BurrowBackButton light onPress={()=>{cancel();onBack?.();}}/><Text style={s.title}>{studioFrame?'':'Take a photo'}</Text><View style={{width:44}}/></View>
  {busy&&frozen&&<View style={s.processing}><ActivityIndicator color="#FFF0DA"/><Text style={s.copy}>Preparing your photo</Text></View>}
  <View style={[s.controls,{paddingBottom:insets.bottom+20}]}>
   <Text style={s.copy}>Fit your face in the frame.</Text>

   {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
   {(!permission?.granted||failed)&&<Pressable accessibilityRole="button" accessibilityLabel="Upload photo" style={s.flip} disabled={busy} onPress={()=>void library()}><Feather name="image" size={26} color="white"/><Text style={s.controlLabel}>Upload photo</Text></Pressable>}
   {!permission?.granted?<Pressable onPress={()=>permission?.canAskAgain?void permissionRequest():void Linking.openSettings()} style={s.button}><Text style={s.buttonText}>Allow camera access</Text></Pressable>:failed||frozen&&!busy?<Pressable accessibilityLabel="Retake photo" onPress={retry} style={s.button}><Text style={s.buttonText}>Try again</Text></Pressable>:<View style={s.row}><Pressable accessibilityRole="button" accessibilityLabel="Upload photo" style={[s.flip,s.side]} disabled={busy} onPress={()=>void library()}><Feather name="image" size={26} color="white"/><Text style={s.controlLabel}>Upload photo</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Take selfie" onPress={()=>void capture()} disabled={busy||!ready} style={[s.shutter,(busy||!ready)&&{opacity:.5}]}>{busy?<ActivityIndicator color="#4A2917"/>:<View style={s.inner}/>}</Pressable><Pressable accessibilityRole="button" accessibilityLabel="Flip camera" onPress={flip} disabled={busy||!ready} style={[s.flip,s.side]}><Feather name="refresh-cw" size={25} color="white"/><Text style={s.controlLabel}>Flip camera</Text></Pressable></View>}
  </View>
 </View>;
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:'#281A10'},header:{position:'absolute',left:20,right:20,flexDirection:'row',alignItems:'center',gap:10},title:{flex:1,fontSize:23,fontWeight:'800',textAlign:'center',color:'#FFF0DA'},guideArea:{...StyleSheet.absoluteFillObject,alignItems:'center',justifyContent:'center',paddingBottom:100},outline:{width:'72%',aspectRatio:.73,borderWidth:2,borderStyle:'dashed',borderColor:'#FFF0DA',borderRadius:1000},controls:{position:'absolute',left:0,right:0,bottom:0,gap:16,paddingHorizontal:24,paddingTop:20,backgroundColor:'transparent'},controlLabel:{textAlign:'center',color:'white',fontWeight:'600',textShadowColor:'#281A10',textShadowRadius:3,fontSize:12},copy:{textShadowColor:'#281A10',textShadowRadius:3,fontSize:17,lineHeight:24,color:'#FFF0DA',textAlign:'center'},error:{color:'#FFCCB5',fontSize:15,lineHeight:21,textAlign:'center'},processing:{position:'absolute',top:'48%',alignSelf:'center',gap:12,padding:22,borderRadius:20,backgroundColor:'#281A10DD'},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-around'},shutter:{width:76,height:76,borderRadius:38,borderWidth:4,borderColor:'#CBB8A0',backgroundColor:'#FFF8EC',alignItems:'center',justifyContent:'center'},inner:{width:60,height:60,borderRadius:30,borderWidth:1,borderColor:'#CAB59A'},side:{flex:1},flip:{alignSelf:'center',minWidth:76,minHeight:76,alignItems:'center',justifyContent:'center'},button:{height:54,borderRadius:28,backgroundColor:'#FFF0DA',alignItems:'center',justifyContent:'center'},buttonText:{fontSize:18,fontWeight:'700',color:'#4A2917'}});
