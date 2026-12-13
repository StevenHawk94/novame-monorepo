import { memo, useEffect, useId, useState } from 'react';
import { Animated as NativeAnimated, AppState, Platform, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import Animated, { SensorType, type SharedValue, useAnimatedSensor, useAnimatedProps, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { emotions, emotionFor, type Emotion } from '@/lib/emotion-palettes';
import { useRoomMoods } from '@/lib/emotion-jar';

import {jarShapes, starterJar, type JarLook} from '@/lib/jar-styles';
import {advanceLiquid, liquidSurface, stillLiquid} from '@/lib/jar-liquid-motion';
import {JarGlass, JarGlassGradients} from './jar-glass';
import {useJarReducedMotion} from '@/lib/use-jar-reduced-motion';
import {JarLid} from './jar-lid';

const FadingHeart = NativeAnimated.createAnimatedComponent(Path);
const heartPath = 'M117 216 C99 216 35 172 35 140 C35 99 87 91 117 126 C147 91 199 99 199 140 C199 172 135 216 117 216Z';
const Wave=Animated.createAnimatedComponent(Path);
const MovingGroup=Animated.createAnimatedComponent(G);

function mix(a:string,b:string,f:number){
  return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-f)+parseInt(b.slice(i,i+2),16)*f).toString(16).padStart(2,'0')).join('');
}
function liquidStops(m:Emotion){
  const [base,alt]=m.liquid;
  switch(m.effect){
    case 'rainbow': return 'bands' in m ? m.bands : [base,mix(base,'#ffe38b',.35),mix(alt,'#b4e9bd',.35),mix(alt,'#b2c5ff',.3),alt];
    case 'opal': return [mix(base,'#ffffff',.18),mix(alt,'#ffffff',.12),mix(base,'#ffffff',.09)];
    case 'galaxy': return [mix(base,'#201d39',.33),base,mix(alt,'#1b1b33',.2)];
    case 'aurora': return [base,mix(base,alt,.5),alt];
    default: return [mix(base,'#ffffff',m.effect==='neon'?.08:.13),base,alt];
  }
}
type JarProps = {mood?:Emotion;width:number;animate?:boolean;paused?:boolean;rotation?:SharedValue<number>;look?:JarLook;overview?:{fromHeart?:string; progress?:NativeAnimated.Value}};
export const EmotionJar = memo(function EmotionJar(props:JarProps){
  return props.animate === false ? <JarArt {...props}/> : <MovingJar {...props}/>;
});

function MovingJar(props:JarProps){
  const focused = useIsFocused(), reduced = useJarReducedMotion();
  const [active,setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => setActive(s === 'active'));
    setActive(AppState.currentState === 'active');
    return () => sub.remove();
  }, []);
  return props.mood && !props.paused && focused && active && !reduced
    ? <LiveJar {...props} mood={props.mood}/> : <JarArt {...props}/>;
}

function LiveJar(props: JarProps & {mood: Emotion}) {
  const motionProps = useJarMotion(props.mood, props.rotation);
  return <JarArt {...props} motionProps={motionProps}/>;
}

const sensorConfig = {interval: 32, adjustToInterfaceOrientation: true};
const includesGravity = Platform.OS === 'ios';
const staticSurface = liquidSurface(0, stillLiquid);

