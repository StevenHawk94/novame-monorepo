import {PLUSHIE_FEEDBACK_DURATION_MS,PLUSHIE_FEEDBACK_FADE_MS,type PlushieHearts} from './plushie-heart-effects';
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
export const EMPTY_PARTICLE_POSE={x:0,y:0,size:1,angle:0,alpha:0,ring:false,color:'#F4486D',star:false};
export function plushieParticlePose(s:PlushieHearts,t:number,index:number,p:HeartViewport){
 'worklet';
  const particle=s.slots[index];
  if(!particle)return EMPTY_PARTICLE_POSE;
  const q=(t-particle.start)/particle.life,live=q>=0&&q<1,at=Math.max(0,Math.min(1,q));
  const ease=particle.kind===0?1-(1-at)**1.5:1-(1-at)**3,rain=particle.kind===2||particle.kind===5;
  const x=rain?(particle.x+(particle.kind===2?particle.dx*at+Math.sin(at*8)*.022:0))*p.width:p.box.left-p.left+particle.x*p.box.width+particle.dx*p.size*ease+(particle.kind===0?p.size*.018*Math.sin(at*2*Math.PI):0);
  const y=rain?(particle.y+(particle.kind===2?particle.dy*at:0))*p.height:p.box.top-p.top+particle.y*p.box.height+particle.dy*p.size*ease+(particle.kind===1?at*at*p.size*.1:0);
  const a=Math.min(1,(1-at)*3.8)*Math.min(1,at*13+.16),alpha=live?(particle.kind===3?.72*(1-at):a):0;
  const expand=particle.kind===3?.17+.83*ease:particle.kind===6?(at<.4?.34+.71*(1-(1-at/.4)**3):1.05+(at-.4)*.75):particle.kind>=4?1:(.46+.54*(1-(1-Math.min(1,at*6))**3));
  return {x,y,size:Math.max(.001,particle.size*p.size/360*expand),angle:particle.spin*at,alpha,ring:particle.kind===3,color:particle.star?'#FFE7A8':particle.color?'#FF92AF':'#F4486D',star:particle.star};
}

export function sameHeartBox(a:HeartViewport['box'],b:HeartViewport['box']){
 return a.left===b.left&&a.top===b.top&&a.width===b.width&&a.height===b.height;
}
