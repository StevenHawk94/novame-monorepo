import {createVisitorPhrases} from './gallery-model';

// Retain the shuffled deck across visits without persisting any account data.
export function visitorSpeech(random=Math.random){
 const next=createVisitorPhrases(random);
 let heart=false;
 return ()=>{
  heart=!heart&&random()<.15;
  return heart?'♥':next();
 };
}
const nextSpeech=visitorSpeech();

export function visitorWalk(from:number,random=Math.random){
 let direction=random()<.5?-1:1;
 if(14-from*direction<10)direction*=-1;
 const steps=Math.min(2+Math.floor(random()*3),Math.floor((14-from*direction)/5));
 return {from,to:from+direction*steps*5,steps,stepMs:155+random()*55,first:random()<.5?0:1,elapsed:0};
}

export type VisitorFrame={offset:number;pose:number;lift:number;phrase:string;breathing:boolean};
export const standing:VisitorFrame={offset:0,pose:0,lift:0,phrase:'',breathing:false};
type Actor={
 page:number;center:number;wait:number;walk?:ReturnType<typeof visitorWalk>;
 frame:VisitorFrame;paint:(frame:VisitorFrame)=>void;
};

// One clock for the entire FlatList, including partial pages at either edge.
// Only changed sprites receive updates. Scroll offsets never enter React state.
export function visitorViewport(width:number,scale:number,random=Math.random,say=nextSpeech){
 const actors=new Set<Actor>();
 let x=0,active=false,reduced=true,scrolling=false;
 let speaker:Actor|undefined,speechIn=1300+random()*700;
 let timer:ReturnType<typeof setTimeout>|undefined,previous=0,carry=0;
 const center=(a:Actor)=>a.center+a.frame.offset*scale-x;
 function paint(a:Actor,patch:Partial<VisitorFrame>){
  if((Object.keys(patch) as (keyof VisitorFrame)[]).every(k=>a.frame[k]===patch[k]))return;
  a.frame={...a.frame,...patch};
  a.paint(a.frame);
 }
 function quiet(){
  if(!speaker)return;
  paint(speaker,{phrase:'',breathing:false});
  speaker.wait=550+random()*750;
  speaker=undefined;
  speechIn=2000;
 }
 function speak(visible:Actor[]){
  const inside=visible.filter(a=>center(a)>=16*width/390&&center(a)<=374*width/390);
  const middle=inside.filter(a=>center(a)>=76*width/390&&center(a)<=314*width/390);
  const pool=middle.length?middle:inside;
  const resting=pool.filter(a=>!a.walk);
  const choices=resting.length?resting:pool;
  if(!choices.length){speechIn=500;return;}
  speaker=choices[Math.floor(random()*choices.length)];
  speaker.walk=undefined;
  paint(speaker,{pose:0,lift:0,phrase:say(),breathing:!reduced});
  speechIn=5000;
 }
 function tick(){
  clearTimeout(timer);
  const now=Date.now();
  const running=active&&!scrolling;
  // Preserve time since the last timer callback when dragging interrupts a
  // long rest. Repeated short drags must not restart the speech countdown.
  if(previous)carry+=Math.max(0,now-previous);
  const dt=carry;
  if(running)carry=0;
  previous=running?now:0;
  const visible:Actor[]=[];
  for(const a of actors){
   const shown=center(a)>-31*scale&&center(a)<width+31*scale;
   if(shown)visible.push(a);
   paint(a,{breathing:a===speaker&&shown&&running&&!reduced});
   if((reduced||(!shown&&running))&&a.walk){a.walk=undefined;paint(a,{pose:0,lift:0});}
  }
  if(!running)return;
  if(speaker&&!visible.includes(speaker)){quiet();speechIn=0;}
  if(!visible.length){previous=0;return;}
  if(!reduced)for(const a of visible)if(!a.walk&&a!==speaker)a.wait-=dt;
  speechIn-=dt;
  if(speechIn<=0){
   if(speaker)quiet();else speak(visible);
  }
  let delay=speechIn;
  const busy=new Set(visible.filter(a=>a.walk).map(a=>a.page));
  for(const a of visible){
   if(reduced||speaker===a)continue;
   if(!a.walk){
    if(a.wait>0){delay=Math.min(delay,a.wait);continue;}
    if(busy.has(a.page))continue;
    a.walk=visitorWalk(a.frame.offset,random);
    busy.add(a.page);
   }else a.walk.elapsed+=dt;
   const w=a.walk;
   const progress=w.elapsed/w.stepMs;
   if(progress>=w.steps){
    a.walk=undefined;
    a.wait=950+random()*2350;
    paint(a,{offset:w.to,pose:0,lift:0});
    delay=Math.min(delay,1);
    continue;
   }
   const step=Math.floor(progress),phase=progress-step;
   paint(a,{offset:Math.round(w.from+(w.to-w.from)*progress/w.steps),
    pose:1+(step+w.first)%2,lift:phase>.2&&phase<.62?1:0});
   delay=Math.min(delay,w.stepMs/5,(step+1-progress)*w.stepMs);
  }
  timer=setTimeout(tick,Math.max(1,Math.ceil(delay)));
 }
 return {
  register(page:number,slot:number,center:number,paint:Actor['paint']){
   const actor:Actor={page,center,paint,frame:standing,wait:350+slot*1200+random()*500};
   actors.add(actor);
   paint(standing);
   tick();
   return ()=>{
    actors.delete(actor);
    if(speaker===actor){speaker=undefined;speechIn=0;}
    tick();
   };
  },
  scroll(offset:number){x=offset;if(!scrolling)tick();},
  scrolling(value:boolean){scrolling=value;tick();},
  motion(value:boolean){reduced=value;tick();},
  active(value:boolean){active=value;tick();},
 };
}
