import {memo,useEffect,useMemo} from 'react';
import {AppModal} from '../layout/app-modal';
import {Pressable} from '@/components/ui/feedback-pressable';
import {HeartArtwork,HeartIcon} from './touch-note-heart';
import {StyleSheet,Text,View,ScrollView} from 'react-native';
import Animated,{useDerivedValue,useAnimatedStyle,useReducedMotion,useSharedValue,withTiming,Easing,interpolate,withSequence,withDelay} from 'react-native-reanimated';
import Svg,{Defs,RadialGradient,Rect,Stop,Circle,Path} from 'react-native-svg';
import {Feather} from '@expo/vector-icons';

export const moods=[
 {name:'Wild',colors:['#772840','#3c1a23','#180e10'],glow:'#ffb5d1',edge:'#ff648d',speed:1.05},
 {name:'Smitten',colors:['#774028','#3c241a','#18110e'],glow:'#ffd1b6',edge:'#ffa38e',speed:.89},
 {name:'Clingy',colors:['#77285a','#3c1a30','#180e14'],glow:'#ffd4e8',edge:'#ffc0cf',speed:1.17},
 {name:'Soft',colors:['#6e2877','#381a3c','#170e18'],glow:'#efd0ff',edge:'#ff93cb',speed:.88},
 {name:'Longing',colors:['#6c3b34','#46251f','#2e1715'],glow:'#ff8dbb',edge:'#ff60ae',speed:.93},
 {name:'Dreamy',colors:['#3d3479','#242450','#141327'],glow:'#b0a5ff',edge:'#9bdcff',speed:1.02},
];
export const MoodSky=memo(function MoodSky({mood,small=false}:{mood:number;small?:boolean}){
 const m=moods[mood];
 const stars=useMemo(()=>{
  let seed=31;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  return small?null:Array.from({length:130},(_,i)=>{
   const x=rand()*390,y=rand()*844,r=rand(),a=2+3*r;
   return i%12?<Circle key={i} cx={x} cy={y} r={.25+r*.85} opacity={.18+.49*r} fill="#f8d1f6"/>:
    <Path key={i} d={`M${x} ${y-a*1.45}q0 ${a*1.45} ${a} ${a*1.45}q${-a} 0 ${-a} ${a*1.45}q0 ${-a*1.45} ${-a} ${-a*1.45}q${a} 0 ${a} ${-a*1.45}`} fill="#f8d1f6" opacity={.18+.49*r}/>;
  });
 },[small]);
 return <View pointerEvents="none" style={StyleSheet.absoluteFill}><Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="none">
  <Defs><RadialGradient id="night" cx="50%" cy="40%" rx="79%" ry="79%">{m.colors.map((c,i)=><Stop key={i} offset={[0,.55,1][i]} stopColor={c}/>)}</RadialGradient>
   <RadialGradient id="floor" cx="53%" cy="98%" rx="33%" ry="33%"><Stop offset="0" stopColor={['#db3743','#dbac37','#db375d','#bb37db'][mood]??m.glow} stopOpacity={mood<4?.23:0}/><Stop offset="1" stopOpacity={0}/></RadialGradient></Defs>
  <Rect width="390" height="844" fill="url(#night)"/><Rect width="390" height="844" fill="url(#floor)"/>{stars}
 </Svg></View>;
});
export function HeartPicker({close,pick}:{close:()=>void;pick:(i:number)=>void}){
 return <AppModal visible transparent animationType="fade" onRequestClose={close}>
  <View style={{flex:1,backgroundColor:'#160b20aa',alignItems:'center',justifyContent:'center'}}>
   <Pressable style={StyleSheet.absoluteFill} onPress={close}/>
   <ScrollView bounces={false} style={{flexGrow:0,width:'90%',maxWidth:350,maxHeight:'90%',backgroundColor:'#fff6ec',borderRadius:24}} contentContainerStyle={{padding:19,paddingTop:27,alignItems:'center'}}>
    <Text adjustsFontSizeToFit numberOfLines={1} style={{maxWidth:'91%',fontSize:22,fontWeight:'800',letterSpacing:-.8,color:'#52372e'}}>Choose a heart to send</Text>
    <Text style={{fontSize:14,fontWeight:'700',color:'#805444',marginTop:8,marginBottom:18}}>What’s your love mode right now?</Text>
    <Pressable onPress={close} accessibilityLabel="Close" hitSlop={8} style={{position:'absolute',right:10,top:8}}><Feather name="x" size={20} color="#704438"/></Pressable>
    <View style={{width:'100%',flexDirection:'row',flexWrap:'wrap',gap:9,justifyContent:'space-between'}}>
     {moods.map((m,i)=><Pressable key={m.name} onPress={()=>pick(i)} accessibilityRole="button" style={{width:'48%',alignItems:'center',overflow:'hidden',paddingTop:8,paddingBottom:11,borderRadius:13}}>
      <MoodSky mood={i} small/><HeartIcon mood={i} size={66}/><Text style={{fontWeight:'800',color:'#fff2f1'}}>{m.name}</Text>
     </Pressable>)}
    </View>
   </ScrollView>
  </View>
 </AppModal>;
}
const lanes=[[-.47,.76,.17,1080,22],[.48,.8,.23,1140,20],[-.33,.9,.31,1075,19],[.37,.67,.15,1160,21],[-.41,.72,.24,1130,20],[.44,.86,.28,1100,22]];
export type Particle={i:number;bonk:boolean};
export function flightTime(p:Particle){return Math.round(lanes[p.i%6][3]*(p.bonk?.94:1))+(p.bonk?68:95);}
export function Flying({p,mood,w,gap}:{p:Particle;mood:number;w:number;gap:number}){
 const t=useSharedValue(0),[bend,entry,rise,,size]=lanes[p.i%6],width=size*1.36;
 useEffect(()=>{const delay=p.bonk?68:95;t.value=withDelay(delay,withTiming(1,{duration:flightTime(p)-delay,easing:Easing.linear}));},[p,t]);
 const style=useAnimatedStyle(()=>{
  const v=t.value,u=.34*v+.66*v*v*(3-2*v),r=1-u;
  const x=3*bend*w*r*u*(r+entry*u),y=gap*(r*r*r+3*r*r*u*(1-rise)+3*r*u*u*.23);
  return {opacity:interpolate(v,[0,.11,.9,1],[0,1,1,0]),transform:[{translateX:x},{translateY:y},{rotate:`${bend*.85*Math.sin(2*Math.PI*v)}rad`},{scale:(1-.62*Math.max(0,1-v/.17)**2)*(1-.71*Math.max(0,(v-.76)/.24)**2)}]};
 });
 return <Animated.View pointerEvents="none" style={[{position:'absolute',left:-width/2,top:-width/2,width,height:width},style]}><HeartIcon mood={mood} size={width}/></Animated.View>;
}
export function MainHeart({mood,size,label,pulse,fly}:{mood:number;size:number;label:string;pulse:number;fly:boolean}){
 const t=useSharedValue(0),jump=useSharedValue(1),reduce=useReducedMotion(),m=moods[mood];
 useEffect(()=>{if(pulse&&!fly&&!reduce)jump.value=withSequence(withTiming(1+.13*m.speed,{duration:66}),withTiming(.975,{duration:103}),withTiming(1,{duration:96}));},[pulse,fly,reduce,jump,m]);
 useEffect(()=>{if(fly)t.value=withTiming(1,{duration:reduce?150:1250,easing:Easing.linear});},[t,fly,reduce]);
 const zoom=useDerivedValue(()=>[{scale:fly&&!reduce?interpolate(t.value,[0,.15,.32,.48,.65,1],[1,1.18,1,1.24,1,.9]):jump.value}]);
 const style=useAnimatedStyle(()=>({opacity:reduce?1-t.value:1,transform:[{translateY:reduce?0:-size*4*Math.pow(Math.max(0,(t.value-.65)/.35),2)}]}));
 return <Animated.View style={[{width:size,height:size*.9,alignItems:'center',justifyContent:'center'},style]}>
  <HeartArtwork mood={mood} size={size} zoom={zoom} glow={m.glow}/>
  <View pointerEvents="none" style={[StyleSheet.absoluteFill,{alignItems:'center',justifyContent:'center'}]}>
   <Text testID="touch-note-count" allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit
    style={{width:'70%',textAlign:'center',textAlignVertical:'center',includeFontPadding:false,fontVariant:['tabular-nums'],
     fontSize:size*(label.length>=5?.16:.18),lineHeight:Math.round(size*.23),color:mood===2?'#853450':'#fff8ef',fontWeight:'900',textShadowColor:mood===2?'#ffffff88':mood===5?'#38218cbe':'#72173680',textShadowRadius:Math.max(2,size*.022),textShadowOffset:{width:0,height:0}}}>{label}</Text>
  </View>
 </Animated.View>;
}
