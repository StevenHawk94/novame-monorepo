import React from 'react';
import {View} from 'react-native';
import Svg,{Path} from 'react-native-svg';
import {visitors} from '@/lib/gallery-art';
import {Image} from './burrow-image';

// The three poses use the same 48 × 40 pixel grid. Keep the head and feet
// from the animated sprite, then draw the tail in front of the lower back.
type Tail={center:number;cut:number;left:number;right:number;coat:string;tip:string;shape:'thin'|'brush'|'plume';flip?:boolean};
const tails:Partial<Record<number,Tail>>={
 0:{center:24,cut:26,left:9,right:48,coat:'#b49a83',tip:'#947969',shape:'thin'}, // aardvark
 1:{center:24,cut:30,left:9,right:48,coat:'#a58976',tip:'#725948',shape:'thin'}, // armadillo
 4:{center:24,cut:21,left:9,right:48,coat:'#cb6b36',tip:'#f2d7a6',shape:'brush'}, // fox
 8:{center:24,cut:21,left:0,right:36,coat:'#c08b55',tip:'#674537',shape:'thin',flip:true},
 10:{center:24,cut:24,left:10,right:48,coat:'#d18c91',tip:'#edb1ad',shape:'thin'}, // mouse
 12:{center:20,cut:0,left:0,right:32,coat:'#d98046',tip:'#a35133',shape:'plume',flip:true},
 14:{center:24,cut:23,left:10,right:48,coat:'#737080',tip:'#e6d5c1',shape:'brush'}, // wolf
};
const shapes={
 thin:['M26 31H22V33H18V34H9V33H6V31H3V30H1V33H3V35H6V37H19V36H24V35H26Z','M2 31H3V32H5V34H3V33H2Z'],
 brush:['M27 31H23V32H18V31H14V30H8V29H4V28H1V31H2V33H4V35H7V37H11V38H18V37H23V36H25V34H27Z','M2 29H4V30H8V31H12V33H10V35H12V37H11V36H7V34H4V32H3V31H2Z'],
 plume:['M26 31H22V32H20V31H18V29H16V27H13V26H6V27H3V29H1V34H3V36H6V38H17V37H22V36H25V34H26Z','M2 32H4V34H7V35H16V34H19V36H17V37H6V35H3V34H2Z'],
};
export function GalleryVisitorSprite({index,pose,scale}:{index:number;pose:number;scale:number}){
 const source=visitors[index][pose],tail=tails[index];
 const u=62*scale/48;
 if(!tail)return <Image source={source} style={{width:62*scale,height:53*scale}}/>;
 const {center,cut,left,right,shape,flip}=tail;
 const strip=(x:number,y:number,end:number,bottom:number)=>
  <View style={{position:'absolute',overflow:'hidden',left:(24-center+x)*u,top:y*u,width:(end-x)*u,height:(bottom-y)*u}}>
   <Image source={source} style={{position:'absolute',left:-x*u,top:-y*u,width:48*u,height:40*u}}/>
  </View>;
 const [body,tip]=shapes[shape];
 return <View style={{width:48*u,height:53*scale,justifyContent:'flex-end'}}>
  {cut>0&&strip(0,0,48,cut)}
  {strip(left,cut,right,40)}
  {shape==='plume'&&<Svg width={48*u} height={40*u} viewBox="0 0 48 40" style={{position:'absolute',top:0}}>
   <Path fill="#39252d" d="M35 6H36V14H37V16H38V20H36V22H35V23H34V24H35V25H37V26H38V32H36V26H35V25H33V23H34V22H35V21H36V19H37V17H36V15H35Z"/>
   <Path fill="#c67440" d="M35 15H36V17H37V19H36V20H35Z"/>
   <Path fill="#6ba89e" d="M35 26H37V31H35Z"/>
  </Svg>}
  <Svg width={48*u} height={40*u} viewBox="0 0 48 40" style={{position:'absolute',top:0,transform:[{scaleX:flip?-1:1}]}}>
   <Path d={body} fill={tail.coat} stroke="#39252d" strokeWidth={1}/>
   <Path d={tip} fill={tail.tip}/>
  </Svg>
 </View>;
}
