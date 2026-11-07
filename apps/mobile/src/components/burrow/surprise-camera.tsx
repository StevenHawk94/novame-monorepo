import {useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,AppState,Linking,Platform,StyleSheet,Text,View} from 'react-native';
import {CameraView,useCameraPermissions} from 'expo-camera';
import * as FS from 'expo-file-system/legacy';
import {useFocusEffect} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Pressable} from '@/components/ui/feedback-pressable';
import {BurrowBackButton} from './burrow-back-button';
import {Image} from './burrow-image';
import {sessionEpoch} from '@/lib/session-lifecycle';
import {cutoutSurpriseHead,cancelSurpriseHead,surpriseHeadError} from '@/lib/surprise-head-cutout';
import {withDeadline} from '@/lib/async-lifecycle';
import {haptics} from '@/lib/haptics';
import type {SurpriseFrame} from '@/lib/surprise-api';

/** Surprise-only still capture. No gallery, live ML or frame overlay. Existing
 * Plushie/room-photo camera and shared editor are deliberately not imported. */
export function SurpriseCamera({onDone,onBack}:{frame:SurpriseFrame;onDone:(uri:string)=>Promise<void>;onBack?:()=>void}){
 const insets=useSafeAreaInsets(),camera=useRef<CameraView>(null),alive=useRef(true),focused=useRef(true),epoch=useRef(sessionEpoch()),operation=useRef(0),lock=useRef(false),switching=useRef(false);
 const [permission,ask,get]=useCameraPermissions(),asked=useRef(false),asking=useRef(false);
 const [active,setActive]=useState(AppState.currentState==='active'),[front,setFront]=useState(true),[ready,setReady]=useState(false),[failed,setFailed]=useState(false),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[frozen,setFrozen]=useState<string>(),[error,setError]=useState('');
 const captured=useRef<string|undefined>(undefined);
 const removeCapture=(uri=captured.current)=>{if(uri&&FS.cacheDirectory&&uri.startsWith(FS.cacheDirectory))void FS.deleteAsync(uri,{idempotent:true}).catch(()=>{});if(uri===captured.current)captured.current=undefined;};
 const current=(request:number)=>alive.current&&focused.current&&epoch.current===sessionEpoch()&&operation.current===request&&AppState.currentState==='active';
 const cancel=()=>{operation.current++;cancelSurpriseHead();};
 const retry=()=>{cancel();removeCapture();setFrozen(undefined);setBusy(false);lock.current=false;switching.current=false;setReady(false);setFailed(false);setError('');setRevision(n=>n+1);};
 useFocusEffect(useCallback(()=>{focused.current=true;setActive(AppState.currentState==='active');void get().catch(()=>{});return()=>{focused.current=false;cancel();setReady(false);};},[get]));
 useEffect(()=>{alive.current=true;const sub=AppState.addEventListener('change',state=>{setActive(state==='active');if(state!=='active'){cancel();setReady(false);setRevision(n=>n+1);}else{void get().catch(()=>{});}});return()=>{alive.current=false;cancel();removeCapture();sub.remove();};},[get]);
 async function permissionRequest(){if(asking.current)return;asking.current=true;try{await ask();}catch{setError('Camera permission could not be requested. Please try again.');}finally{asking.current=false;}}
 useEffect(()=>{if(permission&&!permission.granted&&permission.canAskAgain&&!asked.current&&active){asked.current=true;void permissionRequest();}},[permission,active]);
 const running=active&&focused.current&&!!permission?.granted&&!frozen&&!failed;
 const lens=`${revision}:${front}`;const live=useRef({lens,running});live.current={lens,running};
 useEffect(()=>{if(!running||ready)return;const timeout=setTimeout(()=>{setFailed(true);setError('Camera did not start. Please retry.');},8000);return()=>clearTimeout(timeout);},[running,ready,lens]);
 async function capture(){
  if(lock.current||switching.current||!ready||!running||!camera.current)return;
  lock.current=true;setBusy(true);setError('');const request=++operation.current;void haptics.medium();
  try{
   const pending=camera.current.takePictureAsync({quality:.9,exif:false}).then(photo=>{if(photo&&!current(request))removeCapture(photo.uri);return photo;});
   const photo=await withDeadline(pending,10000);if(!photo||!current(request))return;
   captured.current=photo.uri;
   setFrozen(photo.uri);
   const head=await cutoutSurpriseHead(photo.uri,()=>current(request));if(!current(request))return;
   await onDone(head.uri);removeCapture(photo.uri);
  }catch(error){if(current(request)){setError(surpriseHeadError(error));operation.current++;}}
  finally{lock.current=false;if(alive.current&&epoch.current===sessionEpoch())setBusy(false);}
 }
 function flip(){if(lock.current||switching.current||!ready)return;switching.current=true;setReady(false);setFront(n=>!n);}
 return <View style={s.root}>
  {frozen?<Image source={{uri:frozen}} style={StyleSheet.absoluteFill} contentFit="cover"/>:running?<CameraView key={Platform.OS==='android'?String(revision):lens} ref={camera} style={StyleSheet.absoluteFill} facing={front?'front':'back'} mirror={front} active mode="picture" onCameraReady={()=>{if(live.current.lens===lens&&live.current.running){switching.current=false;setReady(true);}}} onMountError={()=>{if(live.current.lens===lens)setFailed(true);}}/>:null}
  <View pointerEvents="none" style={s.guideArea}><View style={s.outline}/></View>
  <View style={[s.header,{top:insets.top+12}]}><BurrowBackButton light onPress={()=>{cancel();onBack?.();}}/><Text style={s.title}>{frozen&&busy?'Making your cutout…':'Take a selfie'}</Text><View style={{width:44}}/></View>
  {busy&&frozen&&<View style={s.processing}><ActivityIndicator color="#FFF0DA"/><Text style={s.copy}>Keeping just your head</Text></View>}
  <View style={[s.controls,{paddingBottom:insets.bottom+20}]}>
   <Text style={s.copy}>Find good light and a simple background.{ '\n' }Keep your hair and chin inside the outline.</Text>
   {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
   {!permission?.granted?<Pressable onPress={()=>permission?.canAskAgain?void permissionRequest():void Linking.openSettings()} style={s.button}><Text style={s.buttonText}>Allow camera access</Text></Pressable>:failed||frozen&&!busy?<Pressable accessibilityLabel="Retake photo" onPress={retry} style={s.button}><Text style={s.buttonText}>Try again</Text></Pressable>:<View style={s.row}><View style={{width:76}}/><Pressable accessibilityRole="button" accessibilityLabel="Take selfie" onPress={()=>void capture()} disabled={busy||!ready} style={[s.shutter,(busy||!ready)&&{opacity:.5}]}>{busy?<ActivityIndicator color="#4A2917"/>:<View style={s.inner}/>}</Pressable><Pressable accessibilityRole="button" accessibilityLabel="Flip camera" onPress={flip} disabled={busy||!ready} style={s.flip}><Text style={s.copy}>↻</Text></Pressable></View>}
  </View>
 </View>;
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:'#281A10'},header:{position:'absolute',left:20,right:20,flexDirection:'row',alignItems:'center',gap:10},title:{flex:1,fontSize:23,fontWeight:'800',textAlign:'center',color:'#FFF0DA'},guideArea:{...StyleSheet.absoluteFillObject,alignItems:'center',justifyContent:'center',paddingBottom:100},outline:{width:'72%',aspectRatio:.73,borderWidth:2,borderStyle:'dashed',borderColor:'#FFF0DA',borderRadius:1000},controls:{position:'absolute',left:0,right:0,bottom:0,gap:16,paddingHorizontal:24,paddingTop:20,backgroundColor:'#281A10CC'},copy:{fontSize:17,lineHeight:24,color:'#FFF0DA',textAlign:'center'},error:{color:'#FFCCB5',fontSize:15,lineHeight:21,textAlign:'center'},processing:{position:'absolute',top:'48%',alignSelf:'center',gap:12,padding:22,borderRadius:20,backgroundColor:'#281A10DD'},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-around'},shutter:{width:76,height:76,borderRadius:38,borderWidth:4,borderColor:'#CBB8A0',backgroundColor:'#FFF8EC',alignItems:'center',justifyContent:'center'},inner:{width:60,height:60,borderRadius:30,borderWidth:1,borderColor:'#CAB59A'},flip:{width:76,height:76,alignItems:'center',justifyContent:'center'},button:{height:54,borderRadius:28,backgroundColor:'#FFF0DA',alignItems:'center',justifyContent:'center'},buttonText:{fontSize:18,fontWeight:'700',color:'#4A2917'}});
