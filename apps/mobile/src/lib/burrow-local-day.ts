/** Server-time projection only. Changing the device wall clock cannot reset tasks. */
const formatters=new Map<string,Intl.DateTimeFormat>();
/** Unknown device metadata must not silently request a move back to UTC. */
export function deviceTimezone():string|null{
 try{const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;return typeof zone==='string'&&zone.length>0&&zone.length<=100?zone:null;}
 catch{return null;}
}
export type EconomicCalendar={version:2;timezone:string;localDate:string;nextResetAt:string;
 holdFrom:string|null;holdUntil:string|null;heldDate:string|null;previousTimezone:string|null;
 history?:{from:string|null;timezone:string;heldDate:string|null;holdUntil:string|null}[]};
/** A zone handoff holds the ORIGINAL business day, including across the old
 * midnight. Never infer a refill simply from the phone's display date. */
export function burrowEconomicDay(data:{localDate:string;economicTimezone?:string;economicCalendar?:EconomicCalendar;
 profile:{timezone_name?:string|null}},at:number):string{
 const c=data.economicCalendar;
 if(c?.version===2){
  if(c.history?.length){
   const period=c.history.find(p=>p.from===null||at>=Date.parse(p.from));
   // Bounded history does not invent an attribution for an ancient event.
   // Its server-confirmed quest/status snapshot remains the source of truth.
   if(!period)return '';
   if(period.heldDate&&at<Date.parse(period.holdUntil??''))return period.heldDate;
   return burrowLocalDay(at,period.timezone);
  }
  const from=Date.parse(c.holdFrom??''),until=Date.parse(c.holdUntil??'');
  if(c.heldDate&&at>=from&&at<until)return c.heldDate;
  return burrowLocalDay(at,at<from?c.previousTimezone:c.timezone);
 }
 return burrowLocalDay(at,data.economicTimezone??data.profile.timezone_name);
}
export function burrowLocalDay(serverTime: number, timezone: string | null | undefined): string {
  const zone=timezone||'UTC';let formatter=formatters.get(zone);
  if(!formatter){
    formatter=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
    if(formatters.size>=8)formatters.delete(formatters.keys().next().value!);
    formatters.set(zone,formatter);
  }
  const parts=formatter.formatToParts(new Date(serverTime));
  const value=(type:string)=>parts.find(part=>part.type===type)?.value??'';
  return `${value('year')}-${value('month')}-${value('day')}`;
}
