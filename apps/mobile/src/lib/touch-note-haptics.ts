/** One bounded timeline for capture and replay. No timers, persisted haptic
 * events or count/heart mutations. Two pointers share one 200ms hold clock. */
export type TouchImpact='medium'|'light'|'soft';
export function createTouchHaptics(){'worklet';return {pointers:[] as number[],next:-1,last:-1000};}
export type TouchHaptics=ReturnType<typeof createTouchHaptics>;
export function touchHapticEvent(s:TouchHaptics,kind:number,pointer:number,at:number,now:number):TouchImpact|null{
 'worklet';let effect:TouchImpact|null=null;
 if(kind===0){if(!s.pointers.length)s.next=at+200;if(!s.pointers.includes(pointer)&&s.pointers.length<2)s.pointers.push(pointer);effect='medium';}
 else if(kind===2||kind===3){s.pointers=s.pointers.filter(p=>p!==pointer);if(!s.pointers.length)s.next=-1;}
 else if(kind===4||kind===5)effect='soft';
 // Never replay a backlog after a stall. Discrete events remain bounded by
 // the existing 140ms dense-input safety gap, not a growing request queue.
 if(effect&&now-at<=180&&now-s.last>=140){s.last=now;return effect;}return null;
}
export function advanceTouchHaptics(s:TouchHaptics,now:number):TouchImpact|null{
 'worklet';if(!s.pointers.length||s.next<0||now<s.next)return null;
 const latest=s.next+Math.floor((now-s.next)/200)*200;s.next=latest+200;
 if(now-latest<=180&&now-s.last>=200){s.last=now;return 'light';}return null;
}
export function touchCountdown(duration:number,elapsed:number){
 'worklet';const seconds=Math.max(0,Math.ceil((duration-elapsed)/1000));
 return `${Math.floor(seconds/60).toString().padStart(2,'0')}:${(seconds%60).toString().padStart(2,'0')}`;
}
