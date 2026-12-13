import type {TouchEvent} from '@novame/domain';

export const MAX_PLUSHIE_PARTICLES=256;
export const FALLBACK_PLUSHIE_PARTICLES=96;
export const PLUSHIE_RAINBOW=['#ff547c','#ffc151','#b4dd68','#67dacf','#9298ff','#eb8cf2'];
export const PLUSHIE_PINK=['#ff61a7','#ffa5cd','#ff377d','#ffd2e5'];
export const PLUSHIE_STICKER='#fff6f1';
export const PLUSHIE_PARTICLE_HEART='M0,-.39 C-.30,-.82 -.86,-.53 -.86,-.12 C-.86,.29 -.39,.62 0,.9 C.39,.62 .86,.29 .86,-.12 C.86,-.53 .30,-.82 0,-.39Z';
export const PLUSHIE_PARTICLE_STAR='M0,-1 L.23,-.23 L1,0 L.23,.23 L0,1 L-.23,.23 L-1,0 L-.23,-.23 Z';
export const PLUSHIE_GEM_FACETS='M-.85,-.24 L-.32,-.50 L0,-.18 L.35,-.53 L.84,-.2 L.40,.20 L0,.85 L-.22,.18 Z';
export const PLUSHIE_GEM_SHINE='M-.85,-.24 L-.32,-.50 L0,-.18 L-.22,.18 Z M.35,-.53 L.84,-.2 L.40,.20 L0,-.18 Z';
type ParticleKind=0|1|2|4|5|6|7|8;
type Particle = {id:number;x:number;y:number;dx:number;dy:number;size:number;start:number;life:number;kind:ParticleKind;color:number;spin:number;star:boolean;slot:number};
export const PLUSHIE_FEEDBACK_POP_MS=200;
export const PLUSHIE_FEEDBACK_HOLD_MS=1000;
export const PLUSHIE_FEEDBACK_FADE_MS=190;
export const PLUSHIE_FEEDBACK_DURATION_MS=PLUSHIE_FEEDBACK_POP_MS+PLUSHIE_FEEDBACK_HOLD_MS+PLUSHIE_FEEDBACK_FADE_MS;
const LEGACY_LABELS=['POP!','HEART RUSH!','LOVE BURST!','I FEEL YOU!', "IT'S RAINING LOVE!" ] as const;
const tapLabels=['YOU HAVE MY ATTENTION.','INSTANT BUTTERFLIES.','STILL GIVING ME BUTTERFLIES.','OKAY, OFFICIALLY OBSESSED.','AGAIN? CUTE.'];
const squeezeLabels=["IT’S RAINY LOVE!",'OOPS. ALL MY FEELINGS.','ONE LIFETIME OF THIS, PLEASE.','MY HEART PICKED YOU. AGAIN.','MISSED YOU THIS MUCH.'];
const bonkLabels=['LOVE YOU TOO, WEIRDO.','MY FAVORITE KIND OF TROUBLE.','STILL MY FAVORITE HUMAN.','RUDE. ADORABLE. CONTINUE.','FLIRTING DETECTED.'];
const rubLabels=['POP!','YEP. RIGHT HERE.','SOFT SPOT UNLOCKED.','MORE OF THIS, PLEASE.',
 'HEART RUSH!',"OKAY, I’M ALL YOURS.",'CURRENTLY MELTING.','SO MUCH FOR PLAYING COOL.',
 'LOVE BURST!','ALL THIS LOVE. FOR YOU.',"YOU’RE MAKING ME BLUSH.",'FALLING FOR YOU. AGAIN.'];
export const RUB_LABELS=[...LEGACY_LABELS,...tapLabels,...squeezeLabels,...bonkLabels,...rubLabels];

