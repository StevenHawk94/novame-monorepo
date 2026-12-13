import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AccessibilityInfo,AppState,FlatList,Image as NativeImage,ScrollView,StyleSheet,Text,View} from 'react-native';
import {Pressable} from '@/components/ui/feedback-pressable';
import {useIsFocused} from '@react-navigation/native';
import {useReducedMotion} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {SURPRISE_FRAME_OPTIONS,SURPRISE_DEFAULT_FACE} from '@/lib/surprise-frame-assets';
import type {SurpriseFrame} from '@/lib/surprise-api';
import {headSurpriseAnimation,SURPRISE_LOVE_FIRST_ID,SURPRISE_SEASONAL_FIRST_ID} from '@novame/domain';
import {Image} from './burrow-image';
import {ShopItemPrice} from './shop-item-price';
import {SurprisePlaybackOverlay} from './surprise-playback-overlay';
import {normalizeMetroAssetUri} from '@/lib/metro-asset-uri';
import {ScreenOverlay} from '@/components/ui/screen-overlay';
import {acknowledgeSurpriseGuide,hasSeenSurpriseGuide} from '@/lib/surprise-guide';
import {useAppViewport} from '@/lib/app-viewport';
import {withDeadline} from '@/lib/async-lifecycle';
import {stageSpeculativeJobs} from '@/lib/speculative-preload';
import {sessionEpoch,subscribeSessionIdentity} from '@/lib/session-lifecycle';
import {getSurpriseCatalogFirstFrame,prepareSurpriseCatalogFirstFrame,type SurpriseCatalogFirstFrame} from '@/lib/surprise-catalog-first-frame';

const DOUBLE_TAP_MS=300;
const PREVIEW_WAIT_MS=4000;
const collection = (frame: SurpriseFrame) => {
 const id=headSurpriseAnimation(frame)?.id??0;
 return id>=SURPRISE_SEASONAL_FIRST_ID?2:id>=SURPRISE_LOVE_FIRST_ID?1:0;
};
const previewActions=[{name:'preview',label:'Preview animation'}];

