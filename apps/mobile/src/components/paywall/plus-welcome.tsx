import {useEffect,useMemo,useRef,useState} from 'react';
import {AppState,BackHandler,StyleSheet,Text,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFonts} from 'expo-font';
import LottieView from 'lottie-react-native';
import Animated,{useAnimatedStyle,useDerivedValue,useFrameCallback,useReducedMotion,useSharedValue,type SharedValue} from 'react-native-reanimated';
import {Canvas,PaintStyle,Picture,Skia,type SkCanvas,type SkPaint} from '@shopify/react-native-skia';
import {Pressable} from '@/components/ui/feedback-pressable';
import {useAppViewport} from '@/lib/app-viewport';

// Original Confetti (2).lottie composition, embedded to avoid an async ZIP fetch on purchase.
const horn=require('../../../assets/animations/plus-welcome-horn.json');
const fonts={
  WelcomeRegular:require('../../../assets/fonts/WelcomeNunito-Regular.ttf'),
  WelcomeBold:require('../../../assets/fonts/WelcomeNunito-ExtraBold.ttf'),
};
const colors=['#ffbe25','#ffcd53','#f58e76','#f7a58b','#e3b35e'].map(c=>Skia.Color(c));
const shapes=[
  'M-.5 -.4 L.5 -.2 .3 .5 -.6 .1 Z',
  'M-.5 -.5 Q.28 -.62 .5 -.38 L.5 .5 Q-.28 .62 -.5 .38 Z',
].map(d=>Skia.Path.MakeFromSVGString(d)!);

