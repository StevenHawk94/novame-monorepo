// The live wire contains only haptic beats. Legacy clips retain their own
// independent format, including coordinates and the original duration.
import type {TouchClip,TouchEvent} from './plushie-touch';

export const LIVE_TOUCH = {version:6,durationMs:60_000,batchMs:1_000,graceMs:8_000,maxBeats:999,maxBatch:64} as const;
export const LIVE_TOUCH_ACTIONS = ['Tap','Rub','Squeeze','Bonk'] as const;
export type LiveTouchBeat = [at:number,action:0|1|2|3,strength:0|1,rubMs:number];

export function validLiveTouchBeats(value:unknown,limit:number=LIVE_TOUCH.maxBeats):value is LiveTouchBeat[]{
 if(!Array.isArray(value)||value.length<1||value.length>limit)return false;
 let previous=-1;
 for(const beat of value){
  if(!Array.isArray(beat)||beat.length!==4||!beat.every(Number.isSafeInteger))return false;
  const [at,action,strength,rubMs]=beat;
  if(at<previous||at<0||at>=LIVE_TOUCH.durationMs||action<0||action>3||strength<0||strength>1||
   (strength===1&&action!==0)||(action===1?(rubMs<1||rubMs>at):rubMs!==0))return false;
  previous=at;
 }
 return true;
}

export function liveTouchBeat(event:TouchEvent):LiveTouchBeat|undefined{
 const [at,kind,,activeMs]=event;
 if(at>=LIVE_TOUCH.durationMs)return;
 switch(kind){
  case 0:return [at,0,0,0]; // First physical press; release does not emit the same Tap again.
  case 8:return [at,0,1,0];
  case 7:{const ms=Math.min(at,activeMs);if(ms>0)return [at,1,0,ms];break;}
  case 4:return [at,2,0,0];
  case 5:return [at,3,0,0];
 }
}

export function legacyTouchBeats(clip:TouchClip):LiveTouchBeat[]{
 return clip.events.flatMap(event=>{
  const [at,kind]=event;
  if(kind===6&&clip.version>=4 || kind===2&&clip.version===1)
   return [[Math.min(at,clip.durationMs-1),0,0,0] as LiveTouchBeat];
  if(kind===0&&(clip.version===1||clip.version>=4))return [];
  const beat=liveTouchBeat(event);
  return beat?[beat]:[];
 });
}

export function newLiveTouchBeats(beats:LiveTouchBeat[],joinedAtMs:number):LiveTouchBeat[]{
 return beats.filter(([at])=>at>=joinedAtMs);
}
