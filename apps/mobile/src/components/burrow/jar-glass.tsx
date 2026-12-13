import { memo } from 'react';
import { G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { jarShapes } from '@/lib/jar-styles';

// Reference canvas at 100% applies 1 / 1.5 opacity to each paint operation.
const strength = 1 / 1.5;
type Shape = (typeof jarShapes)[number];
const reflections = {
  1: { side: 'M41 68 Q20 78 18 117 L17 141', glint: 'M35 74 Q30 77 27 82', far: 'M208 81 C224 111 222 181 203 210 Q198 220 193 225', base: 'M37 223 Q41 231 51 231 H185 Q193 231 198 223' },
  3: { side: 'M42 66 Q23 77 23 99 V142', glint: 'M34 73 L28 79', far: 'M207 78 Q214 87 213 103 V209 Q213 222 204 227', base: 'M22 215 Q23 231 42 231 H194 Q211 231 214 215' },
  7: { side: 'M38 76 L14 102 V141', glint: 'M33 80 L26 88', far: 'M205 83 L222 103 V182 L188 225', base: 'M40 219 L52 231 H184 L196 218' },
  10: { side: 'M40 74 C26 87 7 101 8 137', glint: 'M33 82 L25 90', far: 'M210 91 Q236 124 222 162 Q218 178 200 199 Q194 205 189 221', base: 'M43 215 Q48 231 63 231 H173 Q188 231 193 215' },
} as const;

export const JarGlassGradients = memo(function JarGlassGradients({id}:{id:string}) {
  return <>
    <LinearGradient id={id+'sides'} x1="0%" y1="0%" x2="100%" y2="0%">
      <Stop offset={0} stopColor="#ecf7ff" stopOpacity={.28}/><Stop offset={.035} stopColor="#dbefff" stopOpacity={.12}/>
      <Stop offset={.16} stopColor="#dbefff" stopOpacity={0}/><Stop offset={.8} stopColor="#180d2a" stopOpacity={0}/>
      <Stop offset={.955} stopColor="#180d2a" stopOpacity={.13}/><Stop offset={1} stopColor="#180d2a" stopOpacity={.32}/>
    </LinearGradient>
    <LinearGradient id={id+'foot'} x1="0%" y1="0%" x2="0%" y2="100%">
      <Stop offset={0} stopColor="#180d2a" stopOpacity={0}/><Stop offset={.68} stopColor="#180d2a" stopOpacity={.04}/>
      <Stop offset={1} stopColor="#180d2a" stopOpacity={.24}/>
    </LinearGradient>
    <LinearGradient id={id+'rim'} x1="0%" y1="0%" x2="100%" y2="100%">
      <Stop offset={0} stopColor="#fcf4ff" stopOpacity={.38}/><Stop offset={.3} stopColor="#f2fcff" stopOpacity={.25}/>
      <Stop offset={.71} stopColor="#f1faff" stopOpacity={.1}/><Stop offset={1} stopColor="#f5fcff" stopOpacity={.22}/>
    </LinearGradient>
    <LinearGradient id={id+'shoulder'} gradientUnits="userSpaceOnUse" x1={0} y1={60} x2={0} y2={136}>
      <Stop offset={0} stopColor="#faf4ff" stopOpacity={.25}/><Stop offset={.22} stopColor="#fdf9ff" stopOpacity={.57}/>
      <Stop offset={.65} stopColor="#eff9ff" stopOpacity={.32}/><Stop offset={1} stopColor="#eff9ff" stopOpacity={0}/>
    </LinearGradient>
    <LinearGradient id={id+'sheen'} gradientUnits="userSpaceOnUse" x1={22} y1={0} x2={151} y2={0}>
      <Stop offset={0} stopColor="#f0fffa" stopOpacity={0}/><Stop offset={.38} stopColor="#f0fffa" stopOpacity={.34*strength}/>
      <Stop offset={1} stopColor="#f0fffa" stopOpacity={0}/>
    </LinearGradient>
  </>;
});

export const JarGlass = memo(function JarGlass({id,shape}:{id:string;shape:Shape}) {
  const {side,glint,far,base} = reflections[shape.id];
  return <G clipPath={'url(#'+id+'glass)'}>
    <Path d={shape.path} fill={'url(#'+id+'sides)'} opacity={strength}/>
    <Rect x={0} y={214} width={236} height={20} fill={'url(#'+id+'foot)'} opacity={strength}/>
    <G fill="none" strokeLinecap="round" strokeLinejoin="round">
      <Path d={shape.path} stroke={'url(#'+id+'rim)'} strokeWidth={2.6} opacity={strength}/>
      <Path d={side} stroke={'url(#'+id+'shoulder)'} strokeWidth={4} opacity={strength}/>
      <Path d={glint} stroke="#fff9f8" strokeWidth={1.7} opacity={.48*strength}/>
      <Path d={far} stroke="#150926" strokeWidth={3.4} opacity={.14*strength}/>
      <Path d={base} stroke="#0f0d29" strokeWidth={2.8} opacity={.2*strength}/>
      <Path d={base} transform="translate(0 -2)" stroke="#f5fbff" strokeWidth={1.7} opacity={.27*strength}/>
    </G>
  </G>;
});