// Seed, trajectories and masks from Burrow-Plus-Welcome. Keep the particles
// on a single UI-thread canvas, with no React state per animation frame.
function burst(){
  let seed=1703;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  return Array.from({length:108},(_,i)=>{
    const top=i<30,side=i%2?1:-1,rr=random();
    return {birth:random()*(top?.50:.52),x:top?random()*360:side<0?-12:372,y:top?-20-random()*180:340+random()*170,
      vx:top?(random()-.5)*60:-side*(80+random()*180),vy:top?35+random()*70:-(330+random()*260),g:top?70+random()*35:380+random()*90,
      drag:top?.16:.40,phase:random()*Math.PI*2,spin:(random()-.5)*8,w:4+random()*5,h:9+random()*8,
      type:i%5===0?0:i%7===0?1:2,color:Math.floor(rr*colors.length),life:4.4+random()*.9};
  });
}
const particles=burst();
function ease(a:number,b:number,t:number){
  'worklet';
  const v=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return v*v*(3-2*v);
}
function paper(c:SkCanvas,paint:SkPaint,t:number,x:number,y:number,alpha:number,
  p:Pick<typeof particles[number],'phase'|'spin'|'w'|'h'|'type'|'color'>,rain=false){
  'worklet';
  if(y>670||x< -80||x>440||alpha<=0)return;
  const text=ease(290,320,y)*(1-ease(470,500,y))*ease(25,55,x)*(1-ease(305,335,x));
  const button=ease(535,552,y)*(1-ease(600,617,y))*ease(15,35,x)*(1-ease(325,345,x));
  c.save();
  c.translate(x,y);
  c.rotate((p.phase+p.spin*t)*180/Math.PI,0,0);
  c.scale(.22+.78*Math.abs(Math.cos(t*3+p.phase)),1);
  paint.setColor(colors[p.color]);
  paint.setAlphaf(alpha*(rain?1-.52*text:(1-.72*text)*(1-.58*button)));
  if(p.type===0){
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(p.w*.65);
    const curl=Skia.Path.Make();
    curl.moveTo(-p.w/2,-p.h/2);curl.cubicTo(-p.w*.8,0,p.w*.8,0,p.w/2,p.h/2);
    c.drawPath(curl,paint);
  }else{
    paint.setStyle(PaintStyle.Fill);
    c.scale(p.w,p.h);c.drawPath(shapes[p.type-1],paint);
  }
  c.restore();
}
function WelcomePaper({time,width,height}:{time:SharedValue<number>;width:number;height:number}){
  const resources=useMemo(()=>{
    const paint=Skia.Paint();paint.setAntiAlias(true);
    return {recorder:Skia.PictureRecorder(),paint,bounds:Skia.XYWHRect(0,0,width,height)};
  },[width,height]);
  const picture=useDerivedValue(()=>{
    const {recorder,paint,bounds}=resources,t=time.value;
    const c=recorder.beginRecording(bounds);
    c.scale(width/360,height/640);
    if(t<6)for(const p of particles){
      const a=t-p.birth;
      if(a<0||a>p.life)continue;
      const travel=-Math.expm1(-p.drag*a)/p.drag;
      const x=p.x+p.vx*travel+Math.sin(a*3+p.phase)*8*a,y=p.y+p.vy*travel+p.g*a*a*.5;
      paper(c,paint,a,x,y,ease(0,.09,a)*(1-ease(p.life-.7,p.life,a))*.91,p);
    }
    const life=14.5,first=Math.max(0,Math.ceil((t+3-life)/.68)),last=Math.floor((t+3)/.68);
    for(let i=first;i<=last;i++){
      const a=t+3-i*.68,phase=i*2.39996;
      const x=18+(i*.61803398875+.13)%1*324+Math.sin(a*1.15+phase)*12;
      paper(c,paint,a,x,-35+710*a/life,ease(.5,3,t)*ease(0,.4,a)*(1-ease(life-.5,life,a))*.67,
        {phase,spin:i%2?.47:-.47,w:4.1+i%3*.7,h:10+i%4,type:i%4===0?0:2,color:i%colors.length},true);
    }
    return recorder.finishRecordingAsPicture();
  });
  return <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}><Picture picture={picture}/></Canvas>;
}
function useRise(time:SharedValue<number>,delay:number,reduced:boolean){
  return useAnimatedStyle(()=>{
    const opacity=reduced?1:ease(delay,delay+(delay===.6?.4:.45),time.value);
    return {opacity,transform:[{translateY:(1-opacity)*(delay===.6?8:11)}]};
  });
}
export function PlusWelcome({onDone,sharedBy}:{onDone:()=>void;sharedBy?:string}){
  const {width,height}=useAppViewport(),insets=useSafeAreaInsets();
  const unit=Math.min(width/360,height/640);
  const size=216*unit;
  const [loaded]=useFonts(fonts);
  const reduced=useReducedMotion(),time=useSharedValue(0);
  const animation=useRef<LottieView>(null),finished=useRef(false);
  const [active,setActive]=useState(AppState.currentState==='active');
  const clock=useFrameCallback(frame=>{
    time.value+=Math.min(frame.timeSincePreviousFrame??0,64)/1000;
  },false);
  const title=useRise(time,.36,reduced),description=useRise(time,.51,reduced),button=useRise(time,.6,reduced);
  function done(){
    if(!finished.current){finished.current=true;onDone();}
    return true;
  }
  useEffect(()=>{
    const app=AppState.addEventListener('change',value=>setActive(value==='active'));
    setActive(AppState.currentState==='active');
    const back=BackHandler.addEventListener('hardwareBackPress',done);
    return ()=>{app.remove();back.remove();};
  },[onDone]);
  useEffect(()=>{
    clock.setActive(active&&!reduced);
    if(active&&!reduced)animation.current?.play();else animation.current?.pause();
    return ()=>clock.setActive(false);
  },[clock,active,reduced]);
  const bold=loaded?'WelcomeBold':'Inter_800ExtraBold';
  return <View style={styles.page} accessibilityViewIsModal>
    <Pressable accessibilityRole="button" accessibilityLabel="Replay the celebration"
      style={{position:'absolute',top:height*.12+(height*.3375-size)/2,width:size,height:size}}
      onPress={()=>{if(!reduced){time.value=0;animation.current?.play(0);}}}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LottieView ref={animation} source={horn} style={StyleSheet.absoluteFill} autoPlay={false} loop={!reduced}
        progress={reduced ? 0.5 : undefined} resizeMode="contain"/>
      </View>
    </Pressable>
    <Animated.View style={[styles.line,{top:'49.4%'},title]}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.1} style={[styles.copy,{fontFamily:bold,fontSize:29*unit,lineHeight:33.06*unit,letterSpacing:-.55*unit}]}>Welcome to{'\n'}Burrow Plus!</Text>
    </Animated.View>
    <Animated.View style={[styles.line,{top:'62.6%'},description]}>
      <Text maxFontSizeMultiplier={1.1} style={[styles.copy,{fontFamily:loaded?'WelcomeRegular':'Inter_400Regular',fontSize:16.5*unit,lineHeight:24.255*unit,letterSpacing:-.15*unit}]}>Grow closer, love deeper, and{'\n'}make each other smile every day.</Text>
    </Animated.View>
    <Animated.View style={[{position:'absolute',bottom:Math.max(insets.bottom+8,height*.061),width:'86.6%'},button]}>
      <Pressable accessibilityRole="button" onPress={done} style={({pressed})=>({height:Math.max(44,50*unit),borderRadius:27*unit,
        backgroundColor:'#ffc43d',justifyContent:'center',transform:[{scale:pressed?.975:1}]})}>
        <Text maxFontSizeMultiplier={1.2} style={[styles.copy,{fontSize:19*unit,fontFamily:bold}]}>Done</Text>
      </Pressable>
      {sharedBy&&<Text numberOfLines={2} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}
        style={[styles.copy,{marginTop:10,fontSize:14*unit,fontFamily:loaded?'WelcomeRegular':'Inter_400Regular'}]}>
        You get PLUS access from {sharedBy}.
      </Text>}
    </Animated.View>
    {!reduced&&<WelcomePaper width={width} height={height} time={time}/>}
  </View>;
}
const styles=StyleSheet.create({
  page:{flex:1,backgroundColor:'#fff9ef',alignItems:'center',overflow:'hidden'},
  line:{position:'absolute',width:'100%'},
  copy:{color:'#502916',textAlign:'center',includeFontPadding:false},
});
