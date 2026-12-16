import React from 'react';
import {View} from 'react-native';
import Svg,{Path} from 'react-native-svg';
import {visitors} from '@/lib/gallery-art';
import {Image} from './burrow-image';

// Same order as gallery-art's back sprites. Each stride has its own raised
// and planted foot, including the one-pixel stepped outline on the 48 × 40 grid.
const shoes = [
 '#735052','#67516d','#766069','#ae6746','#8f513a',
 '#8b9d46','#7c4e4d','#ad7363','#bf8754','#62566c',
 '#89759b','#ad794b','#a65e43','#8a794c','#78768c',
];
const strides = [
 null,
 {
  outline:'M12 32H17V33H18V34H19V36H18V37H11V36H10V34H11V33H12Z M29 35H36V36H37V37H38V38H37V39H28V38H27V37H28V36H29Z',
  feet:'M12 33H17V34H18V36H11V34H12Z M29 36H36V37H37V38H28V37H29Z',
 },
 {
  outline:'M29 32H35V33H36V34H37V36H36V37H28V36H27V34H28V33H29Z M11 35H19V36H20V38H19V39H10V38H9V37H10V36H11Z',
  feet:'M29 33H35V34H36V36H28V34H29Z M11 36H19V38H10V37H11Z',
 },
];
export function GalleryVisitorSprite({index,pose,scale}:{index:number;pose:number;scale:number}){
 const width=62*scale,height=width*40/48;
 const stride=strides[pose];
 return <View style={{width,height}}>
  <Image source={visitors[index]} style={{width,height}}/>
  {stride&&<Svg width={width} height={height} viewBox="0 0 48 40" style={{position:'absolute',top:0}}>
   <Path d={stride.outline} fill="#39252d"/>
   <Path d={stride.feet} fill={shoes[index]}/>
  </Svg>}
 </View>;
}
