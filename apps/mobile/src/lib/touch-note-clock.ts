import type {LiveTouchBeat,TouchEvent} from '@novame/domain';

export function noteClock(limit:number){
 let since:number|undefined,spent=0;
 function elapsed(now:number){
  return Math.min(limit,spent+(since===undefined?0:Math.max(0,Math.round(now-since))));
 }
 function pause(now:number){spent=elapsed(now);since=undefined;return spent;}
 function resume(now:number){if(since===undefined&&spent<limit)since=now;}
 return {elapsed,pause,resume,running:()=>since!==undefined,rewind(){spent=0;since=undefined;}};
}
export function noteBeat([,kind,,rub]:TouchEvent,t:number):LiveTouchBeat|undefined{
 if(kind===0||kind===8)return [t,0,kind===8?1:0,0];
 if(kind===7&&rub>0&&t>0)return [t,1,0,Math.min(t,Math.round(rub))];
 if(kind===4||kind===5)return [t,kind===4?2:3,0,0];
}

