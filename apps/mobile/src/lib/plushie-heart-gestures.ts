/** Classify body gestures in screen points, independent of art bounds and deformation. */
export function createPlushieGesture(){
 'worklet';
 return {id:-1,x:0,y:0,lastX:0,lastY:0,peakX:0,peakY:0,ux:0,uy:0,at:0,downAt:0,movingMs:0,moved:false,strokes:0,holdTick:0,taps:0};
}
type BodyGesture=ReturnType<typeof createPlushieGesture>;
const STEP=8;
export function beginPlushieGesture(s:BodyGesture,id:number,x:number,y:number,now:number){
 'worklet';
 if(s.id!==-1)return;
 Object.assign(s,createPlushieGesture(),{id,x,y,lastX:x,lastY:y,peakX:x,peakY:y,at:now,downAt:now});
}
export function movePlushieGesture(s:BodyGesture,id:number,x:number,y:number,now:number){
 'worklet';
 if(s.id!==id||Math.hypot(x-s.lastX,y-s.lastY)<1)return 0;
 const dt=Math.max(0,Math.round(now)-Math.round(s.at));
 s.lastX=x;s.lastY=y;s.at=now;
 s.movingMs+=Math.min(dt,105);
 if(!s.moved){
  const dx=x-s.x,dy=y-s.y,distance=Math.hypot(dx,dy);
  if(distance<STEP)return 0;
  s.moved=true;s.ux=dx/distance;s.uy=dy/distance;s.peakX=x;s.peakY=y;
  return 0;
 }
 const dx=x-s.peakX,dy=y-s.peakY,projection=dx*s.ux+dy*s.uy;
 if(projection>0){s.peakX=x;s.peakY=y;return 0;}
 if(projection>-STEP||s.movingMs===0)return 0;
 const distance=Math.hypot(dx,dy),ms=s.movingMs;
 s.ux=dx/distance;s.uy=dy/distance;s.peakX=x;s.peakY=y;s.movingMs=0;s.strokes++;
 return ms;
}
export function endPlushieGesture(s:BodyGesture,id:number,x:number,y:number,now:number,cancelled:boolean){
 'worklet';
 if(s.id!==id)return 0;
 const tap=!cancelled&&!s.strokes&&!s.taps&&(s.moved||Math.hypot(x-s.x,y-s.y)>=STEP||now-s.downAt<=350);
 s.id=-1;
 return cancelled?0:tap?6:s.strokes?2:0;
}
