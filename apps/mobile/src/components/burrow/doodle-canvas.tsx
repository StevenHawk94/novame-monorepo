import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { BlendMode, Canvas, Group, ImageFormat, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, type SkCanvas, type SkPaint, type SkPath } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS, useAnimatedReaction, useDerivedValue, useFrameCallback, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { DOODLE_LIVE_MS, DOODLE_REPLAY_PLUS_MS, DOODLE_MAX_MS, DOODLE_MAX_POINTS, DOODLE_MAX_STROKES, type DoodleDelta, type DoodlePoint, type DoodleStroke } from '@novame/domain';
import type { DoodleLiveInk } from '@/lib/doodle-live';
import { DOODLE_EFFECT_TAIL, DOODLE_PARTICLES_PER_SAMPLE, doodleLiveBursts, doodleReplayBursts, drawDoodleBurst, sampleDoodleBursts,
  sampleDoodleStroke, type DoodleBurst } from './doodle-brush-effects';

const coordinateLimit=4096;
const maxVisibleBursts=Math.floor(96/DOODLE_PARTICLES_PER_SAMPLE);
const emptyPath=Skia.Path.Make();
const coordinate=(value:number,size:number)=> {
  'worklet';
  return Math.round(Math.max(0,Math.min(coordinateLimit,value/size*coordinateLimit)));
};
function toolsForLayer(size:number,height:number){
  const recorder=Skia.PictureRecorder(),paint=Skia.Paint(),bounds=Skia.XYWHRect(0,0,size,height);
  paint.setAntiAlias(true);
  paint.setStrokeCap(StrokeCap.Round);
  paint.setStrokeJoin(StrokeJoin.Round);
  return {recorder,paint,bounds};
}
const solidInk = [[1,1,0]] as const;
// Feathered edges and a bright core without a per-stroke blur filter or surface.
const luminousInk = [[2.8,.07,0],[2.15,.12,0],[1.55,.23,0],[1,.91,0],[.48,.91,.72]] as const;
function drawInk(canvas:SkCanvas,paint:SkPaint,stroke:DoodleStroke,path:SkPath,baseWidth:number,
  scale:number,scaleY:number,count:number,needsTail=false){
  'worklet';
  const last=stroke.points[count-1];
  const x=last[0]*scale,y=last[1]*scaleY;
  const highlighted = stroke.glow || stroke.highlight;
  const previous=needsTail&&count>1?stroke.points[count-2]:undefined;
  if(previous&&highlighted){
    path=path.copy();
    path.lineTo(x,y);
  }
  const rgb=Number.parseInt(stroke.color.slice(1),16);
  const red=(rgb>>>16)/255,green=((rgb>>>8)&255)/255,blue=(rgb&255)/255;
  paint.setBlendMode(stroke.erase ? BlendMode.Clear : BlendMode.SrcOver);
  paint.setStyle(count>1?PaintStyle.Stroke:PaintStyle.Fill);
  for(const [multiplier,alpha,light] of highlighted?luminousInk:solidInk){
    const width=baseWidth*multiplier;
    paint.setColor(new Float32Array([red+(1-red)*light,green+(1-green)*light,blue+(1-blue)*light,alpha]));
    if(count===1)canvas.drawCircle(x,y,width/2,paint);
    else{
      paint.setStrokeWidth(width);
      canvas.drawPath(path,paint);
      if(previous&&!highlighted)canvas.drawLine((previous[0]*scale+x)/2,(previous[1]*scaleY+y)/2,x,y,paint);
    }
  }
}
function addPoint(path:SkPath,previous:DoodlePoint,next:DoodlePoint,scale:number,scaleY:number){
  'worklet';
  path.quadTo(previous[0]*scale,previous[1]*scaleY,(previous[0]+next[0])*scale/2,(previous[1]+next[1])*scaleY/2);
}
function drawStroke(canvas:SkCanvas,paint:SkPaint,stroke:DoodleStroke,size:number,height:number,count:number){
  'worklet';
  if(!count)return;
  const scale=size/coordinateLimit;
  const scaleY=height/coordinateLimit;
  const first=stroke.points[0];
  const path=count===1?emptyPath:emptyPath.copy();
  if(count>1){
    path.moveTo(first[0]*scale,first[1]*scaleY);
    for(let i=1;i<count;i++)addPoint(path,stroke.points[i-1],stroke.points[i],scale,scaleY);
    const last=stroke.points[count-1];
    path.lineTo(last[0]*scale,last[1]*scaleY);
  }
  drawInk(canvas,paint,stroke,path,stroke.width*size/390,scale,scaleY,count);
}
type InkTouch = { x:number; y:number; sampleTime?:number; history?:readonly (readonly [number,number,number])[] };

