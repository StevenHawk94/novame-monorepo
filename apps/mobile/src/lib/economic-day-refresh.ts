import {burrowLocalDay,burrowEconomicDay,type EconomicCalendar} from './burrow-local-day';
type Anchor={scope:string;localDate:string;timezone:string;serverNow:string;receivedAt:number;calendar?:EconomicCalendar;deviceTimezone?:string};
const currentDay=(a:Anchor,at:number)=>burrowEconomicDay({localDate:a.localDate,economicTimezone:a.timezone,economicCalendar:a.calendar,profile:{}},at);
/** First natural date boundary in a confirmed zone, including 23/25-hour DST days. No device
 * calendar or 24-hour quota reset; this only requests the normal server read. */
export function economicDayBoundary(now:number,timezone:string){
  const day=burrowLocalDay(now,timezone);let lo=Math.floor(now),hi=lo+27*3600000;
  while(hi-lo>1){const mid=Math.floor((lo+hi)/2);if(burrowLocalDay(mid,timezone)===day)lo=mid;else hi=mid;}
  return hi;
}
export function createEconomicDayRefresh(deps:{read:()=>Anchor|null;now:()=>number;refresh:(after:number)=>Promise<unknown>;
  schedule:(fn:()=>void,ms:number)=>unknown;cancel:(timer:unknown)=>void}){
  let active=false,generation=0,timer:unknown;
  function stop(){active=false;generation++;if(timer!==undefined)deps.cancel(timer);timer=undefined;}
  function schedule(ms:number,run:()=>void){timer=deps.schedule(()=>{timer=undefined;run();},Math.max(1,ms));}
  function check(scope:string,mine:number){
    if(!active||mine!==generation)return;
    const a=deps.read();if(!a||a.scope!==scope)return;
    const clock=deps.now(),now=Date.parse(a.serverNow)+Math.max(0,clock-a.receivedAt);
    if(!Number.isFinite(now))return;
    try{
      const zoneChanged=!!a.deviceTimezone&&a.deviceTimezone!==a.timezone;
      if(!zoneChanged&&currentDay(a,now)===a.localDate){
        const hold=Date.parse(a.calendar?.holdUntil??'');
        schedule((hold>now?hold:economicDayBoundary(now,a.timezone))-now,()=>check(scope,mine));return;
      }
    }catch{return;}
    // Midnight refresh is never background idle work or a blocking page load.
    // A pre-boundary in-flight read cannot satisfy this post-boundary request.
    void Promise.resolve().then(()=>deps.refresh(clock)).catch(()=>{}).then(()=>{
      if(!active||mine!==generation||deps.read()?.scope!==scope)return;
      const latest=deps.read()!,at=Date.parse(latest.serverNow)+Math.max(0,deps.now()-latest.receivedAt);
      let current=false;try{current=(!latest.deviceTimezone||latest.deviceTimezone===latest.timezone)&&currentDay(latest,at)===latest.localDate;}catch{}
      schedule(current?1:60000,()=>check(scope,mine));
    });
  }
  return{stop,start(){stop();const a=deps.read();if(!a)return;active=true;check(a.scope,generation);}};
}