/** Virtualized static thumbnails. Mount a single scene after a preview action. */
export function SurpriseFramePicker({userId,frame,locked,onSelect,onContinue,offers,hasPlus=false}: {userId:string;frame:SurpriseFrame;photoUri?:string;locked?:boolean;continueTitle:string;onSelect:(frame:SurpriseFrame)=>void;onContinue:()=>void;offers?:Record<string,{price:number;plus_only:boolean}>;hasPlus?:boolean}){
 const insets=useSafeAreaInsets(), {width,height}=useAppViewport(), focused=useIsFocused();
 const initialReduce=useReducedMotion();
 const [reduce,setReduce]=useState(initialReduce);
 const [foreground,setForeground]=useState(AppState.currentState==='active');
 const [preview,setPreview]=useState<{frame:SurpriseFrame; firstFrame:SurpriseCatalogFirstFrame}|null>(null);
 const lastTap=useRef<{frame:SurpriseFrame;at:number}|null>(null);
 const request=useRef<{frame:SurpriseFrame}|null>(null);
 const [guide,setGuide]=useState(()=>!hasSeenSurpriseGuide(userId));
 const uri=NativeImage.resolveAssetSource(SURPRISE_DEFAULT_FACE)?.uri;
 const portraitUri=uri?normalizeMetroAssetUri(uri):undefined;

 function clearTap(){lastTap.current=null;request.current=null;}
 function closePreview(){clearTap();setPreview(null);}
 function openPreview(id:SurpriseFrame){
  lastTap.current=null;
  if(request.current?.frame===id)return;
  request.current=null;
  const animationId=headSurpriseAnimation(id)?.id;
  if(animationId===undefined||!portraitUri||width<=0||height<=0)return;
  const scene={animationId,uri:portraitUri,width,height,reduce};
  const cached=getSurpriseCatalogFirstFrame(scene);
  if(cached){setPreview({frame:id,firstFrame:cached});return;}
  const own={frame:id},epoch=sessionEpoch();
  request.current=own;
  void withDeadline(prepareSurpriseCatalogFirstFrame(scene),PREVIEW_WAIT_MS).then(firstFrame=>{
   if(request.current===own&&sessionEpoch()===epoch&&AppState.currentState==='active'){
    setPreview({frame:id,firstFrame});
   }
  }).catch(()=>{}).finally(()=>{if(request.current===own)request.current=null;});
 }
 function selectOrPreview(id:SurpriseFrame,at:number){
  if(locked||guide||preview||!focused||!foreground)return;
  const previous=lastTap.current;
  if(previous?.frame===id&&at>=previous.at&&at-previous.at<=DOUBLE_TAP_MS){openPreview(id);return;}
  if(request.current?.frame!==id)request.current=null;
  onSelect(id);
  lastTap.current=Number.isFinite(at)?{frame:id,at}:null;
 }

 useLayoutEffect(()=>{
  if(!focused||locked)closePreview();
  return()=>{clearTap();};
 },[userId,focused,locked,width,height,reduce]);
 useEffect(()=>{
  const app=AppState.addEventListener('change',state=>{
   setForeground(state==='active');
   if(state!=='active')closePreview();
  });
  let readingMotion=true;
  const motion=AccessibilityInfo.addEventListener('reduceMotionChanged',value=>{
   readingMotion=false;
   setReduce(value);
  });
  void AccessibilityInfo.isReduceMotionEnabled().then(value=>{
   if(readingMotion)setReduce(value);
  }).catch(()=>{});
  const identity=subscribeSessionIdentity(closePreview);
  return()=>{readingMotion=false;app.remove();motion.remove();identity();};
 },[]);
 const selectedAnimation=offers?.[frame]?headSurpriseAnimation(frame)?.id:undefined;
 useEffect(()=>{
  if(!focused||!foreground||guide||locked||preview||!portraitUri||selectedAnimation===undefined||width<=0||height<=0)return;
  return stageSpeculativeJobs([{delayMs:32,run:()=>prepareSurpriseCatalogFirstFrame({
   animationId:selectedAnimation,uri:portraitUri,width,height,reduce,
  })}]);
 },[selectedAnimation,portraitUri,width,height,reduce,focused,foreground,locked,guide,preview]);
 const orderedFrames=SURPRISE_FRAME_OPTIONS.filter(row=>offers?.[row.id]).sort((a,b)=>{
  const left=offers![a.id],right=offers![b.id];
  return Number(left.plus_only)-Number(right.plus_only)
   || left.price-right.price
   || collection(b.id)-collection(a.id);
 });
 return <View style={s.root}>
  <View style={s.intro}>
   <Text accessibilityRole="header" style={s.heading}>Choose an animation</Text>
   <Text style={s.copy}>Double Tap to Preview</Text>
  </View>
  <FlatList style={{flex:1,minHeight:0}} data={orderedFrames} numColumns={3} initialNumToRender={6} maxToRenderPerBatch={3} windowSize={3} keyExtractor={row=>row.id} contentContainerStyle={s.grid} columnWrapperStyle={s.columns} onScrollBeginDrag={clearTap}
   renderItem={({item})=><Pressable accessibilityRole="radio" accessibilityLabel={item.name} accessibilityState={{selected:frame===item.id}} disabled={locked} onPress={({nativeEvent})=>selectOrPreview(item.id,nativeEvent.timestamp)}
    accessibilityActions={previewActions} onAccessibilityAction={({nativeEvent})=>{
     if(nativeEvent.actionName==='preview'&&!locked&&!guide&&!preview&&focused&&foreground){onSelect(item.id);openPreview(item.id);}
    }} style={[s.card,frame===item.id&&s.selected]}>
    <Image source={item.source} contentFit="contain" style={s.thumbnail}/>
    <Text style={s.name}>{item.name}</Text>
    <View testID="surprise-offer-slot" style={s.offer}><ShopItemPrice item={offers![item.id]} hasPlus={hasPlus} owned={false} fontSize={14}/></View>
   </Pressable>}/>
  <View style={[s.footer,{paddingBottom:insets.bottom+12}]}>
   <Pressable accessibilityRole="button" disabled={!offers?.[frame]} onPress={()=>{clearTap();onContinue();}} style={[s.button,s.continueButton,!offers?.[frame]&&{opacity:.5}]}><Text style={s.buttonText}>Continue</Text></Pressable>
  </View>
  {preview&&<SurprisePlaybackOverlay visible frame={preview.frame} animationId={preview.firstFrame.animationId} catalogFrame={preview.firstFrame} playing allowImplicitDismiss onClose={closePreview}/>}
  <ScreenOverlay visible={guide} transparent>
   {guide&&<ScrollView style={s.guideScrim} contentContainerStyle={[s.guideContent,{paddingTop:insets.top+24,paddingBottom:insets.bottom+24}]}>
    <View style={s.guideCard}>
     <View style={s.guideHeader}>
      <Text accessibilityRole="header" style={s.guideTitle}>How it works:</Text>
      <Image source={require('../../../assets/burrow-webp/surprise-room/how.webp')} contentFit="contain" style={s.guideIcon}/>
     </View>
     <Text style={s.guideCopy}>{'• Choose an animation\n• Take a selfie photo\n• Record your message'}</Text>
     <Text style={s.guideCopy}>We’ll turn it into a little animated surprise for your person.</Text>
     <Pressable accessibilityRole="button" accessibilityLabel="Got it" onPress={()=>{acknowledgeSurpriseGuide(userId);setGuide(false);}} style={s.guideButton}>
      <Text style={s.guideButtonText}>Got it</Text>
     </Pressable>
    </View>
   </ScrollView>}
  </ScreenOverlay>
 </View>;
}
const s=StyleSheet.create({
 root:{flex:1},
 intro:{alignItems:'center',gap:12,paddingHorizontal:16,paddingTop:10,paddingBottom:24},
 heading:{fontSize:18,fontWeight:'800',color:'#4A2917',textAlign:'center',paddingHorizontal:14,paddingVertical:8,backgroundColor:'#FFC34A',borderRadius:10,overflow:'hidden'},
 copy:{fontSize:14,color:'#FFF5E5',textAlign:'center'},
 grid:{paddingHorizontal:18,gap:10,paddingBottom:12},
 columns:{gap:12},
 card:{flex:1,alignSelf:'stretch',maxWidth:'32%',minHeight:138,paddingVertical:4,paddingHorizontal:4,borderRadius:17,borderWidth:2,borderColor:'transparent',backgroundColor:'#F6EAD8',alignItems:'center'},
 selected:{borderColor:'#FFC447'},
 thumbnail:{width:64,height:62,maxWidth:'100%'},
 name:{fontSize:12,lineHeight:17,minHeight:34,flexGrow:1,textAlign:'center',color:'#4A2917'},
 offer:{minHeight:30,marginTop:'auto',alignItems:'center',justifyContent:'center'},
 footer:{paddingHorizontal:17,paddingTop:28},
 button:{minHeight:54,borderRadius:28,backgroundColor:'#FFF0DA',justifyContent:'center',alignItems:'center',paddingHorizontal:24},
 continueButton:{minHeight:57,borderRadius:16,backgroundColor:'#FFBC3B'},
 buttonText:{fontSize:19,fontWeight:'800',color:'#4A2917'},
 guideScrim:{flex:1,backgroundColor:'rgba(0,0,0,0.55)'},
 guideContent:{flexGrow:1,justifyContent:'center',paddingHorizontal:24},
 guideCard:{width:'100%',maxWidth:430,alignSelf:'center',backgroundColor:'#FFF8EE',borderRadius:28,padding:28,gap:24},
 guideHeader:{flexDirection:'row',alignItems:'center',gap:12},
 guideTitle:{flex:1,fontSize:25,fontWeight:'800',color:'#17100B'},
 guideIcon:{width:66,height:66},
 guideCopy:{fontSize:18,lineHeight:26,color:'#17100B'},
 guideButton:{minHeight:54,borderRadius:13,backgroundColor:'#4A2917',justifyContent:'center',alignItems:'center',paddingHorizontal:24,paddingVertical:12},
 guideButtonText:{fontSize:19,fontWeight:'800',color:'#FFF8EE'},
});
