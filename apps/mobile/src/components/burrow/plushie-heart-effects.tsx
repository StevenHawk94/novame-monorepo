import {memo} from 'react';
import {StyleSheet, View} from 'react-native';
import Svg,{Path} from 'react-native-svg';
import Animated,{useAnimatedProps,useAnimatedStyle,useDerivedValue,type SharedValue} from 'react-native-reanimated';
import {RUB_LABELS,rubHeartBubble,type PlushieHearts} from '@/lib/plushie-heart-effects';

const AnimatedPath=Animated.createAnimatedComponent(Path);
const palettes=['#F4486D','#FF92AF'] as const;
const opacity=[.25,.57,1];
const EMPTY=Array<string>(13).fill('');

function pathAt(x:number,y:number,size:number,angle:number,shape:number){
 'worklet';
 const cos=Math.cos(angle)*size,sin=Math.sin(angle)*size;
 const at=(a:number,b:number)=>`${Math.round((x+a*cos-b*sin)*10)/10} ${Math.round((y+a*sin+b*cos)*10)/10}`;
 if(shape===1)return `M${at(0,-.55)}Q${at(.10,-.1)} ${at(.47,0)}Q${at(.10,.10)} ${at(0,.55)}Q${at(-.10,.10)} ${at(-.47,0)}Q${at(-.10,-.10)} ${at(0,-.55)}Z`;
 if(shape===2)return `M${at(-.38,-.16)}Q${at(-.37,-.32)} ${at(-.21,-.33)}`;
 return `M${at(0,.47)}C${at(-.16,.34)} ${at(-.53,.08)} ${at(-.53,-.18)}C${at(-.53,-.46)} ${at(-.19,-.55)} ${at(0,-.28)}C${at(.19,-.55)} ${at(.53,-.46)} ${at(.53,-.18)}C${at(.53,.08)} ${at(.16,.34)} ${at(0,.47)}Z`;
}
function HeartPath({paths,index,fill,alpha,stroke}:{paths:SharedValue<string[]>;index:number;fill:string;alpha:number;stroke?:string}){
 const animatedProps=useAnimatedProps(()=>({d:paths.value[index]||'M0 0'}));
 return <AnimatedPath animatedProps={animatedProps} fill={fill} opacity={alpha} stroke={stroke} strokeWidth={2}/>;
}
function Feedback({index,motion,clock,reduced}:{index:number;motion:SharedValue<PlushieHearts>;clock:SharedValue<number>;reduced:boolean}){
 const animated=useAnimatedStyle(()=>{
  const state=motion.value,age=clock.value-state.labelAt;
  const progress=Math.max(0,Math.min(1,age/830));
  const scale=progress<.24?.72+progress/.24*.40:1.12-(progress-.24)/.76*.15;
  return {opacity:state.label===index&&age>=0&&age<830?(reduced?1:Math.min(1,age/70,(830-age)/190)):0,transform:[{rotate:'-8deg'},{scale:reduced?1:scale}]};
 });
 return <Animated.Text style={[styles.label,animated]}>{RUB_LABELS[index]}</Animated.Text>;
}
export const PlushieHeartEffects=memo(function PlushieHeartEffects({motion,clock,size,box,reduced,full,viewport}:{
 motion:SharedValue<PlushieHearts>;clock:SharedValue<number>;size:number;box:{left:number;top:number;width:number;height:number};
 reduced:boolean;full:boolean;viewport?:{width:number;height:number;toyTop:number};
}){
 const width=viewport?.width??size,height=viewport?.height??size*1.45,top=viewport?-viewport.toyTop:-size*.30;
 const left=(size-width)/2;
 const paths=useDerivedValue(()=>{
  const s=motion.value,t=clock.value;
  if(!s.strokes&&t>=s.until)return EMPTY;
  const out=Array<string>(13).fill(''),scale=size/360;
  for(const p of s.particles){
   const q=(t-p.start)/p.life;if(q<0||q>=1)continue;
   const ease=p.kind===0?1-(1-q)**1.5:1-(1-q)**3,rain=p.kind===2||p.kind===5;
   const x=rain?(p.x+(p.kind===2?p.dx*q+Math.sin(q*8)*.022:0))*width:box.left-left+p.x*box.width+p.dx*size*ease+(p.kind===0?size*.018*Math.sin(q*2*Math.PI):0);
   const y=rain?(p.y+(p.kind===2?p.dy*q:0))*height:box.top-top+p.y*box.height+p.dy*size*ease+(p.kind===1?q*q*size*.1:0);
   if(p.kind===3){
    const radius=p.size*scale*(.17+.83*ease);
    out[q<.30?6:8]+=`M${x-radius} ${y}a${radius} ${radius} 0 1 0 ${radius*2} 0a${radius} ${radius} 0 1 0 ${-radius*2} 0Z`;
   }else{
    const a=Math.min(1,(1-q)*3.8)*Math.min(1,q*13+.16),bucket=a>.75?2:a>.4?1:0;
    const expand=p.kind===6?(q<.4?.34+.71*(1-(1-q/.4)**3):1.05+(q-.4)*.75):p.kind>=4?1:(.46+.54*(1-(1-Math.min(1,q*6))**3))*(1-.34*q);
    out[p.star?9+bucket:p.color*3+bucket]+=pathAt(x,y,p.size*scale*expand,p.spin*q,p.star?1:0);
   }
  }
  if(s.strokes){
   const b=rubHeartBubble(s,reduced?s.rubAt:t);
   const x=box.left-left+b.x*box.width,y=box.top-top+b.y*box.height,r=b.size*scale;
   out[7]=pathAt(x,y,r,b.angle,0);
   out[12]=pathAt(x,y,r,b.angle,2);
   if(s.strokes>=20)out[11]+=pathAt(x+r*.53,y-r*.30,21*scale,0,1);
  }
  return out;
 });
 return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
  style={{position:'absolute',width,height,left,top,zIndex:3}}>
  <Svg width={width} height={height}>
   <HeartPath paths={paths} index={8} fill="none" alpha={.24} stroke="#FFF0DF"/>
   <HeartPath paths={paths} index={6} fill="none" alpha={.72} stroke="#FFF0DF"/>
   {palettes.flatMap((color,i)=>opacity.map((alpha,j)=><HeartPath key={i*3+j} paths={paths} index={i*3+j} fill={color} alpha={alpha} stroke="#FFF7E8"/>))}
   {opacity.map((alpha,i)=><HeartPath key={9+i} paths={paths} index={9+i} fill="#FFE7A8" alpha={alpha}/>)}
   <HeartPath paths={paths} index={7} fill="#F776A9" alpha={.83} stroke="#FFF4E3"/>
   <HeartPath paths={paths} index={12} fill="none" alpha={.87} stroke="#FFF8F2"/>
  </Svg>
  {full&&RUB_LABELS.map((label,index)=><Feedback key={label} index={index} motion={motion} clock={clock} reduced={reduced}/>)}
 </View>;
});
const styles=StyleSheet.create({label:{position:'absolute',top:'35%',left:8,right:8,textAlign:'center',
 fontSize:22,fontWeight:'900',color:'#FFF9F2',textShadowColor:'#294336',textShadowRadius:4,textShadowOffset:{width:0,height:2}}});
