import {memo,useMemo} from 'react';
import {Canvas,ClipOp,PaintStyle,Picture,Skia,StrokeCap,StrokeJoin,type SkCanvas,type SkPath,type SkPaint} from '@shopify/react-native-skia';
import {useDerivedValue,type SharedValue} from 'react-native-reanimated';
import {plushieParticlePose,sameHeartBox,type HeartViewport} from '@/lib/plushie-heart-pose';
import {PLUSHIE_GEM_FACETS,PLUSHIE_GEM_SHINE,PLUSHIE_PARTICLE_HEART,PLUSHIE_PARTICLE_STAR,PLUSHIE_PINK,PLUSHIE_RAINBOW,PLUSHIE_STICKER,rubHeartBubble,type PlushieHearts} from '@/lib/plushie-heart-effects';

const heart=Skia.Path.MakeFromSVGString(PLUSHIE_PARTICLE_HEART)!;
const star=Skia.Path.MakeFromSVGString(PLUSHIE_PARTICLE_STAR)!;
const facets=Skia.Path.MakeFromSVGString(PLUSHIE_GEM_FACETS)!;
const gemShine=Skia.Path.MakeFromSVGString(PLUSHIE_GEM_SHINE)!;
const bubble=Skia.Path.MakeFromSVGString('M0 .47C-.16 .34-.53 .08-.53-.18C-.53-.46-.19-.55 0-.28C.19-.55.53-.46.53-.18C.53 .08.16 .34 0 .47Z')!;
const bubbleShine=Skia.Path.MakeFromSVGString('M-.38-.16Q-.37-.32-.21-.33')!;
const colors=Object.fromEntries([...PLUSHIE_PINK,...PLUSHIE_RAINBOW,PLUSHIE_STICKER,'#ffffff','#f776a9','#fff4e3','#fff8f2','#fff0ab'].map(c=>[c,Skia.Color(c)]));

function draw(canvas:SkCanvas,paint:SkPaint,path:SkPath,color:string,alpha:number,stroke=0){
 'worklet';
 paint.setStyle(stroke?PaintStyle.Stroke:PaintStyle.Fill);
 if(stroke)paint.setStrokeWidth(stroke);
 paint.setColor(colors[color]);paint.setAlphaf(alpha);
 canvas.drawPath(path,paint);
}

type Props=HeartViewport&{motion:SharedValue<PlushieHearts>;clock:SharedValue<number>;reduced:boolean};
export const PlushieHeartCanvas=memo(function PlushieHeartCanvas({motion,clock,reduced,...viewport}:Props){
 const resources=useMemo(()=>{
  const recorder=Skia.PictureRecorder(),paint=Skia.Paint();
  paint.setAntiAlias(true);paint.setStrokeJoin(StrokeJoin.Round);paint.setStrokeCap(StrokeCap.Round);
  const bounds=Skia.XYWHRect(0,0,viewport.width,viewport.height);
  recorder.beginRecording(bounds);
  return {recorder,paint,bounds,empty:recorder.finishRecordingAsPicture()};
 },[viewport.width,viewport.height]);
 const picture=useDerivedValue(()=>{
  const state=motion.value,now=clock.value,{recorder,paint,bounds,empty}=resources;
  if(!state.strokes&&!state.particles.some(p=>now<p.start+p.life))return empty;
  const canvas=recorder.beginRecording(bounds);
  // Rain is behind the individual hit effects, and the charging Rub heart is on top.
  for(const rain of [true,false])for(const particle of state.particles){
   if(rain!==(particle.kind===2||particle.kind===5)||now<particle.start||now>=particle.start+particle.life)continue;
   const p=plushieParticlePose(state,now,particle.slot,viewport);
   if(p.alpha<=0)continue;
   canvas.save();canvas.translate(p.x,p.y);canvas.rotate(p.angle*180/Math.PI,0,0);canvas.scale(p.size,p.size);
   if(p.outline)draw(canvas,paint,heart,PLUSHIE_STICKER,p.alpha,.23);
   draw(canvas,paint,p.star?star:heart,p.color,p.alpha);
   if(p.gem){
    canvas.clipPath(heart,ClipOp.Intersect,true);
    draw(canvas,paint,facets,p.accent,p.alpha);
    draw(canvas,paint,gemShine,'#ffffff',p.alpha*.43);
   }
   canvas.restore();
   if(p.trailAlpha>0){
    const size=p.size*.26;
    canvas.save();canvas.translate(p.trailX,p.trailY);canvas.scale(size,size);
    draw(canvas,paint,star,p.accent,p.trailAlpha);canvas.restore();
   }
  }
  if(state.strokes){
   const b=rubHeartBubble(state,reduced?state.rubAt:now,reduced),scale=viewport.size/360;
   canvas.save();
   canvas.translate(viewport.box.left-viewport.left+b.x*viewport.box.width,viewport.box.top-viewport.top+b.y*viewport.box.height);
   canvas.rotate(b.angle*180/Math.PI,0,0);canvas.scale(b.size*scale,b.size*scale);
   draw(canvas,paint,bubble,'#f776a9',.66);
   draw(canvas,paint,bubble,'#fff4e3',1,.033);
   draw(canvas,paint,bubbleShine,'#fff8f2',.86,.033);
   if(b.size>=104){
    canvas.translate(.50,-.28);canvas.scale(10.5/b.size,10.5/b.size);
    draw(canvas,paint,star,'#fff0ab',1);
   }
   canvas.restore();
  }
  return recorder.finishRecordingAsPicture();
 });
 return <Canvas pointerEvents="none" style={{width:viewport.width,height:viewport.height}}><Picture picture={picture}/></Canvas>;
},(a,b)=>a.motion===b.motion&&a.clock===b.clock&&a.size===b.size&&a.width===b.width&&a.height===b.height&&a.left===b.left&&a.top===b.top&&a.reduced===b.reduced&&sameHeartBox(a.box,b.box));
