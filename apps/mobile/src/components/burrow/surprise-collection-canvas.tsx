import {memo,useCallback,useEffect,useMemo} from 'react';
import {Platform,StyleSheet} from 'react-native';
import {Canvas,Picture,Skia,matchFont} from '@shopify/react-native-skia';
import {usePreparedSurpriseBitmap} from '@/lib/prepared-surprise-bitmap';
import {runOnJS,useAnimatedReaction,useDerivedValue,useFrameCallback,useSharedValue} from 'react-native-reanimated';
import {drawSurpriseCollection} from '@/lib/surprise-collection-draw';
import {surpriseCanvasContext} from '@/lib/surprise-canvas-context';
import {SURPRISE_COLLECTION_COLORS} from '@/lib/surprise-collection-colors';

/** Only the selected native scene is mounted. Replay replaces its clock, not
 * the head decoder; the same bitmap backs every occurrence in the scene. */
export const SurpriseCollectionCanvas=memo(function SurpriseCollectionCanvas({uri,width,height,playing,animationId,replay=0,onReady,reduce=false}:{uri:string;width:number;height:number;playing:boolean;animationId:number;replay?:number;onReady?:()=>void;reduce?:boolean}){
 const image=usePreparedSurpriseBitmap(uri),clock=useSharedValue(0),last=useSharedValue(-1),prepared=useSharedValue('');
 const readyKey=uri+'|'+animationId+'|'+replay;
 const reportReady=useCallback(()=>onReady?.(),[onReady]);
 const resources=useMemo(()=>({recorder:Skia.PictureRecorder(),fonts:Object.fromEntries([600,700,800].map(weight=>[String(weight),matchFont({fontFamily:Platform.OS==='ios'?'Helvetica':'sans-serif',fontWeight:String(weight) as '600'|'700'|'800',fontSize:18})])),colors:Object.fromEntries(SURPRISE_COLLECTION_COLORS.map(c=>[c,Skia.Color(c)])),glow:Skia.ImageFilter.MakeDropShadow(0,0,2.5,2.5,Skia.Color('#fff6e9'),null)}),[]);
 const frames=useFrameCallback(f=>{if(last.value>=0)clock.value+=Math.max(0,Math.min(50,f.timestamp-last.value));last.value=f.timestamp;},false);
 useEffect(()=>{last.value=-1;frames.setActive(!!image&&playing&&!reduce);return()=>frames.setActive(false);},[image,playing,reduce,frames,last]);
 const picture=useDerivedValue(()=>{
  // Reset on the same UI turn that records the first picture, so Replay
  // cannot briefly draw the preceding round's final pose.
  if(prepared.value!==readyKey){clock.value=0;last.value=-1;}
  const canvas=resources.recorder.beginRecording(Skia.XYWHRect(0,0,width,height));
  if(image){
   const scale=Math.min(width/390,height/780);canvas.translate((width-390*scale)/2,(height-780*scale)/2);canvas.scale(scale,scale);
   const ctx=surpriseCanvasContext(canvas,resources.fonts,resources.colors,resources.glow!);
   drawSurpriseCollection(ctx,image,reduce?5.5:clock.value/1000,Math.max(0,Math.min(21,animationId-10)));
  }
  const result=resources.recorder.finishRecordingAsPicture();
  if(image&&prepared.value!==readyKey)prepared.value=readyKey;
  return result;
 },[image,width,height,animationId,reduce,resources,readyKey]);
 // A decoded bitmap alone does not mean the selected scene has been drawn.
 // Finish its first native picture before the controller starts voice/time.
 useAnimatedReaction(()=>prepared.value,(ready,previous)=>{if(ready&&ready!==previous)runOnJS(reportReady)();},[reportReady]);
 return <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}><Picture picture={picture}/></Canvas>;
});