function useJarMotion(mood: Emotion, rotation?: SharedValue<number>) {
  // Reanimated reference-counts identical native sensors across both Moods jars.
  const {sensor: gravity} = useAnimatedSensor(SensorType.GRAVITY, sensorConfig);
  const {sensor: acceleration} = useAnimatedSensor(SensorType.ACCELEROMETER, sensorConfig);
  const liquid = useSharedValue(stillLiquid);
  const t = useSharedValue(0);
  useFrameCallback(frame => {
    const dt = Math.min(frame.timeSincePreviousFrame ?? 0, 64) / 1000;
    const g = gravity.value, a = acceleration.value;
    // Core Motion includes gravity in this signal. Android supplies linear acceleration.
    const lateral = includesGravity ? a.x - g.x : a.x;
    const vertical = includesGravity ? a.y - g.y : a.y;
    const depth = includesGravity ? a.z - g.z : a.z;
    const rippleForce = Math.abs(depth) > Math.abs(vertical) ? depth : vertical;
    liquid.value = advanceLiquid(liquid.value, dt, g.x, lateral, rippleForce, rotation?.value ?? 0);
    t.value += dt * .7;
  });
  const motion=mood.motion;
  const surface=useAnimatedProps(()=>({d:liquidSurface(t.value,liquid.value)}));
  const bands=useAnimatedProps(()=>({transform:[{translateY:Math.sin(t.value*.19)*9}]}));
  const sparkle=useAnimatedProps(()=>({opacity:.15+.65*Math.pow(.5+.5*Math.sin(t.value*motion*.85),2)}));
  return {surface,bands,sparkle};
}
function JarArt({mood,width,look=starterJar,overview,motionProps}:JarProps & {motionProps?:ReturnType<typeof useJarMotion>}){
  const shape=jarShapes.find(option=>option.id===look.shape)??jarShapes[0];
  const glass=shape.path;
  const translucentGlass = !mood || !!overview;
  const id='jar'+useId().replace(/[^a-z0-9]/gi,'');
  const url=(suffix:string)=>'url(#'+id+suffix+')';
  const Group=motionProps ? MovingGroup : G;
  const stops=mood?liquidStops(mood):[];
  const index=mood?emotions.indexOf(mood):0;
  // Android caches resolved clip paths on the native views consuming them.
  // Recreate the SVG when the silhouette changes, including a return to Classic Oval.
  return <Svg key={Platform.OS === 'android' ? shape.id : undefined} width={width} height={width*228/236} viewBox="0 7 236 228" accessible={false}>
    <Defs>
      <JarGlassGradients id={id}/>
      <ClipPath id={id+'glass'}><Path d={glass}/></ClipPath>
      <ClipPath id={id+'liquid'}>{motionProps ? <Wave animatedProps={motionProps.surface}/> : <Path d={staticSurface}/>}</ClipPath>
      <LinearGradient id={id+'paint'} gradientUnits="userSpaceOnUse" x1={9.44} y1={76} x2={214.76} y2={251}>{stops.map((c,i)=><Stop key={i} offset={i/(stops.length-1)} stopColor={c}/>)}</LinearGradient>
    </Defs>
    <Path d={glass} fill={translucentGlass?'#FFFFFF':'#e8ead2'} fillOpacity={translucentGlass ? 0.26 : 1}/>
    {mood&&<G clipPath={url('glass')}><G clipPath={url('liquid')}>
      <Rect y={40} width={236} height={211} fill={url('paint')}/>
      <Group {...(motionProps && {animatedProps:motionProps.bands})}>{Array.from({length:['neon','galaxy'].includes(mood.effect)?2:3},(_,j)=>
        <Path key={j} d={'M0 '+(100+j*48)+' q65 18 140 0 t96 3 v14 q-64 -8 -130 1 t-106 -4Z'} fill={mood.effect==='galaxy'?mood.liquid[1]:'#fff8f0'} opacity={mood.effect==='glitter'?.035:mood.effect==='neon'?.12:.075}/>)}</Group>
      <Path d={heartPath} fill={overview?.progress ? overview.fromHeart ?? 'transparent' : mood.heart}/>
      {overview?.progress && <FadingHeart d={heartPath} fill={mood.heart} opacity={overview.progress}/>}
      <Group opacity={motionProps?undefined:.5} {...(motionProps && {animatedProps:motionProps.sparkle})}>{Array.from({length:mood.effect==='glitter'?44:mood.effect==='galaxy'?28:26},(_,j)=>{
        const x=20+(j*53.7+index*11)%193,y=91+((j*31.3+index*5)%143);
        return j%4===0?<Path key={j} d={'M'+x+' '+(y-2.4)+'l.8 1.6 1 .8 -1 .8 -.8 1.6 -.8 -1.6 -1 -.8 1 -.8Z'} fill="#fff6d6"/>:<Circle key={j} cx={x} cy={y} r={.45+j%3*.18} fill="#fffdf5"/>;
      })}</Group>
    </G>
      {motionProps
        ? <Wave animatedProps={motionProps.surface} fill="none" stroke={url('sheen')} strokeWidth={2}/>
        : <Path d={staticSurface} fill="none" stroke={url('sheen')} strokeWidth={2}/>}
    </G>}
    <JarGlass id={id} shape={shape}/>
    <JarLid lid={look.lid}/>
  </Svg>;
}

export function RoomEmotionJar({owner,width,preview=false}:{owner:string;width:number;preview?:boolean}){
  const moods=useRoomMoods(!preview);
  const selection=owner===moods.owner?moods.mine:owner===moods.peer?moods.partner:null;
  const look=owner===moods.owner?moods.jar:owner===moods.peer?moods.partnerJar:undefined;
  return <View pointerEvents="none"><EmotionJar look={look} width={width} mood={emotionFor(selection?.name)} animate={!preview}/></View>;
}