export function createPlushieHearts(modern=false){
 'worklet';
 return {modern,serial:0,nextSlot:0,slots:Array<Particle|null>(MAX_PLUSHIE_PARTICLES).fill(null),particles:[] as Particle[],taps:0,tapCombo:0,tapAt:-10000,bonkTotal:0,rubReleases:[0,0,0],strokes:0,rubPointer:-1,rubAt:0,rubFrom:0,rubGrowthAt:0,bonks:0,bonkAt:-1000,squeezes:0,squeezeCombo:0,squeezeAt:-10000,label:-1,labelAt:-1000,until:-1};
}
export type PlushieHearts=ReturnType<typeof createPlushieHearts>;
export function rubHeartTier(strokes:number){
 'worklet';
 return strokes>=20?2:strokes>=11?1:0;
}
function rubHeartPower(s:PlushieHearts,now:number){
 'worklet';
 if(!s.strokes)return 0;
 const progress=Math.max(0,Math.min(1,(now-s.rubGrowthAt)/160));
 return s.rubFrom+(Math.min(1,s.strokes/20)-s.rubFrom)*(1-(1-progress)**3);
}
export function rubHeartBubble(s:PlushieHearts,now:number,reduced=false){
 'worklet';
 const power=reduced?Math.min(1,s.strokes/20):rubHeartPower(s,now),bob=Math.sin((now-s.rubAt)/210);
 return {x:.5+bob*.012,y:.63-(24+151*(1-(1-power)**3))/360,size:28+76*power,angle:bob*.075};
}
function add(s:PlushieHearts,x:number,y:number,dx:number,dy:number,size:number,start:number,life:number,kind:ParticleKind,color:number,spin=0,star=false){
 'worklet';
 // Delayed particles also own their slots. A subsequent burst can use only
 // slots whose entire animation has finished.
 let slot=s.nextSlot;
 while(slot<MAX_PLUSHIE_PARTICLES&&s.slots[slot])slot++;
 if(slot===MAX_PLUSHIE_PARTICLES)return;
 const particle={id:++s.serial,x,y,dx,dy,size,start,life,kind,color,spin,star,slot};
 s.slots[slot]=particle;s.nextSlot=slot+1;s.particles.push(particle);
 s.until=Math.max(s.until,start+life);
}
function variation(seed:number){
 'worklet';
 const n=Math.sin(seed*12.9898)*43758.5453;
 return n-Math.floor(n);
}
type BurstKind=0|1|6|7|8;
function burst(s:PlushieHearts,x:number,y:number,now:number,count:number,reach:number,size:number,kind:BurstKind,seed:number,direction=0){
 'worklet';
 const firework=kind===0||kind===1,life=kind===0?1110:kind===1?1120:kind===7?930:1020;
 const rotation=variation(seed)*2*Math.PI;
 for(let i=0;i<count;i++){
  const wave=firework&&count>1&&i>=Math.ceil(count*.65),delay=firework?(wave?180:0)+i%3*45:0;
  const r=reach*(wave?.85+.23*variation(seed+i*7+1):.52+.33*variation(seed+i*7+1));
  const a=kind===7?(i/Math.max(1,count-1)-.5)*1.5:rotation+i/count*2*Math.PI;
  add(s,x,y,Math.cos(a)*r*(kind===7?direction:1),(kind===6||kind===8)?r:Math.sin(a)*r,
   (5+7*variation(seed+i*7+3))*size,now+delay,life,kind,i,
   -.85+1.7*variation(seed+i*7+5),kind===7&&i%3===0);
 }
}
export type HeartSequence={bonks:number;bonkAt:number;squeezes:number;taps?:number;tapCombo?:number;tapAt?:number;bonkTotal?:number;rubReleases?:number[]};
export function trimPlushieHearts(s:PlushieHearts,now:number){
 'worklet';
 if(s.particles.some(p=>p.start+p.life<=now)){
  s.particles=s.particles.filter(p=>{
   if(p.start+p.life>now)return true;
   s.slots[p.slot]=null;
   s.nextSlot=Math.min(s.nextSlot,p.slot);
   return false;
  });
 }
 return s;
}
export function plushieHeartEvent(s:PlushieHearts,kind:number,now:number,showFinals:boolean,reduced:boolean,x=.5,y=kind===5?0:.63,pointer=0,sequenceAt=now){
 'worklet';
 if(kind===7){
  // Retarget from the currently visible pose, even if the prior 160ms easing
  // is still running. The existing UI clock drives growth without JS timers.
  s.rubFrom=rubHeartPower(s,now);s.rubGrowthAt=now;
  if(!s.strokes){s.rubAt=now;s.rubPointer=pointer;}
  s.strokes++;return;
 }
 if(kind===2||kind===3){
  if(!s.strokes||s.rubPointer!==pointer)return;
  const tier=rubHeartTier(s.strokes),p=rubHeartBubble(s,reduced?s.rubAt:now,reduced);
  s.strokes=0;
  if(kind===3)return;
  if(showFinals){s.label=s.modern?20+tier*4+(s.rubReleases[tier]++%4):tier;s.labelAt=now;}
  trimPlushieHearts(s,now);
  if(reduced)add(s,p.x,p.y,0,0,[26,42,58][tier],now,500,4,0);
  else burst(s,p.x,p.y,now,[11,20,29][tier],135*[.58,.96,1.35][tier],[.8,1.02,1.24][tier],1,13+sequenceAt);
 }else if(kind===6||kind===8){
  s.taps++;s.tapCombo=sequenceAt-s.tapAt>1000?1:Math.min(5,s.tapCombo+1);s.tapAt=sequenceAt;
  trimPlushieHearts(s,now);
  if(reduced)add(s,x,y,0,0,24,now,500,4,0);else burst(s,x,y,now,s.modern?s.tapCombo:5,140*.72,.88,0,s.taps*17);
  if(showFinals&&s.modern&&s.taps%10===0){s.label=5+(Math.floor(s.taps/10)-1)%5;s.labelAt=now;}
 }else if(kind===4){
  const hit=++s.squeezes;
  s.squeezeCombo=sequenceAt-s.squeezeAt>1000?1:Math.min(5,s.squeezeCombo+1);s.squeezeAt=sequenceAt;
  trimPlushieHearts(s,now);
  for(let i=0;i<2;i++){
   const side=i?1:-1,cheek=x+side*.18,delay=i*130;
   if(reduced)add(s,cheek,y,0,0,22+(hit%3),now+delay,500,4,i);
   else burst(s,cheek,y,now+delay,[3,5,6,8,9][s.squeezeCombo-1],144*.5,.8,7,hit*13+i,side);
  }
  if(showFinals&&hit%5===0){
   if(!s.modern||hit%10===0){s.label=s.modern?10+(Math.floor(hit/10)-1)%5:4;s.labelAt=now;}
   const count=reduced?11:54;
   for(let i=0;i<count;i++){
    const wave=i%4,columns=Math.ceil((count-wave)/4);
    const lane=(23+(Math.floor(i/4)+.5)*404/columns+(variation(i+hit*11)-.5)*20)/450;
    const delay=wave*145+variation(i+13)*80;
    add(s,lane,reduced?.25+wave*.13:-16/975,(variation(i+19)-.5)*66,1+45/975,
     8+variation(i+23)*9,now+delay,reduced?740:1180+variation(i+29)*560,reduced?5:2,i,(variation(i+31)-.5)*1.3);
   }
  }
 }else if(kind===5){
  const hits=sequenceAt-s.bonkAt<=700?s.bonks+1:1;
  s.bonkTotal++;
  if(showFinals&&s.modern&&s.bonkTotal%10===0){s.label=15+(Math.floor(s.bonkTotal/10)-1)%5;s.labelAt=now;}
  s.bonkAt=sequenceAt;s.bonks=hits===5?0:hits;
  trimPlushieHearts(s,now);
  if(showFinals&&hits===5&&!s.modern){s.label=3;s.labelAt=now;}
  if(reduced)add(s,x,y,0,0,showFinals&&hits===5?66:22+hits*4,now,500,4,0);
  else if(showFinals&&hits===5)burst(s,x,y,now,30,120*1.5,1.35,6,s.bonkTotal*19);
  else{
   const strength=Math.min(4,hits);
   burst(s,x,y,now,Math.round(19*(.28+strength*.15)),120*(.62+strength*.1),.76+strength*.08,8,s.bonkTotal*19);
  }
 }
 if(showFinals&&s.labelAt===now)s.until=Math.max(s.until,now+PLUSHIE_FEEDBACK_DURATION_MS);
}
export function restoreHeartSequence(events:TouchEvent[],version=4):HeartSequence{
 const s=createPlushieHearts(version>=5);
 for(const [time,kind,p,x,y] of events){
  if(kind>=4||kind===2||kind===3)plushieHeartEvent(s,kind,time,true,true,x/1000,y/1000,p);
 }
 return {bonks:s.bonks,bonkAt:s.bonkAt,squeezes:s.squeezes,taps:s.taps,tapCombo:0,tapAt:-10000,bonkTotal:s.bonkTotal,rubReleases:s.rubReleases};
}
