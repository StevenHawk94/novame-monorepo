import type {TouchEvent} from '@novame/domain';
import type {BurrowArtAsset} from './burrow-art-assets';
import {plushieArtStyle} from './plushie-room-layout';

type Point={x:number;y:number};
export type Flight={i:number;origins:Point[];bonk:boolean;duration:number;side:number;variation:number};
const clamp=(v:number)=>{'worklet';return Math.max(0,Math.min(1,v));};
const smooth=(v:number)=>{'worklet';const t=clamp(v);return t*t*(3-2*t);};

// The rub beat carries milliseconds instead of coordinates. Its preceding
// move carries the position, even when the input buffer splits the two.
export function flightContact(contacts:Map<number,Point>,[,kind,id,x,y]:TouchEvent){
 if(kind===2||kind===3)contacts.delete(id);
 if(kind===0||kind===1||kind===8)contacts.set(id,{x:clamp(x/1000),y:clamp(y/1000)});
 return contacts.get(id);
}

// Coordinates relative to the receiving heart. Both toy renderers normalize
// the pointer to the visible art bounds, excluding texture padding.
export function flightBox(toy:BurrowArtAsset,size:number,toyTop:number,targetY:number){
 const art=plushieArtStyle(toy,size),scale=art.width/toy.width;
 const [l,t,r,b]=toy.bounds;
 return {x:art.left-size/2+l*scale,y:toyTop-targetY+art.top+t*scale,width:(r-l)*scale,height:(b-t)*scale};
}
export function makeFlight(i:number,action:number,point:Point|undefined,box:ReturnType<typeof flightBox>){
 const at=(x:number,y:number)=>({x:box.x+box.width*x,y:box.y+box.height*y});
 const bonk=action===3;
 const origins=action===2?[at(0,.54),at(1,.54)]:[bonk?at(.5,0):at(point?.x??.5,point?.y??.5)];
 const dx=origins[0].x;
 return {i,origins,bonk,variation:Math.sin(i*7.1+.6),
  side:action===2?-1:Math.abs(dx)<12?(i%2?1:-1):Math.sign(dx),
  duration:Math.round(820*(1+.036*Math.sin(i*4.3))*(bonk?.84:1))};
}

export function flightPosition(f:Flight,j:number,t:number,width:number){
 'worklet';
 const from=f.origins[j],side=j?-f.side:f.side,v=1-t;
 const u=.52*(1-v**3)+.48*t**3,unit=Math.min(width/444,1.25);
 const spread=f.bonk?.58:clamp(from.y/(260*unit));
 const arc=(91+12*f.variation)*unit*spread*Math.sin(Math.PI*u);
 const base=from.x*(1-u);
 // Soften the outward bow near the edge without shifting the touch origin.
 const room=Math.max(0,width/2-22-base*side);
 const bend=room>0?room*Math.tanh(arc/room):0;
 return {x:base+side*bend,y:from.y*(1-u)+unit*(9*Math.sin(2*Math.PI*t)*spread-
  (f.bonk?33*Math.sin(Math.PI*t)*v*v:0))};
}
export function flightPose(f:Flight,j:number,t:number,width:number){
 'worklet';
 const {x,y}=flightPosition(f,j,t,width);
 const pop=.38+.62*smooth(t/.12)+.22*Math.sin(Math.PI*clamp(t/.23));
 return {x,y,opacity:smooth(t/.034)*(1-smooth((t-.88)/.12)),
  scale:(.99+.13*f.variation+.16*Math.sin(2*Math.PI*t))*pop*(1-.62*t**5),
  angle:(j?-f.side:f.side)*(.29*Math.cos(Math.PI*t*1.3)+.14*Math.sin(10*t))};
}
