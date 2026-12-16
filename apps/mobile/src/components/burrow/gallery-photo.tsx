import React,{useContext,useEffect,useRef,useState} from 'react';
import {Platform,View,Text,ScrollView,StyleSheet} from 'react-native';
import {Gesture,GestureDetector} from 'react-native-gesture-handler';
import Animated,{useAnimatedStyle,useSharedValue} from 'react-native-reanimated';
import {Pressable} from '@/components/ui/feedback-pressable';
import {GalleryThemeContext} from '@/lib/gallery-theme';
import {galleryAspect,galleryCrop,type GalleryStyle,type Crop,type Exhibit} from '@/lib/gallery-model';
import {crest} from '@/lib/gallery-art';
import {Image} from './burrow-image';

const center={zoom:1,x:0,y:0};
type FrameProps={uri:string;special:boolean;windowSize:{width:number;height:number};scale:number;edge:number;
  photo:Exhibit & GalleryStyle;thumbnail?:boolean;onError?:()=>void;children?:React.ReactNode};
export function FramedPhoto({uri,special,windowSize,scale,edge,onError,photo,children,thumbnail}:FrameProps){
 const theme=useContext(GalleryThemeContext);
 const {width,height,left,top}=galleryCrop(windowSize.width,windowSize.height,photo.width/photo.height,photo.crop??center);
 return <View style={{alignSelf:'center',padding:edge,borderWidth:edge,backgroundColor:theme.metal,borderColor:theme.edge}}>
  <View style={{padding:2*edge,backgroundColor:special?theme.special:theme.frame,borderWidth:edge,borderColor:theme.metal}}>
   <View style={{borderWidth:edge,borderColor:theme.edge}}>
    <View style={{...windowSize,overflow:'hidden'}}>
     {children??<Image source={{uri}} thumbnailSize={thumbnail?768:undefined} onError={onError} contentFit="cover" style={{position:'absolute',width,height,left,top}}/>}
    </View>
   </View>
  </View>
  {[0,1,2,3].map(corner=><View pointerEvents="none" key={corner} style={{position:'absolute',width:(special?9:4)*scale,height:(special?9:4)*scale,
    ...(corner<2?{top:-2*scale}:{bottom:-2*scale}),...(corner%2?{right:-2*scale}:{left:-2*scale}),
    backgroundColor:theme.metal,borderWidth:scale,borderColor:theme.frame}}/>)}
  {special&&<Image source={crest} contentFit="contain" style={{position:'absolute',top:-9*scale,alignSelf:'center',width:22*scale,height:18*scale}}/>}
 </View>;
}

