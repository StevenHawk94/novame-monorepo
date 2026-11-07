import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import type {NativeStackNavigatorProps} from '@react-navigation/native-stack';
import {Platform,StyleSheet,View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {Gesture,GestureDetector} from 'react-native-gesture-handler';
import Animated,{cancelAnimation,runOnJS,useAnimatedStyle,useSharedValue,withTiming} from 'react-native-reanimated';
import {androidPageBackAction,subscribeAndroidPageBack} from '@/lib/android-page-back';
import {useOverlayPresent} from '@/lib/overlay-presence';
import {useAppViewport} from '@/lib/app-viewport';
import {shouldExitRetainedTab} from '@/lib/retained-tab-layers';
import {uiWorkPriority} from '@/lib/ui-work-priority';
import {AndroidRetainedContent} from '@/components/ui/android-retained-content';
type Props=Parameters<NonNullable<NativeStackNavigatorProps['screenLayout']>>[0];
/** Wrap the existing route, not a duplicate navigator or a screenshot. Android
 * cards use transparent native presentation so the REAL previous scene remains
 * available under a reversible gesture. iOS never mounts this component. */
export function androidInteractiveScreenLayout(props:Props){
 return Platform.OS==='android'?<AndroidInteractiveCard {...props}/>:<>{props.children}</>;
}
function AndroidInteractiveCard({children,route,navigation,options}:Props){
 const {width}=useAppViewport(),focused=useIsFocused(),blocked=useOverlayPresent();
 const [,update]=useState(0),x=useSharedValue(0),dragging=useSharedValue(false),allowed=useSharedValue(false),token=useRef(0);
 const live=useRef({focused,blocked,options});live.current={focused,blocked,options};
 const pending=useRef(false),originalAnimation=useRef(options.animation??'slide_from_right');
 const eligible=options.presentation==='transparentModal'&&(options.animation==='slide_from_right'||pending.current);
 if(!pending.current&&options.animation!=='none')originalAnimation.current=options.animation??'slide_from_right';
 useEffect(()=>{const unregister=subscribeAndroidPageBack(()=>update(n=>n+1)),state=navigation.addListener('state',()=>update(n=>n+1));return()=>{unregister();state();};},[navigation]);
 const enabled=eligible&&options.gestureEnabled!==false&&focused&&!blocked&&!!androidPageBackAction(route.key);
 useEffect(()=>{allowed.value=enabled;if(!enabled&&!pending.current){token.current++;cancelAnimation(x);x.value=0;dragging.value=false;}},[enabled,allowed,x,dragging]);
 useEffect(()=>()=>{token.current++;cancelAnimation(x);uiWorkPriority.transition(`android-card:${route.key}`,false);},[route.key,x]);
 const mark=useCallback((active:boolean)=>uiWorkPriority.transition(`android-card:${route.key}`,active),[route.key]);
 const commit=useCallback(()=>{
  const action=androidPageBackAction(route.key);
  if(!live.current.focused||live.current.blocked||!action){x.value=withTiming(0,{duration:180});mark(false);return;}
  // The gesture already owns the whole exit. Keep the router/back guards;
  // suppress only this route's second native slide, never button exits.
  pending.current=true;const generation=++token.current;
  navigation.setOptions({animation:'none'});
  requestAnimationFrame(()=>{
   if(generation!==token.current)return;
   try{action();}finally{queueMicrotask(()=>{
    if(generation!==token.current)return;
    const state=navigation.getState(),stillHere=state.routes.some(r=>r.key===route.key);
    if(stillHere){x.value=withTiming(0,{duration:180});navigation.setOptions({animation:originalAnimation.current});}
    pending.current=false;mark(false);
   });}
  });
 },[navigation,route.key,x,mark]);
 const gesture=Gesture.Pan().enabled(enabled).activeOffsetX(10).failOffsetY([-12,12]).maxPointers(1)
  .onStart(()=>{'worklet';if(!allowed.value)return;cancelAnimation(x);dragging.value=true;runOnJS(mark)(true);})
  .onUpdate(e=>{'worklet';if(dragging.value&&allowed.value)x.value=Math.max(0,Math.min(width,e.translationX));})
  .onEnd(e=>{'worklet';if(!dragging.value)return;dragging.value=false;
   if(allowed.value&&shouldExitRetainedTab(e.translationX,e.velocityX/1000,width)){
    const duration=Math.max(80,Math.min(220,(width-x.value)/Math.max(.8,e.velocityX/1000)));
    x.value=withTiming(width,{duration},done=>{if(done)runOnJS(commit)();});
   }else{x.value=withTiming(0,{duration:180},()=>runOnJS(mark)(false));}
  }).onFinalize(()=>{'worklet';if(dragging.value){dragging.value=false;x.value=withTiming(0,{duration:180},()=>runOnJS(mark)(false));}});
 const style=useAnimatedStyle(()=>({transform:[{translateX:x.value}]}));
 const state=navigation.getState(),index=state.routes.findIndex(r=>r.key===route.key),visible=index<0||index>=state.index-1;
 if(!eligible)return <View collapsable={false} style={s.root} pointerEvents={focused?'auto':'none'} importantForAccessibility={focused?'auto':'no-hide-descendants'}>{children}</View>;
 return <View collapsable={false} style={s.root} pointerEvents={focused?'auto':'none'} importantForAccessibility={focused?'auto':'no-hide-descendants'}><AndroidRetainedContent visible={visible}><Animated.View style={[s.root,style]}>
  {children}
  {enabled&&<GestureDetector gesture={gesture}><View testID="android-page-back-edge" accessible={false} importantForAccessibility="no-hide-descendants" style={s.edge}/></GestureDetector>}
 </Animated.View></AndroidRetainedContent></View>;
}
const s=StyleSheet.create({root:{flex:1},edge:{position:'absolute',left:0,top:0,bottom:0,width:24,zIndex:1000}});
