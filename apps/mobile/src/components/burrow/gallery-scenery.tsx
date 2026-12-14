import {GalleryThemeContext} from '@/lib/gallery-theme';
import React,{useContext,useState} from 'react';
import {Animated,AppState,AccessibilityInfo,Easing,Text,View} from 'react-native';
import Svg,{Path,Rect} from 'react-native-svg';
import {galleryWallPaths} from '@/lib/gallery-wall';
import {galleryFloorPaths} from '@/lib/gallery-floor';
import type {GalleryTheme} from '@/lib/gallery-theme';
import {useFocusEffect} from 'expo-router';
import {GalleryVisitorSprite} from './gallery-visitor-sprite';
import {createVisitorPhrases} from '@/lib/gallery-model';

// Keep the entrance rotation across visits without storing any account data.
const entrancePhrase=createVisitorPhrases();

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

// Keep scroll offsets out of the photo list's render state. Only a change
// of the visible speaker needs to update a visitor pair.
export function visitorViewport(){
 let x=0;
 const listeners=new Set<(offset:number)=>void>();
 return {
  scroll(offset:number){x=offset;for(const fn of listeners)fn(x);},
  subscribe(fn:(offset:number)=>void){listeners.add(fn);fn(x);return ()=>{listeners.delete(fn);};}
 };
}

export function GalleryVisitors({cast,walkEvery,left,width,scale,floorHeight,viewport,page,screenWidth}:{
 floorHeight:number;cast:number[];walkEvery:number;left:number;width:number;scale:number;
 viewport:ReturnType<typeof visitorViewport>;page:number;screenWidth:number;
}){
 const count=cast.length,seed=cast[0];
 const theme=useContext(GalleryThemeContext);
 const nextPhrase=React.useMemo(()=>page===0?entrancePhrase:createVisitorPhrases(),[page]);
 const [poses,pose]=useState([0,0]),[offset,move]=useState([0,0]),[speaker,speak]=useState(0),[phrase,say]=useState(nextPhrase);
 const [visibleSpeaker,prefer]=useState<number|null>(null);
 useFocusEffect(React.useCallback(()=>{
  if(count<2)return;
  let previous:number|null|undefined;
  return viewport.subscribe(x=>{
   const first=page*screenWidth+left+width/4-x;
   const last=first+width/2;
   // Keep the current speaker until its entire bubble has scrolled away.
   // The 90-wide wrapper and the 12-point stride move with the sprite.
   const outside=(45+12)*scale;
   const next=first < -outside?1:last > screenWidth+outside?0:null;
   if(next!==previous){previous=next;prefer(next);}
  });
 },[viewport,count,page,screenWidth,left,width,scale]));
 const breath=React.useMemo(()=>new Animated.Value(0),[]);
 // One pixel-art beat per visible page. Keep the feet planted and the bubble outside the transform.
 const heightScale=React.useMemo(()=>breath.interpolate({
  inputRange:[0,383,400,517,533],outputRange:[1,1,.94,.94,1],
 }),[breath]);
 useFocusEffect(React.useCallback(()=>{
  let alive=true, timer:ReturnType<typeof setTimeout>, mover=0, reduced=true;
  let reveal:ReturnType<typeof setTimeout>|undefined;
  let visible=false,active=AppState.currentState==='active',waiting=true;
  let loop:Animated.CompositeAnimation|undefined;
  function sync(){
   if(visible&&active&&!reduced){
    if(loop)return;
    loop=Animated.loop(Animated.timing(breath,{toValue:533,duration:533,easing:Easing.linear,useNativeDriver:true,isInteraction:false}));
    loop.start();
   }else if(loop){
    loop.stop();loop=undefined;breath.setValue(0);
   }
  }
  const unsubscribe=viewport.subscribe(x=>{
   const start=page*screenWidth+left-x;
   const shown=start<screenWidth&&start+width>0;
   if(shown!==visible){visible=shown;sync();}
  });
  const state=AppState.addEventListener('change',next=>{active=next==='active';sync();});
  const positions=[0,0];
  function pause(delay=walkEvery){
   if(!alive)return;
   pose([0,0]);
   timer=setTimeout(walk,delay);
  }
  function walk(){
   if(!alive)return;
   if(!visible||!active){timer=setTimeout(walk,walkEvery);return;}
   mover=(mover+1)%count;
   speak(-1);
   reveal=setTimeout(()=>{
    if(!alive)return;
    if(visible&&active)say(nextPhrase());
    speak(mover);
   },1000);
   if(reduced){pause();return;}
   const steps=2+Math.floor(Math.random()*3);
   const direction=positions[mover]>0?-1:positions[mover]<0?1:Math.random()<.5?-1:1;
   let step=0;
   function stride(){
    if(!alive)return;
    if(step===steps){pause(walkEvery-step*180);return;}
    positions[mover]+=direction*3;move([...positions]);pose([0,0].map((_,i)=>i===mover?1+step%2:0));step++;
    timer=setTimeout(stride,180);
   }
   stride();
  }
  const motion=AccessibilityInfo.addEventListener('reduceMotionChanged',value=>{waiting=false;reduced=value;sync();});
  void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(waiting){reduced=value;sync();}});
  speak(0);move([0,0]);pause(2000);
  return()=>{
   alive=false;waiting=false;visible=false;sync();clearTimeout(timer);clearTimeout(reveal);
   unsubscribe();state.remove();motion.remove();
  };
 },[count,seed,walkEvery,nextPhrase,breath,viewport,page,screenWidth,left,width]));
 const talking=speaker<0?-1:(visibleSpeaker??speaker)%count;
 return <>{Array.from({length:count},(_,i)=><View pointerEvents="none" key={i} style={{position:'absolute',left:left+width*(i+.5)/count+(offset[i]-31)*scale,bottom:floorHeight*.2,width:62*scale,alignItems:'center'}}>
  {talking===i&&<View style={{width:90*scale,alignItems:'center',marginBottom:2*scale}}>
   <Text numberOfLines={1} adjustsFontSizeToFit style={{textAlign:'center',backgroundColor:'#fff',borderWidth:2*scale,borderColor:theme.edge,color:theme.ink,fontSize:10*scale,lineHeight:14*scale,fontWeight:'bold',paddingHorizontal:6*scale,paddingVertical:2*scale}}>{phrase}</Text>
   <Svg width={14*scale} height={8*scale} viewBox="0 0 14 8" style={{marginTop:-2*scale}}>
    <Path d="M0 0H14V2H12V4H10V6H8V8H6V6H4V4H2V2H0Z" fill={theme.edge}/>
    <Path d="M2 0H12V2H10V4H8V6H6V4H4V2H2Z" fill="#fff"/>
   </Svg>
  </View>}
  <Animated.View style={{transformOrigin:'center bottom',transform:[{translateY:poses[i]===1?-scale:0},{scaleY:heightScale}]}}>
   <GalleryVisitorSprite index={cast[i]} pose={poses[i]} scale={scale}/>
  </Animated.View>
 </View>)}</>;
}
