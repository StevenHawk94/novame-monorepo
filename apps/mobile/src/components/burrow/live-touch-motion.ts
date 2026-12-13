import {Easing} from 'react-native-reanimated';
import type {LiveTouchBeat} from '@novame/domain';

export type TouchAction = LiveTouchBeat[1];
export type TouchEffect = {at:number;action:TouchAction};
export type TouchEffects = {count:number;slots:(TouchEffect|null)[]};
type HeartPose = [x:number,y:number,rotation:number,scaleX:number,scaleY:number];
type Keyframe = [offset:number,...HeartPose];
type Particle = [shape:'star'|'outline'|'burst'|'heart',x:number,y:number,dx:number,dy:number];

export const TOUCH_EFFECT_SLOTS = 5;
export const REST_HEART:HeartPose = [0,0,0,1,1];
const motion:Record<TouchAction,{duration:number;frames:Keyframe[]}>= {
 0:{duration:470,frames:[
  [.18,-.02,0,-3,1.16,1.16],[.32,.02,0,2.6,1.13,1.13],
  [.47,-.015,0,-1.7,1.10,1.10],[.63,.01,0,.8,1.045,1.045],
 ]},
 1:{duration:720,frames:[
  [.18,-.05,0,-7,1.06,1.06],[.40,.06,0,7,1.09,1.09],
  [.61,-.04,0,-5,1.05,1.05],[.79,.02,0,2,1.02,1.02],
 ]},
 2:{duration:360,frames:[
  [.15,0,0,0,.70,1.17],[.40,0,0,0,1.23,.89],
  [.65,0,0,0,.94,1.035],[.80,0,0,0,1.03,.985],
 ]},
 3:{duration:520,frames:[
  [.18,0,.09,-4,1.19,.68],[.43,0,-.05,3,.93,1.10],[.67,0,.02,0,1.04,.97],
 ]},
};
const reducedTap:Keyframe[]=[[.5,0,0,0,1.06,1.06]];
const reducedGesture:Keyframe[]=[[.5,0,0,0,1.05,1.05]];
const easeOut=Easing.bezierFn(0,0,.58,1);
const particles:Record<Exclude<TouchAction,0>,{color:string;points:Particle[]}>= {
 1:{color:'#ffd0e8',points:[
  ['star',19,50,-13,-12],['star',81,50,13,-12],['outline',24,63,-15,3],
  ['outline',76,63,15,3],['star',28,37,-11,-14],['star',72,37,11,-14],
 ]},
 2:{color:'#ff94c9',points:[
  ['heart',24,43,-18,-15],['heart',31,34,-11,-24],['heart',69,34,11,-24],
  ['heart',76,43,18,-15],['heart',25,58,-17,1],['heart',75,58,17,1],
 ]},
 3:{color:'#ffd16d',points:[
  ['burst',50,23,0,-24],['star',40,25,-15,-20],['outline',60,24,16,-19],
  ['star',30,28,-18,-12],['star',70,27,19,-12],
 ]},
};

export function heartPose(action:TouchAction,elapsed:number,from:HeartPose,reduced:boolean):HeartPose {
 'worklet';
 const {duration,frames}=motion[action];
 const length=reduced?(action===0?210:200):duration;
 if(elapsed<=0)return from;
 if(elapsed>=length)return REST_HEART;
 const progress=easeOut(elapsed/length);
 const keys=reduced?(action===0?reducedTap:reducedGesture):frames;
 let previous:Keyframe=[0,...from];
 let next:Keyframe=[1,...REST_HEART];
 for(const frame of keys){
  if(frame[0]>=progress){next=frame;break;}
  previous=frame;
 }
 const fraction=(progress-previous[0])/(next[0]-previous[0]);
 const [,x,y,rotation,scaleX,scaleY]=previous;
 return [x+(next[1]-x)*fraction,y+(next[2]-y)*fraction,rotation+(next[3]-rotation)*fraction,
  scaleX+(next[4]-scaleX)*fraction,scaleY+(next[5]-scaleY)*fraction];
}

export function touchParticle(effect:TouchEffect|null,index:number,time:number,reduced:boolean){
 'worklet';
 if(!effect||effect.action===0)return null;
 const {action,at}=effect;
 const {color,points}=particles[action];
 const point=points[index];
 if(!point)return null;
 const group=action===1?Math.floor(index/2):index;
 const delay=action===2?105:group*19;
 const progress=(time-at-delay)/(action===2?240:620);
 if(progress<0||progress>=1)return null;
 const p=easeOut(progress),peak=reduced?.25:.18;
 const [shape,x,y,dx,dy]=point;
 const turn=action===1?(index%2===0?-1:1)*(16+group*9):(index-2)*22;
 return {shape,color,opacity:p<peak?p/peak:(1-p)/(1-peak),
  x:(x-50)*.72+(reduced?0:dx*p),y:(y-50)*.72+(reduced?0:dy*p),
  rotation:reduced?0:turn*p*Math.PI/180,size:(group===0?7:4.5)*(reduced?1:.5+.15*p)};
}
