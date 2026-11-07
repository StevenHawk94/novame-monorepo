import type {TouchEvent} from '@novame/domain';

type Particle = {x:number;y:number;dx:number;dy:number;size:number;start:number;life:number;kind:number;color:number;spin:number;star:boolean};
const LIMIT=52;
export const RUB_LABELS=['POP!','HEART RUSH!','LOVE BURST!','I FEEL YOU!', "IT'S RAINING LOVE!"] as const;

export function createPlushieHearts(){
 'worklet';
 return {particles:[] as Particle[],strokes:0,rubPointer:-1,rubAt:0,bonks:0,bonkAt:-1000,squeezes:0,label:-1,labelAt:-1000,until:-1};
}
export type PlushieHearts=ReturnType<typeof createPlushieHearts>;
export function rubHeartTier(strokes:number){
 'worklet';
 return strokes>=20?2:strokes>=11?1:0;
}
export function rubHeartBubble(s:PlushieHearts,now:number){
 'worklet';
 const power=Math.min(1,s.strokes/20),bob=Math.sin((now-s.rubAt)/210);
 return {x:.5+bob*.012,y:.63-(24+151*(1-(1-power)**3))/360,size:28+76*power,angle:bob*.075};
}
function add(s:PlushieHearts,x:number,y:number,dx:number,dy:number,size:number,start:number,life:number,kind:number,color:number,spin=0,star=false){
 'worklet';
 if(s.particles.length===LIMIT)s.particles.shift();
 s.particles.push({x,y,dx,dy,size,start,life,kind,color,spin,star});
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
export type HeartSequence={bonks:number;bonkAt:number;squeezes:number};
export function restoreHeartSequence(events:TouchEvent[]):HeartSequence{
 const s={bonks:0,bonkAt:-1000,squeezes:0};
 for(const [time,kind] of events){
  if(kind===4)s.squeezes++;
  if(kind===5){s.bonks=time-s.bonkAt<=700?(s.bonks+1)%5:1;s.bonkAt=time;}
 }
 return s;
}
export function plushieHeartEvent(s:PlushieHearts,kind:number,now:number,showFinals:boolean,reduced:boolean,x=.5,y=.63,pointer=0,sequenceAt=now){
 'worklet';
 if(kind===7){if(!s.strokes){s.rubAt=now;s.rubPointer=pointer;}s.strokes++;return;}
 if(kind===2||kind===3){
  if(!s.strokes||s.rubPointer!==pointer)return;
  const tier=rubHeartTier(s.strokes),p=rubHeartBubble(s,reduced?s.rubAt:now);
  s.strokes=0;
  if(kind===3)return;
  if(showFinals){s.label=tier;s.labelAt=now;}
  if(reduced)add(s,p.x,p.y,0,0,[26,42,58][tier],now,500,4,0);
  else{
   add(s,p.x,p.y,0,0,[34,74,113][tier],now,430,3,0);
   burst(s,p.x,p.y,now,[6,15,25][tier],[58,104,150][tier],[10,15,21][tier]);
  }
 }else if(kind===6){
  if(reduced)add(s,x,y,0,0,24,now,500,4,0);else puff(s,x,y,now,5);
 }else if(kind===4){
  const hit=++s.squeezes;
  for(let i=0;i<2;i++){
   const side=i?1:-1,cheek=x+side*.18,delay=i*130;
   add(s,cheek,y,reduced?0:side*.15,reduced?0:-.20,22+(hit%3),now+delay,820,reduced?4:0,0);
   if(!reduced)add(s,cheek,y,side*.10,-.29,11,now+delay+90,700,0,1);
  }
  if(showFinals&&hit%5===0){
   s.label=4;s.labelAt=now;
   for(let i=0;i<(reduced?7:36);i++){
    const lane=(i%9+.5)/9+((i*5)%7-3)*.009,delay=Math.floor(i/9)*145+i*7%80;
    add(s,lane,reduced?.25+(i%2)*.45:0,((i*13)%21-10)*.006,1.08,14+(i*7)%21,now+delay,1180+(i*17)%560,reduced?5:2,i%2);
   }
  }
 }else if(kind===5){
  const hits=sequenceAt-s.bonkAt<=700?s.bonks+1:1;
  s.bonkAt=sequenceAt;s.bonks=hits===5?0:hits;
  if(showFinals&&hits===5){
   s.label=3;s.labelAt=now;
   add(s,.5,.63,0,0,reduced?66:91,now,420,reduced?4:6,0);
   if(!reduced){
    add(s,.5,.63,0,0,192,now+125,485,3,0);
    burst(s,.5,.63,now+125,40,233,16);
   }
  }else if(reduced)add(s,.5,.63,0,0,22+hits*4,now,500,4,0);
  else puff(s,.5,.63,now,1+Math.min(4,hits)*2,.8+Math.min(4,hits)*.13);
 }
 if(showFinals&&s.labelAt===now)s.until=Math.max(s.until,now+900);
}
export function trimPlushieHearts(s:PlushieHearts,now:number){
 'worklet';
 s.particles=s.particles.filter(p=>p.start+p.life>now);
 return s;
}
