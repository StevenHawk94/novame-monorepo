import {GalleryThemeContext} from '@/lib/gallery-theme';
import React,{useContext,useState} from 'react';
import {Animated,AppState,AccessibilityInfo,Easing,Text,View} from 'react-native';
import Svg,{Path,Rect} from 'react-native-svg';
import {galleryWallPaths} from '@/lib/gallery-wall';
import {galleryFloorPaths} from '@/lib/gallery-floor';
import type {GalleryTheme} from '@/lib/gallery-theme';
import {useFocusEffect} from 'expo-router';
import {GalleryVisitorSprite} from './gallery-visitor-sprite';
import {standing,visitorViewport} from '@/lib/gallery-visitors';

export function GalleryScenery({page=0,width,wallHeight,floorHeight,scale}:{page?:number;width:number;wallHeight:number;floorHeight:number;scale:number}){
 const theme=useContext(GalleryThemeContext);
 const id=theme.name.toLowerCase() as GalleryTheme;
 const unit=scale*370/390,wallX=page*width/unit,wallW=width/unit,wallH=wallHeight/unit;
 const wall=React.useMemo(()=>galleryWallPaths(id,wallX,wallW,wallH),[id,wallX,wallW,wallH]);
 const pixelScale=715*scale*2/845,origin=page*width/pixelScale,windowWidth=width/pixelScale;
 const rows=floorHeight/pixelScale;
 const paths=React.useMemo(()=>galleryFloorPaths(id,origin,windowWidth,rows),[id,origin,windowWidth,rows]);
 return <View pointerEvents="none" style={{position:'absolute',inset:0,backgroundColor:theme.wall}}>
  {wall.length>0&&<Svg width={width} height={wallHeight} viewBox={`${wallX} 0 ${wallW} ${wallH}`} preserveAspectRatio="none" style={{position:'absolute',top:0}}>
   {wall.map(p=><Path key={p.color} d={p.d} fill={p.color}/>)}
  </Svg>}
  <Svg width={width} height={715*scale*25/845} viewBox={`0 0 ${width} 25`} preserveAspectRatio="none" style={{position:'absolute',bottom:floorHeight-2*scale}}>
   {[theme.shade,theme.frame,theme.metal,theme.frame,theme.edge].map((color,i)=><Rect key={i} y={i*5} width={width} height={5} fill={color}/>)}
  </Svg>
  <Svg width={width} height={floorHeight} viewBox={`${origin} 0 ${windowWidth} ${rows}`} preserveAspectRatio="none" style={{position:'absolute',bottom:0}}>
   {paths.map((p,i)=><Path key={i} d={p.d} fill={p.color} opacity={p.opacity}/>)}
  </Svg>
 </View>;
}

export function useVisitorViewport(width:number,scale:number,paused:boolean){
 const viewport=React.useMemo(()=>visitorViewport(width,scale),[width,scale]);
 useFocusEffect(React.useCallback(()=>{
  if(paused)return;
  let waiting=true;
  const state=AppState.addEventListener('change',next=>viewport.active(next==='active'));
  const motion=AccessibilityInfo.addEventListener('reduceMotionChanged',value=>{
   waiting=false;viewport.motion(value);
  });
  void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(waiting)viewport.motion(value);});
  viewport.active(AppState.currentState==='active');
  return ()=>{
   waiting=false;state.remove();motion.remove();
   viewport.active(false);viewport.scrolling(false);
  };
 },[viewport,paused]));
 return viewport;
}

type AudienceProps={
 bottomInset?:number;floorHeight:number;cast:number[];left:number;width:number;scale:number;
 viewport:ReturnType<typeof visitorViewport>;page:number;screenWidth:number;
};
export function GalleryVisitors(props:AudienceProps){
 return <>{props.cast.map((index,slot)=><Visitor key={index} {...props} slot={slot}/>)}</>;
}

function Visitor({cast,left,width,scale,bottomInset=0,floorHeight,viewport,page,screenWidth,slot}:AudienceProps&{slot:number}){
 const theme=useContext(GalleryThemeContext);
 const [frame,paint]=useState(standing);
 const center=left+width*(slot+.5)/cast.length;
 React.useEffect(()=>viewport.register(page,slot,page*screenWidth+center,paint),
  [viewport,page,slot,screenWidth,center]);
 const breath=React.useMemo(()=>new Animated.Value(0),[]);
 const heightScale=React.useMemo(()=>breath.interpolate({
  inputRange:[0,383,400,517,533],outputRange:[1,1,.94,.94,1],
 }),[breath]);
 React.useEffect(()=>{
  if(!frame.breathing)return;
  const loop=Animated.loop(Animated.timing(breath,{toValue:533,duration:533,easing:Easing.linear,useNativeDriver:true,isInteraction:false}));
  loop.start();
  return ()=>{loop.stop();breath.setValue(0);};
 },[frame.breathing,breath]);
 return <View pointerEvents="none" style={{position:'absolute',left:center+(frame.offset-31)*scale,bottom:bottomInset+floorHeight*.2,width:62*scale,alignItems:'center'}}>
  {!!frame.phrase&&<View style={{width:90*scale,alignItems:'center',marginBottom:2*scale}}>
   <Text numberOfLines={1} adjustsFontSizeToFit style={{textAlign:'center',backgroundColor:'#fff',borderWidth:2*scale,borderColor:theme.edge,color:frame.phrase==='♥'?'#bb3253':theme.ink,fontSize:(frame.phrase==='♥'?14:10)*scale,lineHeight:14*scale,fontWeight:'bold',paddingHorizontal:6*scale,paddingVertical:2*scale}}>{frame.phrase}</Text>
   <Svg width={14*scale} height={8*scale} viewBox="0 0 14 8" style={{marginTop:-2*scale}}>
    <Path d="M0 0H14V2H12V4H10V6H8V8H6V6H4V4H2V2H0Z" fill={theme.edge}/>
    <Path d="M2 0H12V2H10V4H8V6H6V4H4V2H2Z" fill="#fff"/>
   </Svg>
  </View>}
  <Animated.View style={{transformOrigin:'center bottom',transform:[{translateY:-frame.lift*scale},{scaleY:heightScale}]}}>
   <GalleryVisitorSprite index={cast[slot]} pose={frame.pose} scale={scale}/>
  </Animated.View>
 </View>;
}
