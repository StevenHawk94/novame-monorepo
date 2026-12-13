import {memo, useId} from 'react';
import Svg, {ClipPath, Defs, G, Path, Rect} from 'react-native-svg';

const cloth='M47 42 L187 42 C191 49 199 56 211 60 C204 66 198 67 191 64 C185 63 184 68 178 69 C170 71 164 62 158 62 C150 62 149 76 137 74 C128 73 125 65 117 65 C108 65 106 75 96 74 C85 73 82 65 73 65 C63 65 61 74 51 73 C41 73 38 66 32 68 C23 71 17 66 14 62 C27 61 39 52 47 42 Z';
// One compound path per ink, including on small cards. No bitmap or per-frame pattern generation.
function repeatMark(dx:number,dy:number,mark:(x:number,y:number)=>string,stagger=false,x0=0,y0=0){
  let path='';
  for(let row=0,y=y0;y<90;y+=dy,row++)
    for(let x=x0-(stagger&&row%2?dx/2:0);x<245;x+=dx) path+=mark(x,y);
  return path;
}
const dot=(x:number,y:number,r:number)=>`M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
const stripes=(step:number,width:number,slant=0)=>Array.from({length:Math.ceil((270+Math.abs(slant))/step)},(_,i)=>
  `M${-20+i*step} 0h${width}l${slant} 90h-${width}Z`).join('');
const crossbars=(step:number,width:number)=>repeatMark(250,step,(_,y)=>`M0 ${y}h245v${width}H0Z`);
const flowers=(dx:number,dy:number,r:number)=>repeatMark(dx,dy,(x,y)=>
  Array.from({length:5},(_,i)=>dot(Math.round((x+Math.cos(i*1.2566)*r)*10)/10,Math.round((y+Math.sin(i*1.2566)*r)*10)/10,r)).join(''),true,8,8);
const diamonds=(x:number,y:number)=>`M${x} ${y-4.5}l5 4.5 -5 4.5 -5 -4.5Z`;
type Print={base:string;band:string;inks:[string,string,number?][]};
const prints:Print[]=[
  {base:'#b77b25',band:'#47654b',inks:[]},
  {base:'#66304e',band:'#d69692',inks:[['#ffd9b8',stripes(52,23,-95)]]},
  {base:'#a52d5f',band:'#623447',inks:[['#e9ac55',stripes(26,2)+crossbars(18,2)]]},
  {base:'#ffe5c7',band:'#9c5b32',inks:[['#c6446a',flowers(25,18,3)],['#fff0b5',repeatMark(25,18,(x,y)=>dot(x,y,1.6),true,8,8)]]},
  {base:'#ffebc6',band:'#a1683c',inks:[['#f2b44f',stripes(31,15,-3)]]},
  {base:'#f2b41e',band:'#955069',inks:[['#ffeac0',repeatMark(37,27,(x,y)=>dot(x,y,8),true)],['#935370',repeatMark(36,25,(x,y)=>dot(x,y,3),true,14,8)]]},
  {base:'#542b45',band:'#b58143',inks:[['#ef8993',flowers(37,26,4)],['#ffe2ac',repeatMark(37,26,(x,y)=>dot(x,y,2)+dot(x+15,y+8,1.5),true,8,8)]]},
  {base:'#ffebd9',band:'#ac414c',inks:[['#cb394d',stripes(22,10),.72],['#bc2845',crossbars(20,9),.68]]},
  {base:'#9dbc79',band:'#6c8756',inks:[['#f9f3cf',repeatMark(31,24,(x,y)=>`M${x} ${y}q9 -1 11 -13q-8 2 -11 13Zm4 -4q-7 0 -9 -6q7 -1 9 6Zm2 -4q-5 -4 -2 -10q5 4 2 10Z`,true,4,15)]]},
  {base:'#586eae',band:'#363864',inks:[['#ffedc7',repeatMark(40,29,(x,y)=>`M${x} ${y-8}q1 7 8 8q-7 1 -8 8q-1 -7 -8 -8q7 -1 8 -8Z`,true,15,13)],['#c5a5dc',repeatMark(36,24,(x,y)=>dot(x,y,2),true,30,5)]]},
  {base:'#ffe6cd',band:'#e79290',inks:[['#d95462',repeatMark(29,22,(x,y)=>`M${x} ${y}c-6 -6 -9 1 0 7c9 -6 6 -13 0 -7Z`,true,10,10)]]},
];
const goldTop=repeatMark(24,19,diamonds,false,38,18);
const goldCloth=repeatMark(24,19,diamonds,false,39,52);
export function JarLid({lid}:{lid:number}){
  const id='cap'+useId().replace(/[^a-z0-9]/gi,'');
  const print=prints[lid]??prints[0];
  const ink=(part:'top'|'cloth')=>print===prints[0]
    ? <Path d={part==='top'?goldTop:goldCloth} fill="#ffe8b4"/>
    : print.inks.map(([fill,d,opacity])=><Path key={fill} d={d} fill={fill} opacity={opacity??1}/>);
  return <G>
    <Defs><ClipPath id={id+'top'}><Rect x={27} y={7} width={174} height={33} rx={17}/></ClipPath>
      <ClipPath id={id+'cloth'}><Path d={cloth}/></ClipPath></Defs>
    <Path d={cloth} fill={print.base}/><G clipPath={'url(#'+id+'cloth)'}>{ink('cloth')}</G>
    <Rect x={46} y={40} width={143} height={4} fill={print.band}/>
    <Rect x={27} y={7} width={174} height={33} rx={17} fill={print.base}/>
    <G clipPath={'url(#'+id+'top)'}>{ink('top')}</G>
  </G>;
}
export const LidSwatch = memo(function LidSwatch({lid,width}:{lid:number;width:number}){
  return <Svg width={width} height={width*.48} viewBox="6 0 214 90"><JarLid lid={lid}/></Svg>;
});