type Props = {
  size:number; height?:number; live?:boolean; revision?:number; strokes:DoodleStroke[]; active:boolean;
  staticStrokes?:DoodleStroke[]; staticPrefix?:number;
  recordingLimit?:number;
  liveInk?:DoodleLiveInk;
  editor?:{brush:number;noEffect?:boolean;motif?:DoodleStroke['motif'];color:string;width:number;onStroke:(stroke:DoodleStroke)=>void;
    erase?:boolean;glow?:boolean;onFirstStroke?:(stamp:number)=>void;liveStartedAt?:number;onDelta?:(delta:DoodleDelta)=>void};
  playing?:boolean; onStart?:()=>void; onDone?:()=>void;
};
export function DoodleCanvas({size,height=size,strokes,staticStrokes,staticPrefix=0,editor,active,live=false,liveInk,
  recordingLimit=DOODLE_LIVE_MS,revision=0,playing=false,onStart,onDone}:Props){
  const reduced=useReducedMotion();
  const streaming=!!liveInk;
  const completed=useSharedValue(strokes);
  const incoming=useSharedValue<DoodleLiveInk|null>(null);
  const snapshotSeq=useSharedValue(0);
  const received=useSharedValue<DoodleStroke[]>([]);
  const pending=useSharedValue<DoodleStroke|null>(null);
  const pointer=useSharedValue(-1);
  const nativePath=useSharedValue<SkPath|null>(null);
  const liveBursts=useSharedValue<DoodleBurst[]>([]);
  const replayBursts=useSharedValue<DoodleBurst[]>([]);
  const clock=useSharedValue(0);
  const lastEffect=useSharedValue(-DOODLE_EFFECT_TAIL);
  const burstCursor=useSharedValue<ReturnType<typeof sampleDoodleBursts>['cursor']|undefined>(undefined);
  const inputOffset=useSharedValue(0);
  const inputStarted=useSharedValue(0);
  const nativeDown=useSharedValue(0);
  const lastSample=useSharedValue(0);
  const strokeStartTime=useSharedValue(0);
  const releasedAt=useSharedValue(0);
  const pointCount=useSharedValue(strokes.reduce((total,stroke)=>total+stroke.points.length,0));
  const baseSize=useSharedValue({strokes:0,points:0});
  useEffect(()=>{
    baseSize.value={strokes:staticStrokes?.length??0,points:staticStrokes?.reduce((n,s)=>n+s.points.length,0)??0};
  },[baseSize,staticStrokes]);
  const endAt=useSharedValue(0);
  const play=useSharedValue(playing);
  const startedPlayback=useSharedValue(false);
  const settled=useMemo(()=>toolsForLayer(size,height),[size,height]);
  const moving=useMemo(()=>toolsForLayer(size,height),[size,height]);
  const effects=useMemo(()=>toolsForLayer(size,height),[size,height]);
  const editorMode=Boolean(editor);
  const lastRevision=useRef(revision);
  const liveStart=useSharedValue(editor?.liveStartedAt??0);
  const sentPoints=useSharedValue(0);
  const sentAt=useSharedValue(0);
  const frame=useFrameCallback(({timeSincePreviousFrame})=>{
    'worklet';
    if(editorMode||streaming){
      if(!pending.value&&clock.value>=endAt.value&&clock.value-lastEffect.value>=DOODLE_EFFECT_TAIL)return;
      clock.value+=timeSincePreviousFrame??16;
      return;
    }
    if(!play.value)return;
    if(!startedPlayback.value){startedPlayback.value=true;if(onStart)runOnJS(onStart)();}
    clock.value=Math.min(endAt.value,clock.value+(timeSincePreviousFrame??0));
    if(clock.value>=endAt.value){
      play.value=false;
      if(onDone)runOnJS(onDone)();
    }
  },false);
  useEffect(()=>{frame.setActive(active&&(editorMode||playing||streaming));return()=>frame.setActive(false);},[active,editorMode,playing,streaming,frame]);
  useEffect(()=>{
    const previous=lastRevision.current;
    lastRevision.current=revision;
    if(liveInk){incoming.value=liveInk;return;}
    // The gesture has already drawn committed strokes on the UI thread.
    // Undo and redo replace the authoritative list only when that history changes.
    if(editorMode&&previous===revision)return;
    completed.value=strokes;
    pointCount.value=strokes.reduce((total,stroke)=>total+stroke.points.length,0);
    if(editorMode)return;
    const end=(strokes.at(-1)?.points.at(-1)?.[2]??0)+DOODLE_EFFECT_TAIL;
    endAt.value=live?Math.min(recordingLimit,end):end;
  },[completed,endAt,editorMode,incoming,live,liveInk,pointCount,recordingLimit,revision,strokes]);
  useAnimatedReaction(()=>incoming.value,next=>{
    if(!streaming||!next)return;
    let previous=received.value;
    let displayed=completed.value;
    const aspect=size/height;
    if(next.snapshot&&next.snapshot.seq!==snapshotSeq.value){
      snapshotSeq.value=next.snapshot.seq;
      previous=next.snapshot.strokes;
      displayed=previous.map(stroke=>({...stroke,points:stroke.points.map(([x,y]):DoodlePoint=>[x,y,0])}));
      liveBursts.value=[];
      endAt.value=clock.value;
      burstCursor.value=sampleDoodleStroke(previous[previous.length-1],aspect);
    }
    // Map all newly arrived points to one short local presentation window.
    // Previously drawn points keep their time, including when extending a stroke.
    const firstIndex=Math.max(0,previous.length-1);
    const visible=displayed.slice(0,firstIndex);
    let firstTime:number|undefined;
    const lastTime=next.strokes.at(-1)?.points.at(-1)?.[2]??0;
    const start=Math.max(clock.value,endAt.value);
    let ordinal=0;
    const additionsCount=next.strokes.slice(firstIndex).reduce((n,s,i)=>n+s.points.length-(previous[firstIndex+i]?.points.length??0),0);
    for(let i=firstIndex;i<next.strokes.length;i++){
      const stroke=next.strokes[i],offset=previous[i]?.points.length??0;
      if(offset===stroke.points.length&&displayed[i]){visible.push(displayed[i]);continue;}
      const points=displayed[i]?.points.slice(0,offset)??[];
      for(let j=offset;j<stroke.points.length;j++){
        const [x,y,t]=stroke.points[j];
        firstTime??=t;
        const elapsed=lastTime>firstTime?(t-firstTime)*Math.min(1,420/(lastTime-firstTime))
          :ordinal*Math.min(8,240/Math.max(1,additionsCount-1));
        points.push([x,y,start+elapsed]);
        ordinal++;
      }
      visible.push({...stroke,points});
    }
    completed.value=visible;
    received.value=next.strokes;
    endAt.value=visible.at(-1)?.points.at(-1)?.[2]??clock.value;
    const {bursts,cursor}=doodleLiveBursts(displayed,visible,aspect,burstCursor.value);
    burstCursor.value=cursor;
    if(!bursts.length)return;
    const now=clock.value;
    const stride=Math.max(1,Math.ceil(bursts.length/96));
    const additions=bursts.filter((_,i)=>i%stride===0);
    lastEffect.value=Math.max(lastEffect.value,additions[additions.length-1].point[2]);
    liveBursts.value=[...liveBursts.value.filter(item=>now-item.point[2]<DOODLE_EFFECT_TAIL),...additions]
      .sort((a,b)=>a.point[2]-b.point[2]);
  });
  useEffect(()=>{
    if(playing&&!editorMode)replayBursts.value=doodleReplayBursts(strokes.slice(staticPrefix),size/height);
  },[editorMode,height,playing,replayBursts,size,staticPrefix,strokes]);
  useEffect(()=>{if(playing){clock.value=0;startedPlayback.value=false;}play.value=playing;},[clock,play,playing,startedPlayback]);
  const readyCount=useDerivedValue(()=>{
    if(editorMode)return completed.value.length;
    if(!playing&&!streaming)return completed.value.length;
    const all=completed.value;
    let low=0,high=all.length;
    while(low<high){
      const mid=(low+high)>>>1;
      const points=all[mid].points;
      if(points[points.length-1][2]<=clock.value)low=mid+1;
      else high=mid;
    }
    return low;
  });
  const ink=useDerivedValue(()=>{
    const {recorder,paint,bounds}=settled;
    const canvas=recorder.beginRecording(bounds);
    if(staticStrokes)for(const stroke of staticStrokes)drawStroke(canvas,paint,stroke,size,height,stroke.points.length);
    for(let i=0;i<readyCount.value;i++){
      const stroke=completed.value[i];
      drawStroke(canvas,paint,stroke,size,height,stroke.points.length);
    }
    return recorder.finishRecordingAsPicture();
  });
  const visiblePoints=useDerivedValue(()=>{
    if(editorMode||(!playing&&!streaming))return 0;
    const points=completed.value[readyCount.value]?.points;
    if(!points)return 0;
    let low=0,high=points.length;
    while(low<high){
      const mid=(low+high)>>>1;
      if(points[mid][2]<=clock.value)low=mid+1;
      else high=mid;
    }
    return low;
  });
  const currentInk=useDerivedValue(()=>{
    const {recorder,paint,bounds}=moving;
    const canvas=recorder.beginRecording(bounds);
    if(editorMode){
      const stroke=pending.value,path=nativePath.value;
      if(stroke&&path)drawInk(canvas,paint,stroke,path,stroke.width*size/390,size/coordinateLimit,height/coordinateLimit,stroke.points.length,true);
    }else if((playing||streaming)&&visiblePoints.value){
      const stroke=completed.value[readyCount.value];
      if(stroke)drawStroke(canvas,paint,stroke,size,height,visiblePoints.value);
    }
    return recorder.finishRecordingAsPicture();
  });
  const particles=useDerivedValue(()=>{
    const {recorder,paint,bounds}=effects;
    const canvas=recorder.beginRecording(bounds);
    const now=clock.value;
    const liveEffects=editorMode||streaming;
    const bursts=liveEffects?liveBursts.value:replayBursts.value;
    let end=bursts.length,low=0;
    while(low<end){
      const mid=(low+end)>>>1;
      if(bursts[mid].point[2]<=now)low=mid+1;
      else end=mid;
    }
    // Dense recordings can contain thousands of samples at the same timestamp.
    const first=Math.max(0,end-maxVisibleBursts);
    if(liveEffects||playing)for(let i=end-1;i>=first;i--){
      const burst=bursts[i];
      if(now-burst.point[2]>DOODLE_EFFECT_TAIL)break;
      drawDoodleBurst(canvas,paint,burst,now,size,reduced,height);
    }
    return recorder.finishRecordingAsPicture();
  });

  const onStroke=editor?.onStroke, onFirstStroke=editor?.onFirstStroke, onDelta=editor?.onDelta;
  const erase=editor?.erase,glow=editor?.glow;
  const noEffect=editor?.noEffect, motif=editor?.motif, brush=editor?.brush??0, color=editor?.color??'', width=editor?.width??4;
  const gesture=useMemo(()=>{
    const emit=(stroke:DoodleStroke,force:boolean)=>{
      'worklet';
      const now=Date.now();
      if(!onDelta||(!force&&now-sentAt.value<125))return;
      for(let offset=sentPoints.value;offset<stroke.points.length;offset+=64){
        runOnJS(onDelta)({index:completed.value.length,offset,stroke:{...stroke,points:stroke.points.slice(offset,offset+64)}});
      }
      sentPoints.value=stroke.points.length;
      sentAt.value=now;
    };
    const finish=()=>{
      'worklet';
      const stroke=pending.value;
      if(!stroke||!onStroke)return;
      emit(stroke,true);
      completed.value=[...completed.value,stroke];
      pointCount.value+=stroke.points.length;
      pending.value=null;
      pointer.value=-1;
      nativePath.value=null;
      releasedAt.value=clock.value;
      runOnJS(onStroke)(stroke);
    };
    const burstAt=(stroke:DoodleStroke,point:DoodlePoint,previous?:DoodlePoint)=>{
      'worklet';
      if(stroke.erase||stroke.noEffect)return;
      const sample=sampleDoodleBursts(stroke,point,size/height,previous,burstCursor.value);
      burstCursor.value=sample.cursor;
      if(!sample.bursts.length)return;
      const now=clock.value;
      lastEffect.value=now;
      // Lifetimes outlast new strokes. Evict only expired bursts.
      liveBursts.value=[
        ...liveBursts.value.filter(item=>now-item.point[2]<DOODLE_EFFECT_TAIL),
        ...sample.bursts.map(burst=>({...burst,point:[burst.point[0],burst.point[1],now] as DoodlePoint})),
      ];
    };
    const append=(x:number,y:number,sampleTime?:number)=>{
      'worklet';
      const stroke=pending.value;
      if(!stroke||(live&&Date.now()-liveStart.value>recordingLimit)||baseSize.value.points+pointCount.value+stroke.points.length>=DOODLE_MAX_POINTS)return;
      const previous=stroke.points[stroke.points.length-1];
      const elapsed=sampleTime!==undefined && nativeDown.value>0
        ? strokeStartTime.value+Math.round(sampleTime-nativeDown.value)
        : live ? Date.now()-liveStart.value : inputOffset.value+Math.round(clock.value-inputStarted.value);
      const limit=live?(onDelta?DOODLE_REPLAY_PLUS_MS:recordingLimit):DOODLE_MAX_MS;
      const point:DoodlePoint=[coordinate(x,size),coordinate(y,height),Math.min(limit,Math.max(previous[2],elapsed))];
      if(Math.hypot(point[0]-previous[0],point[1]-previous[1])<6)return;
      const path=nativePath.value;
      if(path)addPoint(path,previous,point,size/coordinateLimit,height/coordinateLimit);
      pending.modify(value=>{value?.points.push(point);return value;},true);
      burstAt(stroke,point,previous);
    };
    const appendTouch=(touch:InkTouch)=>{
      'worklet';
      if(touch.history)for(const [x,y,time] of touch.history){
        if(time<=lastSample.value)continue;
        append(x,y,time);
        lastSample.value=time;
      }
      if(touch.sampleTime!==undefined){
        if(touch.sampleTime<lastSample.value)return;
        lastSample.value=touch.sampleTime;
      }
      append(touch.x,touch.y,touch.sampleTime);
    };
    const input=Gesture.Manual().enabled(editorMode&&active).shouldCancelWhenOutside(false)
      .onTouchesDown((event,manager)=>{
        if(pointer.value!==-1)return;
        const touch=event.changedTouches[0];
        if(!touch||baseSize.value.strokes+completed.value.length>=DOODLE_MAX_STROKES||baseSize.value.points+pointCount.value>=DOODLE_MAX_POINTS
          || (live&&liveStart.value>0&&Date.now()-liveStart.value>=recordingLimit)){manager.fail();return;}
        const all=completed.value,last=all[all.length-1];
        const lastPoint=last?.points[last.points.length-1];
        inputOffset.value=lastPoint?Math.min(DOODLE_MAX_MS,lastPoint[2]+Math.round(Math.min(650,clock.value-releasedAt.value))):0;
        inputStarted.value=clock.value;
        const firstTime=live&&liveStart.value===0;
        if(firstTime){
          liveStart.value=Date.now();
          if(onFirstStroke)runOnJS(onFirstStroke)(liveStart.value);
        }
        const start:DoodlePoint=[coordinate(touch.x,size),coordinate(touch.y,height),
          live?Math.min(onDelta?DOODLE_REPLAY_PLUS_MS:recordingLimit,Math.max(0,Date.now()-liveStart.value)):inputOffset.value];
        nativeDown.value=(touch as InkTouch).sampleTime??0;
        lastSample.value=nativeDown.value;
        strokeStartTime.value=start[2];
        const stroke:DoodleStroke={brush:erase?0:brush,color,width,seed:Math.floor(Math.random()*0x7fffffff),points:[start],
          ...(!erase && noEffect ? {noEffect:true as const} : {}),
          ...(!erase && motif ? {motif} : {}),
          ...(erase ? {erase:true} : glow && brush===0 && !motif ? {glow:true} : glow ? {highlight:true} : {})};
        const path=emptyPath.copy();
        path.moveTo(start[0]*size/coordinateLimit,start[1]*height/coordinateLimit);
        nativePath.value=path;
        pending.value=stroke;
        sentPoints.value=0;
        pointer.value=touch.id;
        burstAt(stroke,start);
        emit(stroke,true);
        manager.begin();
        manager.activate();
      })
      .onTouchesMove(event=>{
        const touch=event.changedTouches.find(item=>item.id===pointer.value);
        if(!touch)return;
        appendTouch(touch);
        if(onDelta&&pending.value)emit(pending.value,false);
      })
      .onTouchesUp((event,manager)=>{
        const touch=event.changedTouches.find(item=>item.id===pointer.value);
        if(!touch)return;
        appendTouch(touch);
        finish();
        manager.end();
      })
      .onFinalize(finish);
    input.config.collectTouchHistory=true;
    return input;
  },[active,baseSize,brush,motif,noEffect,burstCursor,clock,color,completed,editorMode,erase,glow,height,inputOffset,inputStarted,nativeDown,lastSample,strokeStartTime,lastEffect,live,liveBursts,liveStart,nativePath,onDelta,onFirstStroke,onStroke,pending,pointer,pointCount,recordingLimit,releasedAt,sentAt,sentPoints,size,width]);
  const needsInkLayer=erase||staticStrokes?.some(stroke=>stroke.erase)||(liveInk?.strokes??strokes).some(stroke=>stroke.erase);
  const layers=<><Picture picture={ink}/><Picture picture={currentInk}/></>;
  const drawing=<Canvas style={{width:size,height}} pointerEvents="none">
    {needsInkLayer?<Group layer>{layers}</Group>:layers}<Picture picture={particles}/>
  </Canvas>;
  return editorMode?<GestureDetector gesture={gesture}><View collapsable={false} style={{width:size,height}}>{drawing}</View></GestureDetector>:drawing;
}


