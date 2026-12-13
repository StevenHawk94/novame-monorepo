import {useEffect,useId,useRef,useState} from 'react';
import {Text,TextInput,View,StyleSheet,Platform} from 'react-native';
import {Gesture,GestureDetector,GestureHandlerRootView} from 'react-native-gesture-handler';
import Animated,{runOnJS,useAnimatedProps,useAnimatedStyle,useSharedValue} from 'react-native-reanimated';
import Svg,{Defs,ClipPath,G,Image as SvgImage,Path,Rect} from 'react-native-svg';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Feather} from '@expo/vector-icons';
import {Pressable} from '@/components/ui/feedback-pressable';
import {useAppViewport} from '@/lib/app-viewport';
import {adjustedPhotoGeometry,PHOTO_LETTERBOX,type PhotoAdjustment} from '@/lib/photo-adjustment';
import {BurrowBackButton} from './burrow-back-button';
import {Image} from './burrow-image';
const MovingG=Animated.createAnimatedComponent(G<{matrix?:number[]}>),Label=Animated.createAnimatedComponent(TextInput);
export type PhotoDecoration={source:number;canvasWidth:number;canvasHeight:number;displayBounds?:readonly [number,number,number,number];bounds:readonly number[];path?:string;edgePath?:string;pathSpace?:'canvas'};
export function PhotoAdjuster({asset,aspect,decoration,onCancel,onConfirm,onPrepare,onBusyChange}:{asset:{uri:string;width:number;height:number};aspect:number;decoration?:PhotoDecoration;onCancel:()=>void;onConfirm:(crop:PhotoAdjustment)=>Promise<void>;onPrepare?:(crop:PhotoAdjustment)=>void;onBusyChange?:(busy:boolean)=>void}){
 const window=useAppViewport(),insets=useSafeAreaInsets(),id=useId().replace(/:/g,'');
 const [busy,setBusy]=useState(false),[error,setError]=useState(false),[rotation,setRotation]=useState(0);
 const lock=useRef(false),alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const stageWidth=Math.min(480,window.width-32),budget=Math.max(100,window.height-insets.top-insets.bottom-365);
 const stageHeight=Math.min(stageWidth*1.1,budget);
 const display=decoration?.displayBounds??[0,0,decoration?.canvasWidth??1,decoration?.canvasHeight??1];
 const displayWidth=display[2]-display[0],displayHeight=display[3]-display[1];
 const artScale=decoration?Math.min(stageWidth/displayWidth,stageHeight/displayHeight):1;
 const art=decoration?{left:(stageWidth-displayWidth*artScale)/2-display[0]*artScale,top:(stageHeight-displayHeight*artScale)/2-display[1]*artScale,width:decoration.canvasWidth*artScale,height:decoration.canvasHeight*artScale}:undefined;
 const hole=decoration&&art?{left:art.left+decoration.bounds[0]*artScale,top:art.top+decoration.bounds[1]*artScale,width:(decoration.bounds[2]-decoration.bounds[0])*artScale,height:(decoration.bounds[3]-decoration.bounds[1])*artScale}:
  {width:Math.min(stageWidth-20,stageHeight*aspect),height:Math.min(stageWidth-20,stageHeight*aspect)/aspect,left:0,top:0};
 if(!decoration){hole.left=(stageWidth-hole.width)/2;hole.top=(stageHeight-hole.height)/2;}
 // Plushie output remains square; its irregular hole clips that square plane.
 const vw=decoration&&aspect===1?Math.max(hole.width,hole.height):hole.width,vh=vw/aspect;
 const cx=hole.left+hole.width/2,cy=hole.top+hole.height/2;
 const zoom=useSharedValue(1),x=useSharedValue(0),y=useSharedValue(0),start=useSharedValue({z:1,x:0,y:0}),enabled=useSharedValue(true),panStart=useSharedValue({x:0,y:0,tx:0,ty:0,valid:false});
 useEffect(()=>{enabled.value=!busy;},[busy,enabled]);
 const geometry=()=>{'worklet';return adjustedPhotoGeometry(asset.width,asset.height,vw,vh,zoom.value,x.value,y.value,rotation);};
 useEffect(()=>{
   if(!onPrepare)return;
   const frame=requestAnimationFrame(()=>onPrepare(adjustedPhotoGeometry(asset.width,asset.height,vw,vh,zoom.value,x.value,y.value,rotation).crop));
   return ()=>cancelAnimationFrame(frame);
 },[asset.width,asset.height,vw,vh,zoom,x,y,rotation,onPrepare]);
 const settleTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>()=>clearTimeout(settleTimer.current),[asset.uri,rotation,onPrepare]);
 function prepareSettled(){
   if(!onPrepare||lock.current||!alive.current)return;
   clearTimeout(settleTimer.current);
   settleTimer.current=setTimeout(()=>{if(alive.current&&!lock.current)onPrepare(geometry().crop);},180);
 }
 const gestureSettled=()=>{'worklet';if(onPrepare)runOnJS(prepareSettled)();};
 const change=(z:number,dx:number,dy:number)=>{'worklet';const g=adjustedPhotoGeometry(asset.width,asset.height,vw,vh,z,dx,dy,rotation);zoom.value=g.zoom;x.value=g.offsetX;y.value=g.offsetY;};
 const pan=Gesture.Pan().maxPointers(1).enabled(!busy).onStart(e=>{'worklet';panStart.value={x:x.value,y:y.value,tx:e.translationX,ty:e.translationY,valid:true};}).onUpdate(e=>{'worklet';
  if(!enabled.value)return;
  if(e.numberOfPointers!==1){panStart.value={...panStart.value,valid:false};return;}
  if(!panStart.value.valid){panStart.value={x:x.value,y:y.value,tx:e.translationX,ty:e.translationY,valid:true};return;}
  change(zoom.value,panStart.value.x+e.translationX-panStart.value.tx,panStart.value.y+e.translationY-panStart.value.ty);
 }).onFinalize(gestureSettled);
 const pinch=Gesture.Pinch().enabled(!busy).onStart(()=>{'worklet';start.value={z:zoom.value,x:x.value,y:y.value};}).onUpdate(e=>{'worklet';if(!enabled.value)return;const z=start.value.z*e.scale;const factor=z/start.value.z;change(z,e.focalX-cx-(e.focalX-cx-start.value.x)*factor,e.focalY-cy-(e.focalY-cy-start.value.y)*factor);}).onFinalize(gestureSettled);
 const props=useAnimatedProps(()=>{
  // Read shared values here so Reanimated subscribes this mapper directly.
  const g=adjustedPhotoGeometry(asset.width,asset.height,vw,vh,zoom.value,x.value,y.value,rotation),a=g.scale,turn=rotation===90?[0,a,-a,0,asset.height*a,0]:rotation===180?[-a,0,0,-a,asset.width*a,asset.height*a]:rotation===270?[0,-a,a,0,0,asset.width*a]:[a,0,0,a,0,0];
  turn[4]+=cx-g.sourceWidth*a/2+g.offsetX;turn[5]+=cy-g.sourceHeight*a/2+g.offsetY;
  return {matrix:turn};
 });
 const label=useAnimatedProps(()=>({text:`${zoom.value.toFixed(1)}×`,defaultValue:`${zoom.value.toFixed(1)}×`}));
 const railWidth=Math.max(100,stageWidth-130),rail=useAnimatedStyle(()=>{const g=geometry();return{transform:[{translateX:(zoom.value-g.minimum)/(4-g.minimum)*railWidth}]};});
 const slider=Gesture.Pan().enabled(!busy).onBegin(e=>{'worklet';const g=geometry();change(g.minimum+Math.max(0,Math.min(1,e.x/railWidth))*(4-g.minimum),x.value,y.value);}).onUpdate(e=>{'worklet';const g=geometry();change(g.minimum+Math.max(0,Math.min(1,e.x/railWidth))*(4-g.minimum),x.value,y.value);}).onFinalize(gestureSettled);
 const clipTransform=decoration?.pathSpace==='canvas'&&art?`translate(${art.left} ${art.top}) scale(${artScale})`:`translate(${hole.left} ${hole.top}) scale(${artScale})`;
 const clip=decoration?.path?<Path d={decoration.path} transform={clipTransform}/>:<Rect x={hole.left} y={hole.top} width={hole.width} height={hole.height}/>;
 const photo=<MovingG animatedProps={props}><SvgImage href={{uri:asset.uri}} width={asset.width} height={asset.height} preserveAspectRatio="none"/></MovingG>;
 function reset(){zoom.value=1;x.value=0;y.value=0;setRotation(0);prepareSettled();}
 async function save(){if(lock.current)return;lock.current=true;onBusyChange?.(true);enabled.value=false;setBusy(true);setError(false);try{await onConfirm(geometry().crop);}catch{if(alive.current)setError(true);}finally{if(alive.current){lock.current=false;onBusyChange?.(false);enabled.value=true;setBusy(false);}}}
 // Android Modal creates a separate native root; the app's outer gesture root
 // cannot receive these touches. Keep the fix local to all three photo editors.
 const Root=Platform.OS==='android'?GestureHandlerRootView:View;
 return <Root {...(Platform.OS==='android'?{unstable_forceActive:true}:{})} style={[s.root,{paddingTop:insets.top+8,paddingBottom:insets.bottom+12}]} accessibilityViewIsModal>
  <View style={s.header}><BurrowBackButton disabled={busy} onPress={onCancel}/><Text style={s.title}>Adjust photo</Text><View style={{width:44}}/></View>
  <Text style={s.hint}>Pinch to zoom. Drag to reposition.</Text>
  <GestureDetector gesture={Gesture.Simultaneous(pan,pinch)}><View testID="photo-adjustment-stage" style={{width:stageWidth,height:stageHeight,alignSelf:'center',overflow:'hidden'}}>
   <Svg width={stageWidth} height={stageHeight}><Defs><ClipPath id={id}>{clip}</ClipPath></Defs><G clipPath={`url(#${id})`}><Rect width={stageWidth} height={stageHeight} fill={PHOTO_LETTERBOX}/>{photo}</G></Svg>
   {decoration&&art?<Image pointerEvents="none" source={decoration.source} contentFit="fill" style={{position:'absolute',...art}}/>:<View pointerEvents="none" style={[s.cropBorder,{position:'absolute',...hole}]}/>}
   {decoration?.edgePath&&<Svg pointerEvents="none" width={stageWidth} height={stageHeight} style={StyleSheet.absoluteFill}><Defs><ClipPath id={`${id}edge`}><Path d={decoration.edgePath} transform={`translate(${hole.left} ${hole.top}) scale(${artScale})`}/></ClipPath></Defs><G clipPath={`url(#${id}edge)`}>{photo}</G></Svg>}
  </View></GestureDetector>
  <Text style={s.caption}>Make it feel just right.</Text>
  <View style={s.zoomRow}><Pressable accessibilityRole="button" accessibilityLabel="Zoom out" disabled={busy} onPress={()=>{change(zoom.value-.2,x.value,y.value);prepareSettled();}} style={s.zoomButton}><Feather name="zoom-out" size={25} color="#4C2B22"/></Pressable>
   <GestureDetector gesture={slider}><View accessibilityRole="adjustable" accessibilityLabel="Photo zoom" style={{width:railWidth,height:44,justifyContent:'center'}}><View style={s.rail}/><Animated.View style={[s.thumb,rail]}/></View></GestureDetector>
   <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" disabled={busy} onPress={()=>{change(zoom.value+.2,x.value,y.value);prepareSettled();}} style={s.zoomButton}><Feather name="zoom-in" size={25} color="#4C2B22"/></Pressable></View>
  <Label editable={false} focusable={false} pointerEvents="none" defaultValue="1.0×" animatedProps={label} style={s.label}/>
  <View style={s.actions}><Pressable disabled={busy} onPress={()=>{setRotation(v=>(v+90)%360);x.value=0;y.value=0;}} style={s.secondary}><Feather name="rotate-ccw" size={24} color="#4C2B22"/><Text style={s.actionText}>Rotate</Text></Pressable><Pressable disabled={busy} onPress={reset} style={s.secondary}><Feather name="rotate-cw" size={24} color="#4C2B22"/><Text style={s.actionText}>Reset</Text></Pressable></View>
  {error&&<Text accessibilityRole="alert" style={s.error}>Photo could not be saved. Please try again.</Text>}
  <View style={{flex:1,minHeight:8}}/><Pressable accessibilityRole="button" accessibilityLabel="Save adjusted photo" disabled={busy} onPress={()=>void save()} style={[s.save,busy&&{opacity:.5}]}><Text style={s.saveText}>{busy?'Saving…':'Save'}</Text></Pressable>
 </Root>;
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:PHOTO_LETTERBOX},header:{height:52,marginHorizontal:16,flexDirection:'row',alignItems:'center'},title:{flex:1,textAlign:'center',fontSize:28,fontWeight:'800',color:'#4C2B22'},hint:{fontSize:15,textAlign:'center',color:'#4C2B22',marginTop:4,marginBottom:12},caption:{fontSize:17,textAlign:'center',color:'#4C2B22',marginTop:12,marginBottom:4},cropBorder:{borderWidth:2,borderColor:'#AC9E88'},zoomRow:{flexDirection:'row',alignItems:'center',justifyContent:'center'},zoomButton:{width:54,height:44,alignItems:'center',justifyContent:'center'},rail:{height:5,backgroundColor:'#D6CBB7',borderRadius:3},thumb:{position:'absolute',left:-10,width:20,height:20,borderRadius:10,backgroundColor:'#EE936D'},label:{padding:0,height:27,textAlign:'center',color:'#4C2B22',fontSize:17,fontWeight:'700'},actions:{marginHorizontal:20,marginTop:8,flexDirection:'row',gap:12},secondary:{flex:1,minHeight:48,borderRadius:15,backgroundColor:'#E4E3D0',flexDirection:'row',gap:9,alignItems:'center',justifyContent:'center'},actionText:{fontSize:17,fontWeight:'700',color:'#4C2B22'},save:{marginHorizontal:20,borderRadius:26,minHeight:56,backgroundColor:'#FFC343',alignItems:'center',justifyContent:'center'},saveText:{fontSize:23,fontWeight:'800',color:'#4C2B22'},error:{textAlign:'center',fontSize:13,color:'#A33A23',marginTop:6}});
