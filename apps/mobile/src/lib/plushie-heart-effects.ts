import type {TouchEvent} from '@novame/domain';

type Particle = {id:number;x:number;y:number;dx:number;dy:number;size:number;start:number;life:number;kind:number;color:number;spin:number;star:boolean;slot:number};
const LIMIT=52;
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
 return {modern,serial:0,slots:Array<Particle|null>(LIMIT).fill(null),eventAt:0,particles:[] as Particle[],taps:0,tapCombo:0,tapAt:-10000,bonkTotal:0,rubReleases:[0,0,0],strokes:0,rubPointer:-1,rubAt:0,rubFrom:0,rubGrowthAt:0,bonks:0,bonkAt:-1000,squeezes:0,label:-1,labelAt:-1000,until:-1};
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
function add(s:PlushieHearts,x:number,y:number,dx:number,dy:number,size:number,start:number,life:number,kind:number,color:number,spin=0,star=false){
 'worklet';
 let slot=s.slots.findIndex(p=>!p||p.start+p.life<=s.eventAt);
 if(slot<0){slot=0;for(let i=1;i<LIMIT;i++)if(s.slots[i]!.start+s.slots[i]!.life<s.slots[slot]!.start+s.slots[slot]!.life)slot=i;}
 const particle={id:++s.serial,x,y,dx,dy,size,start,life,kind,color,spin,star,slot};
 s.slots[slot]=particle;s.particles=s.particles.filter(p=>p.slot!==slot);s.particles.push(particle);
 s.until=Math.max(s.until,start+life);
}
function puff(s:PlushieHearts,x:number,y:number,now:number,n:number,power=1){
 'worklet';
 for(let i=0;i<n;i++){
  const spread=n===1?0:i/(n-1)-.5;
  add(s,x,y,spread*.38*power,-(.14+(i%3)*.045)*power,(13+(i*7)%12)*power,now+i*43,740+i%3*120,0,i%2,spread*.7);
 }
}
function burst(s:PlushieHearts,x:number,y:number,now:number,n:number,distance:number,size:number){
 'worklet';
 for(let i=0;i<n;i++){
  const angle=i*Math.PI*2/n,travel=distance/360*(.65+(i%7)*.075);
  add(s,x,y,Math.cos(angle)*travel,Math.sin(angle)*travel*.86,size+(i%5)*2,now+(i%4)*18,650+(i%5)*80,1,i%2,(i%7-3)*.26,i%5===0);
 }
}
export type HeartSequence={bonks:number;bonkAt:number;squeezes:number;taps?:number;tapCombo?:number;tapAt?:number;bonkTotal?:number;rubReleases?:number[]};
export function restoreHeartSequence(events:TouchEvent[],version=4):HeartSequence{
 const s=createPlushieHearts(version>=5);
 for(const [time,kind,p,x,y] of events){
  if(kind>=4||kind===2||kind===3)plushieHeartEvent(s,kind,time,true,true,x/1000,y/1000,p);
 }
 return {bonks:s.bonks,bonkAt:s.bonkAt,squeezes:s.squeezes,taps:s.taps,tapCombo:0,tapAt:-10000,bonkTotal:s.bonkTotal,rubReleases:s.rubReleases};
}
export function plushieHeartEvent(s:PlushieHearts,kind:number,now:number,showFinals:boolean,reduced:boolean,x=.5,y=kind===5?0:.63,pointer=0,sequenceAt=now){
 'worklet';
 s.eventAt=now;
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
  if(reduced)add(s,p.x,p.y,0,0,[26,42,58][tier],now,500,4,0);
  else{
   add(s,p.x,p.y,0,0,[34,74,113][tier],now,430,3,0);
   burst(s,p.x,p.y,now,[6,15,25][tier],[58,104,150][tier],[10,15,21][tier]);
  }
 }else if(kind===6||kind===8){
  s.taps++;s.tapCombo=sequenceAt-s.tapAt>1000?1:Math.min(5,s.tapCombo+1);s.tapAt=sequenceAt;
  if(reduced)add(s,x,y,0,0,24,now,500,4,0);else puff(s,x,y,now,s.modern?s.tapCombo:5);
  if(showFinals&&s.modern&&s.taps%10===0){s.label=5+(Math.floor(s.taps/10)-1)%5;s.labelAt=now;}
 }else if(kind===4){
  const hit=++s.squeezes;
  for(let i=0;i<2;i++){
   const side=i?1:-1,cheek=x+side*.18,delay=i*130;
   add(s,cheek,y,reduced?0:side*.15,reduced?0:-.20,22+(hit%3),now+delay,820,reduced?4:0,0);
   if(!reduced)add(s,cheek,y,side*.10,-.29,11,now+delay+90,700,0,1);
  }
  if(showFinals&&hit%5===0){
   if(!s.modern||hit%10===0){s.label=s.modern?10+(Math.floor(hit/10)-1)%5:4;s.labelAt=now;}
   for(let i=0;i<(reduced?7:36);i++){
    const lane=(i%9+.5)/9+((i*5)%7-3)*.009,delay=Math.floor(i/9)*145+i*7%80;
    add(s,lane,reduced?.25+(i%2)*.45:0,((i*13)%21-10)*.006,1.08,14+(i*7)%21,now+delay,1180+(i*17)%560,reduced?5:2,i%2);
   }
  }
 }else if(kind===5){
  const hits=sequenceAt-s.bonkAt<=700?s.bonks+1:1;
  s.bonkTotal++;
  if(showFinals&&s.modern&&s.bonkTotal%10===0){s.label=15+(Math.floor(s.bonkTotal/10)-1)%5;s.labelAt=now;}
  s.bonkAt=sequenceAt;s.bonks=hits===5?0:hits;
  if(showFinals&&hits===5){
   if(!s.modern){s.label=3;s.labelAt=now;}
   add(s,x,y,0,0,reduced?66:91,now,420,reduced?4:6,0);
   if(!reduced){
    add(s,x,y,0,0,192,now+125,485,3,0);
    burst(s,x,y,now+125,40,233,16);
   }
  }else if(reduced)add(s,x,y,0,0,22+hits*4,now,500,4,0);
  else puff(s,x,y,now,1+Math.min(4,hits)*2,.8+Math.min(4,hits)*.13);
 }
 if(showFinals&&s.labelAt===now)s.until=Math.max(s.until,now+PLUSHIE_FEEDBACK_DURATION_MS);
}
export function trimPlushieHearts(s:PlushieHearts,now:number){
 'worklet';
 s.particles=s.particles.filter(p=>p.start+p.life>now);
 return s;
}
