import type {SharedValue} from 'react-native-reanimated';
import {memo} from 'react';
import {Image,PixelRatio,View} from 'react-native';
import {BlurStyle,Canvas,Circle,RadialGradient,ClipOp,Group,PaintStyle,Picture,Skia,StrokeCap,StrokeJoin,TileMode,vec,
 type SkCanvas,type SkPicture} from '@shopify/react-native-skia';

// Original 344° palette and Path2D coordinates from Burrow-Plushie (2).
const palettes=[
 ['#ffb3c6','#ff6190','#ef366e','#c51859'],
 ['#ffcae5','#f777b3','#fb8893','#fdac7d'],
 ['#ffe4e9','#ffc5d1','#ffa5b9','#ea7e9c'],
 ['#ffa7cf','#ff71ad','#fb5a9a','#e73f83'],
];
const path=(d:string)=>Skia.Path.MakeFromSVGString(d)!;
const heartShape=path(
  'M23.29 -50.14 C30.60 -50.81 37.97 -48.77 43.72 -44.41 ' +
  'C49.38 -40.12 53.46 -33.58 55.48 -26.72 C59.53 -12.88 55.16 2.28 47.40 14.43 ' +
  'C39.65 26.58 28.51 35.72 16.31 43.74 C13.18 45.80 9.99 47.78 6.61 49.05 ' +
  'C4.92 49.69 3.19 50.15 1.44 50.01 C-0.20 49.87 -1.85 49.21 -3.46 48.50 ' +
  'C-10.13 45.59 -16.18 42.00 -22.05 37.98 C-33.89 29.87 -44.98 20.01 -51.38 6.99 ' +
  'C-57.77 -6.04 -59.47 -22.24 -52.00 -34.46 C-48.24 -40.62 -42.15 -45.77 -35.20 -47.94 ' +
  'C-28.35 -50.08 -20.68 -49.34 -14.16 -46.39 C-10.80 -44.87 -7.75 -42.75 -4.70 -40.74 ' +
  'C-3.17 -39.74 -1.65 -38.77 -0.13 -38.84 C1.29 -38.90 2.70 -39.89 4.07 -41.06 ' +
  'C5.53 -42.32 6.95 -43.78 8.45 -44.91 C9.85 -45.98 11.33 -46.75 12.88 -47.42 ' +
  'C16.10 -48.81 19.69 -49.80 23.29 -50.14 Z'
);
const flatHeart=path(
  'M0 -34 C-12 -49 -25 -50 -33 -49 C-53 -47 -60 -29 -57 -14 ' +
  'C-54 5 -35 26 -4 51 Q0 54 4 51 C35 26 54 5 57 -14 ' +
  'C60 -29 53 -47 33 -49 C25 -50 12 -49 0 -34 Z'
);
const crystalHeart=path(
  'M0 -31 -21 -47 -43 -43 -56 -24 -54 -4 -41 15 0 52 41 15 54 -4 56 -24 43 -43 21 -47Z'
);
const facets=[
    ['#fff5f899','M-56 -24 -43 -43 -21 -47 -17 -22Z'],
    ['#d2d9ffdb','M-56 -24 -17 -22 -28 3 -54 -4Z'],
    ['#f2eeffb3','M-21 -47 -17 -22 0 -10 0 -31Z'],
    ['#a092f6','M0 -31 0 -10 17 -22 21 -47Z'],
    ['#d0dfff','M21 -47 17 -22 56 -24 43 -43Z'],
    ['#6a55df','M17 -22 28 3 54 -4 56 -24Z'],
    ['#a996ff','M-17 -22 0 -10 28 3 0 25 -28 3Z'],
    ['#c4bbff','M0 -10 17 -22 28 3Z'],
    ['#9b91f1','M-54 -4 -28 3 -41 15Z'],
    ['#5743b9','M28 3 54 -4 41 15 0 52Z'],
    ['#d5caff','M-28 3 0 25 0 52 -41 15Z'],
    ['#7b62f0','M0 25 28 3 0 52Z']
  ].map(([color,d])=>({color,shape:path(d)}));