const ratios=[['Original',undefined],['9:16',9/16],['3:4',3/4],['4:5',4/5],['1:1',1],['4:3',4/3],['16:9',16/9]] as const;
export function GalleryPhoto({photo,uri,caption,size,shared,onSave,onDate,onClose}:{
 shared:boolean;
 photo:Exhibit & GalleryStyle;uri:string;caption:string;size:{width:number;height:number};
 onSave:(style:GalleryStyle)=>void;onDate:()=>void;onClose:()=>void;
}){
 const theme=useContext(GalleryThemeContext);
 const [mode,setMode]=useState<'view'|'adjust'|'frame'|'delete'>('view');
 const [draftRatio,setRatio]=useState(photo.ratio);
 const editing=mode==='adjust'||mode==='frame';
 const ratio=editing?draftRatio:photo.ratio;
 const aspect=galleryAspect({...photo,ratio}),source=photo.width/photo.height;
 const width=Math.min(size.width-100,340,Math.max(110,size.height*(.49))*aspect);
 const height=width/aspect;
 const crop=useSharedValue<Crop>(photo.crop??center),start=useSharedValue(center);
 const limit=(v:Crop)=>{'worklet';return galleryCrop(width,height,source,v).crop;};
 const drag=Gesture.Pan().maxPointers(1).onStart(()=>{start.value=crop.value;}).onUpdate(e=>{
  crop.value=limit({zoom:crop.value.zoom,x:start.value.x+e.translationX/width,y:start.value.y+e.translationY/height});
 });
 const pinch=Gesture.Pinch().onStart(()=>{start.value=crop.value;}).onUpdate(e=>{
  crop.value=limit({...crop.value,zoom:start.value.zoom*e.scale});
 });
 const animated=useAnimatedStyle(()=>{
  const {width:w,height:h,left,top}=galleryCrop(width,height,source,crop.value);
  return {width:w,height:h,left,top};
 });
 const surface=useRef<View>(null);
 useEffect(()=>{
  if(!editing||Platform.OS!=='web')return;
  const target=surface.current as unknown as HTMLElement;
  const wheel=(event:WheelEvent)=>{
   event.preventDefault();
   crop.value=limit({...crop.value,zoom:crop.value.zoom*Math.exp(-event.deltaY*.001)});
  };
  target.addEventListener('wheel',wheel,{passive:false});
  return ()=>target.removeEventListener('wheel',wheel);
 },[editing,width,height,source,crop]);
 function action(label:string,fn:()=>void,active=false){
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={fn} style={[styles.action,{borderColor:theme.metal,backgroundColor:active?theme.metal:theme.control}]}>
   <Text style={{color:active?theme.ink:'#fff2d7',textAlign:'center',fontWeight:'700'}}>{label}</Text>
  </Pressable>;
 }
 function begin(next:'adjust'|'frame'){
  setRatio(photo.ratio);crop.value=photo.crop??center;setMode(next);
 }
 function cancel(){setMode('view');}
 return <View style={{alignItems:'center',gap:10,paddingTop:9}}>
  <FramedPhoto photo={photo} uri={uri} scale={1} edge={2} special={!!caption} windowSize={{width,height}}>
   {editing?<GestureDetector gesture={Gesture.Simultaneous(drag,pinch)}>
    <View ref={surface} collapsable={false} style={{width,height}}>
     <Animated.View style={[{position:'absolute'},animated]}><Image source={{uri}} contentFit="cover" style={StyleSheet.absoluteFill}/></Animated.View>
    </View>
   </GestureDetector>:null}
  </FramedPhoto>
  {mode==='view'?<>
   {!!caption&&<Text style={styles.heading}>{caption}</Text>}
   <Text style={{color:'#fff2d7'}}>{photo.taken}</Text>
   <View style={styles.row}>{action('Adjust Photo',()=>begin('adjust'))}{action('Change Frame',()=>begin('frame'))}</View>
   <View style={styles.row}>{action('Edit Date',onDate)}{action('Delete',()=>setMode('delete'))}</View>
   <Pressable accessibilityRole="button" onPress={onClose} style={{padding:10}}><Text style={styles.heading}>Close</Text></Pressable>
  </>:mode==='delete'?<>
   <Text style={styles.heading}>Delete this photo?</Text>
   <Text style={{color:'#fff2d7',textAlign:'center'}}>{shared?'This photo will be removed from the Museum for both of you. The original will stay.':'This photo will be removed from your Museum.'}</Text>
   <View style={styles.row}>{action('Cancel',cancel)}{action('Delete',()=>onSave({hidden:true}),true)}</View>
  </>:<>
   {mode==='frame'&&<ScrollView horizontal style={{maxWidth:'100%'}} contentContainerStyle={{gap:5}}>
    {ratios.map(([label,value])=>{
     const r=value??galleryAspect({width:photo.width,height:photo.height}),selected=value===ratio;
     return <Pressable key={label} accessibilityLabel={label} accessibilityRole="button" accessibilityState={{selected}} onPress={()=>setRatio(value)}
      style={{alignItems:'center',justifyContent:'space-between',height:64,minWidth:48,padding:5,borderWidth:2,borderColor:selected?theme.metal:theme.edge}}>
       <View style={{height:30,justifyContent:'center'}}><View style={{width:Math.min(30,30*r),aspectRatio:r,borderWidth:2,borderColor:theme.metal}}/></View>
       <Text style={{fontSize:12,color:'#fff2d7'}}>{label}</Text>
     </Pressable>;
    })}
   </ScrollView>}
   <Text style={{color:'#fff2d7'}}>Drag to move · Pinch to zoom</Text>
   <View style={styles.row}>{action('Cancel',cancel)}{action('Reset',()=>{crop.value=center;})}
    {action('Save',()=>onSave(mode==='frame'?{ratio,crop:limit(crop.value)}:{crop:limit(crop.value)}),true)}</View>
  </>}
 </View>;
}
const styles=StyleSheet.create({
 action:{minHeight:44,flex:1,borderWidth:2,padding:5,justifyContent:'center'},
 row:{flexDirection:'row',gap:8,width:'100%'},
 heading:{color:'#ffe4aa',fontWeight:'800',fontSize:17,textAlign:'center'}
});
