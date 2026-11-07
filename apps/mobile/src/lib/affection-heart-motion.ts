// Presentation only, adapted from the user's burrow-heart-motion.html.
// Stable templates are prepared once; no per-frame random generation or IO.
export type HeartPoint={x:number;y:number};
export type HeartPose=HeartPoint&{size:number;angle:number;opacity:number};
export const HEART_PATH='M0 .45 C-.13 .31 -.51 .11 -.51 -.16 C-.51 -.43 -.18 -.51 0 -.28 C.18 -.51 .51 -.43 .51 -.16 C.51 .11 .13 .31 0 .45 Z';
export const HEART_COLORS=['#ffe0c1','#f8afa8','#f47e91','#ffc6d1','#d75a70'];
export const HEART_BURST_MS=1020,HEART_FLOAT_COUNT=20,HEART_GATHER_COUNT=39;
export const HEART_RECEIVE_PLAYBACK_RATE=.5;
export const HEART_GATHER_MS=800/HEART_RECEIVE_PLAYBACK_RATE,HEART_BUTTON_MS=290/HEART_RECEIVE_PLAYBACK_RATE,HEART_COLLECT_MS=HEART_GATHER_MS+HEART_BUTTON_MS;
const seed=(i:number,s:number)=>((i*92821+s*68917)%997)/997;
const range=(i:number,s:number,a:number,b:number)=>a+(b-a)*seed(i,s);
// Decorrelated, fixed burst scatter: different speeds/distances in every
// direction, rather than neighboring hearts forming a rotating ring.
const burstSeed=(i:number,s:number)=>{let x=Math.imul(i+1,0x9e3779b1)^Math.imul(s+1,0x85ebca6b);x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return((x^(x>>>16))>>>0)/4294967296;};
const burstRange=(i:number,s:number,a:number,b:number)=>a+(b-a)*burstSeed(i,s);
const burst=Array.from({length:24},(_,i)=>({delay:75+burstRange(i,1,0,65),life:burstRange(i,2,620,880),radius:burstSeed(i,3),direction:i/24*Math.PI*2+burstRange(i,4,-.11,.11),size:burstRange(i,5,8,23),angle:burstRange(i,6,-.5,.5)}));
const floats=Array.from({length:HEART_FLOAT_COUNT},(_,i)=>{
 const side=i%2?-1:1;return{side,offset:range(i,7,16,61)*side,up:range(i,8,17,32),dx:side*range(i,9,8,35),dy:range(i,10,-125,-75),life:range(i,11,1900,2750),size:range(i,12,7,17),angle:range(i,13,-.5,.5),phase:range(i,14,0,6)};
});
const arrivals=Array.from({length:HEART_GATHER_COUNT},(_,i)=>({side:i%2?1:-1,offset:range(i,15,.25,.47),y:seed(i,16),size:range(i,17,9,19),angle:range(i,18,-.5,.5),delay:range(i,19,0,175)}));
function clamp(t:number){'worklet';return Math.max(0,Math.min(1,t));}
function mix(a:number,b:number,t:number){'worklet';return a+(b-a)*t;}
function empty():HeartPose{'worklet';return{x:0,y:0,size:0,angle:0,opacity:0};}
// Define helpers before callers: the native Worklets transform captures
// closures at initialization, unlike ordinary JS function hoisting.
function rangeWorklet(i:number,a:number,b:number){'worklet';return mix(a,b,((i*92821+23*68917)%997)/997);}
export function burstHeartPose(i:number,clock:number,source:HeartPoint,width:number):HeartPose{
 'worklet';const p=burst[i];if(!p||clock<p.delay||clock>=p.delay+p.life)return empty();
 const t=clamp((clock-p.delay)/p.life),ease=1-Math.pow(1-t,3.2),distance=mix(72,Math.min(width*.52,220),p.radius);
 const dx=Math.cos(p.direction)*distance,dy=Math.sin(p.direction)*distance*.72;
 return{x:source.x+dx*ease,y:source.y+dy*ease+30*t*t,size:p.size*mix(.42,1,Math.min(1,t*8))*mix(1,.67,t),angle:p.angle+t*dx*.009,opacity:clamp(t*15)*clamp((1-t)*2.9)};
}
export function floatingHeartPose(i:number,clock:number,source:HeartPoint):HeartPose{
 'worklet';const p=floats[i],age=clock-515-i*200;if(!p||age<0)return empty();
 const elapsed=age%(HEART_FLOAT_COUNT*200);if(elapsed>=p.life)return empty();
 const t=elapsed/p.life,sway=Math.sin(p.phase+t*7)-Math.sin(p.phase);
 return{x:source.x+p.offset+p.dx*t+11*sway,y:source.y-p.up+p.dy*t,size:2*p.size*mix(.65,1.08,t),angle:0,opacity:clamp(t*7)*clamp((1-t)*3.5)*.92};
}
export function gatheredHeartPose(i:number,clock:number,floatClock:number,source:HeartPoint,target:HeartPoint,width:number,height:number):HeartPose{
 'worklet';const existing=i<HEART_FLOAT_COUNT,extra=arrivals[i-HEART_FLOAT_COUNT];
 const base=existing?floatingHeartPose(i,floatClock,source):extra?{x:clamp(.5+extra.side*extra.offset)*width,y:mix(94,Math.max(94,height-44),extra.y),size:2*extra.size,angle:0,opacity:1}:empty();
 if(base.opacity<=.08)return empty();
 const delay=existing?0:extra.delay,life=rangeWorklet(i,420,610),side=base.x<target.x?-1:1;
 const age=clock*HEART_RECEIVE_PLAYBACK_RATE-delay;if(age<0)return existing?base:empty();if(age>=life)return empty();
 const t=clamp(age/life),u=t*t*(1.6-.6*t),v=1-u,cx=side<0?(width<350?14:24):width-(width<350?14:24),cy=mix(base.y,target.y,.56)+rangeWorklet(i+17,-22,22);
 return{x:v*v*base.x+2*v*u*cx+u*u*target.x,y:v*v*base.y+2*v*u*cy+u*u*target.y,size:base.size*mix(1,.25,u),angle:0,opacity:base.opacity*clamp((1-t)*10)*(existing?1:clamp(t*9))};
}
export function collectButtonScale(clock:number){
 'worklet';if(clock<HEART_GATHER_MS||clock>=HEART_COLLECT_MS)return 1;
 const t=(clock-HEART_GATHER_MS)/HEART_BUTTON_MS;
 return t<.43?mix(.96,1.08,1-Math.pow(1-t/.43,3)):mix(1.08,1,1-Math.pow(1-(t-.43)/.57,3));
}