function paint(color:string,width=0){
 const p=Skia.Paint();
 p.setAntiAlias(true);p.setColor(Skia.Color(color));
 if(width){
  p.setStyle(PaintStyle.Stroke);p.setStrokeWidth(width);
  p.setStrokeJoin(StrokeJoin.Round);p.setStrokeCap(StrokeCap.Round);
 }
 return p;
}
function linear(colors:string[],stops:number[],x0:number,y0:number,x1:number,y1:number,width=0){
 const p=paint('#ffffff',width);
 p.setShader(Skia.Shader.MakeLinearGradient(vec(x0,y0),vec(x1,y1),colors.map(c=>Skia.Color(c)),stops,TileMode.Clamp));
 return p;
}
function oval(c:SkCanvas,x:number,y:number,rx:number,ry:number,angle:number,color:string){
 c.save();c.rotate(angle*180/Math.PI,x,y);
 c.drawOval(Skia.XYWHRect(x-rx,y-ry,rx*2,ry*2),paint(color));c.restore();
}
function drawCrystal(c:SkCanvas){
 c.drawPath(crystalHeart,linear(['#e8f3ff','#9ca5ff','#7466ee','#523bbc'],[0,.31,.68,1],-36,-47,35,55));
 c.save();c.clipPath(crystalHeart,ClipOp.Intersect,true);
 for(const {color,shape} of facets)c.drawPath(shape,paint(color));
 c.restore();
 c.drawPath(crystalHeart,paint('#d9d8ff',1.5));
 c.drawPath(path('M-45 -29L-38 -38L-26 -41'),paint('#f4f7ff',2.4));
}
function drawRoundHeart(c:SkCanvas,mood:number){
 const colors=palettes[mood];
 const shadow=paint('#23061a86');
 shadow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal,4.4,true));
 c.save();c.translate(0,3);c.drawPath(heartShape,shadow);c.drawPath(heartShape,paint('#550b35ab'));c.restore();
 if(mood===3){
  c.drawPath(heartShape,paint('#ce4b82',13));
  c.drawPath(heartShape,paint('#fff2e7',10));
 }
 c.drawPath(heartShape,mood===3?paint(colors[1]):linear(colors,[0,.37,.73,1],-32,-46,21,53));
 c.save();c.clipPath(heartShape,ClipOp.Intersect,true);
 if(mood===0||mood===1){
  const sheen=paint('#ffffff');
  const highlights=[mood===0?'#fff9efa3':'#fff3e964','#ffdce83d','#ffdce800'];
  sheen.setShader(Skia.Shader.MakeTwoPointConicalGradient(vec(-23,-24),1,vec(-19,-21),73,
   highlights.map(color=>Skia.Color(color)),[0,.4,1],TileMode.Clamp));
  c.drawPaint(sheen);
  c.drawPath(heartShape,linear(['#fff5eaaa','#fff2d51a',mood===0?'#ffb6a9a6':'#ffe0a899'],[0,.5,1],-40,-41,35,45,2.5));
 }
 switch(mood){
  case 0:
   c.save();c.translate(-34,-25);c.rotate(-.6*180/Math.PI,0,0);
   oval(c,0,0,9.8,4.35,0,'#fff9eedb');oval(c,-8,7.7,2.6,2,0,'#fff9edb9');c.restore();
   c.drawPath(path('M16 33Q37 21 43 8'),paint('#ffc9bd89',1.65));break;
  case 1:
   c.drawPath(path('M-44 -17Q-38 -30 -27 -31'),paint('#fff9edbd',2.6));
   oval(c,29,-25,3.4,2.2,.37,'#fff8eabd');break;
  case 2:
   c.drawPath(heartShape,paint('#fff8ed7f',2.2));oval(c,-32,-23,9,4.5,-.49,'#fff5eea9');
   break;
  case 3:
   c.drawPath(path('M-60 21C-20 41 30 38 60 4L60 58L-60 58Z'),paint(colors[2]));
   c.drawPath(path('M-41 -15Q-37 -31 -23 -31'),paint('#fff1ed',4.8));
   c.drawCircle(-16,-29,2.3,paint('#fff1ed'));break;
 }
 c.restore();
}

