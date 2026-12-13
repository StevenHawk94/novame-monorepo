import {PLUSHIE_FEEDBACK_DURATION_MS,PLUSHIE_FEEDBACK_FADE_MS,PLUSHIE_PINK,PLUSHIE_RAINBOW,type PlushieHearts} from './plushie-heart-effects';
/** Keep the original pop/settle curve, then hold the readable phrase before
 * fading. Both sender and receiver use the same existing UI playback clock. */
export function plushieFeedbackPose(age:number,reduced=false){
 'worklet';
 if(age<0||age>=PLUSHIE_FEEDBACK_DURATION_MS)return {opacity:0,transform:[{rotate:'-8deg'},{scale:1}]};
 const progress=Math.max(0,Math.min(1,age/830));
 const scale=progress<.24?.72+progress/.24*.40:1.12-(progress-.24)/.76*.15;
 return {opacity:reduced?1:Math.min(1,age/70,(PLUSHIE_FEEDBACK_DURATION_MS-age)/PLUSHIE_FEEDBACK_FADE_MS),
  transform:[{rotate:'-8deg'},{scale:reduced?1:scale}]};
}
export type HeartViewport={size:number;box:{left:number;top:number;width:number;height:number};width:number;height:number;left:number;top:number};
export const EMPTY_PARTICLE_POSE={x:0,y:0,size:1,angle:0,alpha:0,color:PLUSHIE_PINK[0],accent:PLUSHIE_PINK[1],star:false,outline:false,gem:false,trailX:0,trailY:0,trailAlpha:0};
function fireworkOffset(dx:number,dy:number,t:number){
 'worklet';
 const ease=1-(1-t)**3;
 return [dx*ease,dy*ease+Math.hypot(dx,dy)*t*t*.30];
}
export function plushieParticlePose(s:PlushieHearts,t:number,index:number,p:HeartViewport){
 'worklet';
 const particle=s.slots[index];
 if(!particle)return EMPTY_PARTICLE_POSE;
 const {kind,dx,dy}=particle,at=(t-particle.start)/particle.life;
 if(at<0)return EMPTY_PARTICLE_POSE;
 const q=Math.min(1,at),ease=1-(1-q)**3,scale=p.size/360;
 const rain=kind===2||kind===5,firework=kind===0||kind===1,fountain=kind===6||kind===8;
 const colors=fountain||kind===4?PLUSHIE_PINK:PLUSHIE_RAINBOW;
 let x=p.box.left-p.left+particle.x*p.box.width;
 let y=p.box.top-p.top+particle.y*p.box.height;
 let trailX=x,trailY=y;
 if(rain){
  x=particle.x*p.width+(kind===2?(dx*q+(7+particle.color%13)*Math.sin(2*Math.PI*q))*scale:0);
  y=(particle.y+(kind===2?dy*q:0))*p.height;
 }else if(firework){
  const offset=fireworkOffset(dx,dy,q),trail=fireworkOffset(dx,dy,Math.max(0,q-.09));
  trailX+=trail[0]*scale;trailY+=trail[1]*scale;
  x+=offset[0]*scale;y+=offset[1]*scale;
 }else if(fountain){
  x+=dx*.7*ease*scale;y+=dy*(-3.4*q+3.5*q*q)*scale;
 }else if(kind===7){
  x+=dx*ease*scale;y+=(dy*ease-q*72*.16)*scale;
 }
 const alpha=rain||kind===4?Math.min(1,q*13,(1-q)*3.8):Math.min(1,q*20,(1-q)/.36);
 const size=particle.size*scale*(rain||kind===4?1:.62+Math.sin(Math.min(1,q*4)*Math.PI*.5)*.43);
 return {x,y,size:Math.max(.001,size),angle:rain?particle.spin*(q-.5):particle.spin*(.45+q),alpha,
  color:colors[particle.color%colors.length],accent:colors[(particle.color+1)%colors.length],
  star:particle.star,outline:kind===0||rain,gem:kind===1,trailX,trailY,trailAlpha:firework&&q>.5?alpha*.62:0};
}

export function sameHeartBox(a:HeartViewport['box'],b:HeartViewport['box']){
 return a.left===b.left&&a.top===b.top&&a.width===b.width&&a.height===b.height;
}
