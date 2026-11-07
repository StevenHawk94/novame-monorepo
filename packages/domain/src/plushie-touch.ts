/** Versioned wire protocol. Coordinates are relative to the toy alpha bounds,
 * never screen pixels, private photo bytes or Metro numeric asset IDs. */
export const TOUCH_RULES={version:5,durationMs:30000,maxTouches:999,maxEvents:8192,maxBytes:262144,
  sampleMs:34,hapticGapMs:200,holdMs:500,plusHistoryLimit:10,freeMonthly:1,plusDaily:1} as const;
export type TouchVersion=1|2|3|4|5;
/** Old messages/checkpoints retain their original clock and counting rules. */
export function touchDuration(version:TouchVersion):30000|60000{'worklet';return version>=3?30000:60000;}
// Down, move, up, cancel, squeeze, bonk, tap, rub reversal, sustained Tap (v5). For a reversal x is active milliseconds and y is zero.
export type TouchEvent=[number,number,number,number,number];
export type TouchClip={version:TouchVersion;durationMs:30000|60000;touches:number;events:TouchEvent[]};
export type TouchQuality='full'|'standard'|'light';
type TouchSendAccess={sameDomain:boolean;sendAllowed?:boolean;hasPlus:boolean;sendHasPlus?:boolean};
/** Server transport permission is not proof of shared economic/Plus identity.
 * Old servers omit the new fields, retaining their existing same-domain gate. */
export function touchSendAllowed(meta:TouchSendAccess|null|undefined){
 return !!meta&&(meta.sendAllowed===true||(meta.sendAllowed===undefined&&meta.sameDomain===true));
}
export function touchSendHasPlus(meta:TouchSendAccess|null|undefined){
 return !!meta&&(meta.sendHasPlus===true||(meta.sendHasPlus===undefined&&meta.hasPlus===true));
}
/** Incremental, shared by recorder/playback; two fingers share one hold clock.
 * V1 remains release-counted. V2 never manufactures up/down events for holds. */
export function createTouchCounter(version:TouchVersion){'worklet';return {version,count:0,held:0,next:-1,tap:0,rubMs:0,squeeze:0,bonk:0};}
export function advanceTouchCounter(s:ReturnType<typeof createTouchCounter>,until:number){
 'worklet';const end=Math.min(touchDuration(s.version)-1,until);
 if(s.version>=2&&s.version<4&&s.held&&s.next>=0&&s.next<=end){
  const n=Math.floor((end-s.next)/500)+1;s.count=Math.min(999,s.count+n);s.next+=n*500;
 }
}
export function rubTouchPoints(ms:number){'worklet';return ms>0?Math.max(1,Math.floor(ms/700)):0;}
export function countTouchEvent(s:ReturnType<typeof createTouchCounter>,e:TouchEvent){
 'worklet';advanceTouchCounter(s,e[0]);const k=e[1];
 if(s.version>=4){
  if(k===4)s.squeeze++;else if(k===5)s.bonk++;else if(k===6||k===8)s.tap++;else if(k===7)s.rubMs+=e[3];
  s.count=Math.min(999,s.tap+s.squeeze+s.bonk+rubTouchPoints(s.rubMs));
  return;
 }
 if(k===0){if(s.version>=2&&!s.held){s.count=Math.min(999,s.count+1);s.next=e[0]+500;}s.held++;}
 else if(k===2||k===3){s.held--;if(!s.held)s.next=-1;if(s.version===1&&k===2)s.count=Math.min(999,s.count+1);}
 else if(k>=4)s.count=Math.min(999,s.count+1);
}
export function validateTouchClip(value:unknown,allowEmptyRecording=false):value is TouchClip{
 const c=value as TouchClip;
 if(!c||![1,2,3,4,5].includes(c.version)||c.durationMs!==touchDuration(c.version)||!Number.isInteger(c.touches)
  ||c.touches<(allowEmptyRecording&&c.version>=4?0:1)||c.touches>TOUCH_RULES.maxTouches||!Array.isArray(c.events)||!c.events.length||c.events.length>TOUCH_RULES.maxEvents)return false;
 if(Object.keys(c).length!==4)return false;
 const held=new Set<number>(),rubAt=[-1,-1],tapped=[-1,-1],downAt=[0,0],heldTick=[0,0],autoTapped=[false,false],counter=createTouchCounter(c.version);let previous=-1,count=0,rubPointer=-1;
 for(const e of c.events){
  if(!Array.isArray(e)||e.length!==5||!e.every(Number.isSafeInteger))return false;
  const [t,k,p,x,y]=e;
  if(t<previous||t<0||t>c.durationMs||k<0||k>(c.version===5?8:c.version===4?7:5)||p<0||p>1||x< -1000||x>(k===7?30000:2000)||y< -1000||y>2000)return false;
  if(c.version>=2&&t===c.durationMs&&(k===0||k>=4))return false;
  if(previous<0&&(t!==0||![0,4,5].includes(k)))return false;
  previous=t;
  if(k===0){if(held.has(p)||x<0||x>1000||y<0||y>1000)return false;held.add(p);rubAt[p]=t;tapped[p]=-1;downAt[p]=t;heldTick[p]=0;autoTapped[p]=false;}
  else if(k<4){
   if(!held.has(p)||tapped[p]>=0&&(k!==2||t!==tapped[p]))return false;
   if(k>=2){held.delete(p);if(rubPointer===p)rubPointer=-1;if(k===2)count++;}
  }else if(k<6){if(p!==0||x!==0||y!==0)return false;count++;}
  else if(k===6){
   if(!held.has(p)||tapped[p]>=0||rubPointer===p||autoTapped[p])return false;
   tapped[p]=t;
  }else if(k===7){
   if(!held.has(p)||tapped[p]>=0||rubPointer>=0&&rubPointer!==p||x<1||x>t-rubAt[p]||y!==0)return false;
   rubPointer=p;rubAt[p]=t;
  }else{
   const tick=Math.floor((t-downAt[p])/200);
   if(c.version!==5||!held.has(p)||tapped[p]>=0||rubPointer>=0||tick<=heldTick[p])return false;
   heldTick[p]=tick;autoTapped[p]=true;rubAt[p]=t;
  }
  countTouchEvent(counter,e);
 }
 // Match PostgreSQL jsonb::text's comma/colon whitespace budget exactly for
 // this numeric-only schema, not JS UTF-16 length of arbitrary extra fields.
 return held.size===0&&(c.version===1?count:counter.count)===c.touches&&JSON.stringify(c).replace(/[:,]/g,'$& ').length<=TOUCH_RULES.maxBytes;
}