// Normalize the visible contour, including the sticker and crystal strokes.
// Reserve transparent room for the drop shadow independently of the hit box.
const artboard=150,visible=114;
const pictures=new Map<number,SkPicture>();
function heartPicture(mood:number){
 const cached=pictures.get(mood);
 if(cached)return cached;
 const shape=mood===4?flatHeart:mood===5?crystalHeart:heartShape;
 const bounds=shape.computeTightBounds(),stroke=mood===3?13:mood===5?1.5:0;
 const scale=visible/(bounds.width+stroke);
 const recorder=Skia.PictureRecorder();
 const c=recorder.beginRecording(Skia.XYWHRect(0,0,artboard,artboard));
 c.translate(artboard/2,artboard/2);c.scale(scale,scale);
 c.translate(-bounds.x-bounds.width/2,-bounds.y-bounds.height/2);
 if(mood===5)drawCrystal(c);
 else if(mood===4)c.drawPath(flatHeart,paint('#ff60ae'));
 else drawRoundHeart(c,mood);
 const picture=recorder.finishRecordingAsPicture();
 pictures.set(mood,picture);
 return picture;
}

type Props={mood:number;size:number};
// Playback reuses the vector commands at the current pose, never an icon bitmap.
// The origin of the parent Skia group is the center of the visible contour.
export function PlaybackHeart({mood,size}:Props){
 return <Group transform={[{scale:size/visible},{translateX:-artboard/2},{translateY:-artboard/2}]}>
  <Picture picture={heartPicture(mood)}/>
 </Group>;
}

// Keep the recording surface at native density throughout the 1.24x pulse.
export const HeartArtwork=memo(function HeartArtwork({mood,size,icon=false,zoom,glow}:Props&{
 icon?:boolean;zoom?:SharedValue<{scale:number}[]>;glow?:string;
}){
 const edge=PixelRatio.roundToNearestPixel(size*artboard/visible*(icon?1:1.25));
 return <View collapsable={false} pointerEvents="none" style={{position:'absolute',width:edge,height:edge,
  left:(size-edge)/2,top:(size*.9-edge)/2}}>
  <Canvas colorSpace="srgb" style={{width:edge,height:edge}}>
   <Group transform={[{translateX:edge/2},{translateY:edge/2}]}>
    <Group transform={zoom}>
     {glow&&<Circle cx={0} cy={0} r={size*.65}>
      <RadialGradient c={vec(0,0)} r={size*.65} colors={[glow+'66',glow+'47',glow+'00']} positions={[0,.51,1]}/>
     </Circle>}
     <PlaybackHeart mood={mood} size={size}/>
    </Group>
   </Group>
  </Canvas>
 </View>;
});

// One small native-density sprite per mood for all list rows and flying
// particles. No per-particle canvas, disk cache or shared photo resources.
const sprites=new Map<number,{uri:string}>();
function sprite(mood:number){
 const cached=sprites.get(mood);
 if(cached)return cached;
 const side=PixelRatio.getPixelSizeForLayoutSize(68);
 const surface=Skia.Surface.Make(side,side);
 if(!surface)return;
 try{
  const c=surface.getCanvas();
  c.clear(Skia.Color('transparent'));c.scale(side/artboard,side/artboard);
  c.drawPicture(heartPicture(mood));
  const snapshot=surface.makeImageSnapshot();
  try{
   const source={uri:'data:image/png;base64,'+snapshot.encodeToBase64()};
   sprites.set(mood,source);
   return source;
  }finally{snapshot.dispose();}
 }finally{surface.dispose();}
}
export const HeartIcon=memo(function HeartIcon({mood,size}:Props){
 const source=sprite(mood);
 return source?<Image accessible={false} source={source} fadeDuration={0} style={{width:size,height:size}}/>:
  <View style={{width:size,height:size,alignItems:'center',justifyContent:'center'}}>
   <View style={{width:size*visible/artboard,height:size*.9*visible/artboard}}>
    <HeartArtwork mood={mood} size={size*visible/artboard} icon/>
   </View>
  </View>;
});