// History cards draw a single static raster. No gesture, frame clock or canvas
// is mounted per card. The photo is the independent native layer underneath.
export function makeDoodleThumbnail(strokes:DoodleStroke[],size:number,height:number){
  const surface=Skia.Surface.Make(size,height);
  if(!surface)return null;
  const canvas=surface.getCanvas();
  const {paint}=toolsForLayer(size,height);
  canvas.clear(Skia.Color('transparent'));
  for(const stroke of strokes)drawStroke(canvas,paint,stroke,size,height,stroke.points.length);
  surface.flush();
  const bitmap=surface.makeImageSnapshot();
  try{return bitmap.encodeToBase64();}
  finally{bitmap.dispose();surface.dispose();}
}

export async function exportDoodleJpeg(strokes:DoodleStroke[],aspect:number,background:string,photo:string|null,
  options?:{maxEdge:number;maxBytes:number}){
  const width=Math.max(1,Math.round((options?.maxEdge??1080)*Math.min(1,aspect)));
  const height=Math.max(1,Math.round(width/aspect));
  const data=photo?.startsWith('data:image/jpeg;base64,')?Skia.Data.fromBase64(photo.slice('data:image/jpeg;base64,'.length))
    :photo?await Skia.Data.fromURI(photo):null;
  const surface=Skia.Surface.Make(width,height);
  try{
    if(!surface||(photo&&!data))throw Error('doodle_export_failed');
    const canvas=surface.getCanvas();
    canvas.clear(Skia.Color(background));
    if(data){
      const image=Skia.Image.MakeImageFromEncoded(data);
      if(!image)throw Error('doodle_export_failed');
      const paint=Skia.Paint();
      try{
        const scale=Math.min(width/image.width(),height/image.height());
        const w=image.width()*scale,h=image.height()*scale;
        canvas.drawImageRect(image,Skia.XYWHRect(0,0,image.width(),image.height()),
          Skia.XYWHRect((width-w)/2,(height-h)/2,w,h),paint);
        surface.flush();
      }finally{paint.dispose();image.dispose();}
    }
    const paint=Skia.Paint();
    try{
      paint.setAntiAlias(true);paint.setStrokeCap(StrokeCap.Round);paint.setStrokeJoin(StrokeJoin.Round);
      canvas.saveLayer();
      for(const stroke of strokes)drawStroke(canvas,paint,stroke,width,height,stroke.points.length);
      canvas.restore();
      surface.flush();
    }finally{paint.dispose();}
    const image=surface.makeImageSnapshot();
    try{
      if(!options)return image.encodeToBase64(ImageFormat.JPEG,90);
      for(const quality of [84,72,60,48]){
        const encoded=image.encodeToBase64(ImageFormat.JPEG,quality);
        if(encoded.length<=options.maxBytes)return encoded;
      }
      throw Error('doodle_export_failed');
    }
    finally{image.dispose();}
  }finally{surface?.dispose();data?.dispose();}
}
