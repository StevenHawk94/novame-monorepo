import {memo,useCallback,useEffect,useRef,useState} from 'react';
import {AppState,FlatList,StyleSheet,Text,View} from 'react-native';
import {Pressable} from '@/components/ui/feedback-pressable';
import {useAppViewport as useWindowDimensions} from '@/lib/app-viewport';
import {AppModal as Modal} from '@/components/layout/app-modal';
import {router,useFocusEffect} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Feather} from '@expo/vector-icons';
import {Image} from '@/components/burrow/burrow-image';
import {BurrowBackButton} from '@/components/burrow/burrow-back-button';
import {FramePhotoFlow} from '@/components/burrow/frame-photo-flow';
import {useBurrowSelector} from '@/lib/burrow-store';
import {sessionEpoch} from '@/lib/session-lifecycle';
import {afterUiSettles} from '@/lib/ui-idle';
import {useRoomPhotoResource} from '@/lib/use-room-photo-uri';
import {FRAME_PHOTO_ASPECT} from '@/lib/room-photo-crop';
import {cachedFrameHistory,frameHistoryCacheCurrent,frameHistoryCurrent,frameHistoryPhotoUrl,frameHistoryScope,readFrameHistory,visibleFrameHistory,
 type FrameHistoryPhoto,type FrameHistoryPage} from '@/lib/frame-photo-history';

const albumWidth=600,albumInset=14,columnGap=12;
const HistoryImage=memo(function HistoryImage({scope,photo,size,preview=false}:{scope:string;photo:FrameHistoryPhoto;size:number;preview?:boolean}){
 const resolve=useCallback(()=>frameHistoryPhotoUrl(scope,photo),[scope,photo.id,photo.updatedAt]);
 const current=useCallback(()=>frameHistoryCacheCurrent(scope),[scope]);
 const {uri,onError}=useRoomPhotoResource(photo,resolve,current);
 return <Image source={uri?{uri}:undefined} onError={onError} recyclingKey={scope+':'+photo.id+':'+photo.updatedAt} cachePolicy="memory"
  contentFit={preview?'contain':'cover'} style={preview?s.fullPhoto:[s.thumbnail,{width:size,height:size/FRAME_PHOTO_ASPECT}]}/>;
});
export default function FramePhotoHistory(){
 const identity=useBurrowSelector(({data})=>JSON.stringify([data?.profile.id,data?.partner?.id,data?.pairVersion,!!data?.pairAccessVerified,!!data?.hasPlus,
  data?.roomPhotos.filter(p=>p.kind==='frame').map(p=>[p.id,p.updatedAt])]));
 const scope=frameHistoryScope(),insets=useSafeAreaInsets(),{width}=useWindowDimensions();
 const paid=JSON.parse(identity)[4]===true;
 const [state,setState]=useState<{scope:string;page:FrameHistoryPage|null}>(()=>({scope,page:cachedFrameHistory(scope)}));
 const [selected,setSelected]=useState<string|null>(null),[error,setError]=useState(''),[more,setMore]=useState(false),[retry,setRetry]=useState(0);
 const [editorScope,setEditorScope]=useState('');
 const editorOpen=!!scope&&editorScope===scope;
 const editorData=useBurrowSelector(({data})=>editorOpen?data:null);
 useEffect(()=>{if(editorScope&&editorScope!==scope)setEditorScope('');},[scope,editorScope]);
 const active=useRef({scope,live:false,generation:0});active.current.scope=scope;
 useFocusEffect(useCallback(()=>{
  const generation=++active.current.generation,epoch=sessionEpoch();active.current.live=true;
  const valid=()=>active.current.live&&active.current.generation===generation&&active.current.scope===scope&&epoch===sessionEpoch()&&frameHistoryCacheCurrent(scope);
  setState({scope,page:cachedFrameHistory(scope)});setError('');setMore(false);
  const refresh=()=>{
   if(!valid())return;
   if(!frameHistoryCurrent(scope)){
    setError(cachedFrameHistory(scope)?'Your saved photos are available. Connect to refresh.':'Connect to load your photo history.');return;
   }
   void readFrameHistory(scope,{revision:identity}).then(page=>{if(valid()){setState({scope,page});setError('');}})
   .catch(()=>{if(valid())setError('History could not refresh. Reopen this page to retry.');});};
  // Cached metadata/files paint first; optional freshness yields to navigation.
  let cancel=afterUiSettles(refresh);
  const app=AppState.addEventListener('change',value=>{cancel();if(value==='active')cancel=afterUiSettles(refresh);});
  return()=>{active.current.live=false;active.current.generation++;cancel();app.remove();};
 },[scope,identity,retry]));
 async function loadMore(){
  if(more)return;
  if(!frameHistoryCurrent(scope)){setError('Connect to load more photos.');return;}
  setMore(true);const generation=active.current.generation,epoch=sessionEpoch();
  const valid=()=>active.current.live&&active.current.scope===scope&&generation===active.current.generation&&epoch===sessionEpoch();
  try{const page=await readFrameHistory(scope,{more:true,revision:identity});if(valid())setState({scope,page});}
  catch{if(valid())setError('Could not load more photos. Try again.');}finally{if(valid())setMore(false);}
 }
 const page=state.scope===scope&&frameHistoryCacheCurrent(scope)?state.page:null;
 const items=visibleFrameHistory(page?.items??[],paid&&!!page?.hasPlus);
 const size=(Math.min(width,albumWidth)-2*(albumInset+columnGap))/3;
 const photo=items.find(item=>item.id===selected);
 useEffect(()=>{if(selected&&!photo)setSelected(null);},[selected,photo]);
 const renderItem=useCallback(({item}:{item:FrameHistoryPhoto})=><Pressable accessibilityRole="button"
  accessibilityLabel={'Photo from '+new Date(item.createdAt).toLocaleDateString()} onPress={()=>setSelected(item.id)}
  style={({pressed})=>[s.tile,{width:size},pressed&&s.pressed]}>
   <HistoryImage scope={scope} photo={item} size={size}/><Text style={s.date}>{new Date(item.createdAt).toLocaleDateString()}</Text></Pressable>,[scope,size]);
 return <View style={[s.root,{paddingTop:insets.top}]}>
  <View style={s.header}>
   <BurrowBackButton style={s.back} onPress={()=>router.back()}/>
   <Text accessibilityRole="header" style={s.title}>My Photos</Text>
   <Pressable accessibilityRole="button" accessibilityLabel="Open photo editor" disabled={!scope} accessibilityState={{disabled:!scope}}
    onPress={()=>setEditorScope(scope)} style={({pressed})=>[s.add,!scope&&s.disabled,pressed&&s.pressed]}>
    <Feather name="plus" size={29} color="#66341F"/>
   </Pressable>
  </View>
  <FlatList data={items} numColumns={3} keyExtractor={item=>item.id} renderItem={renderItem} initialNumToRender={9} maxToRenderPerBatch={6} windowSize={3}
   contentContainerStyle={[s.grid,{paddingBottom:insets.bottom+20}]} columnWrapperStyle={s.columns}
   ListHeaderComponent={<>
    {!(paid&&page?.hasPlus)&&<View style={s.banner}><Text style={s.copy}>Photos older than 7 days are hidden. Join Plus to unlock unlimited photo history!</Text>
     <Pressable accessibilityRole="button" style={({pressed})=>[s.join,pressed&&s.pressed]}
      onPress={()=>router.push('/(main)/(modals)/subscription-paywall')}><Text style={s.joinText}>Join Plus</Text></Pressable></View>}
    {error!==''&&<View style={s.status}><Text accessibilityRole="alert" style={s.copy}>{error}</Text>
     <Pressable accessibilityRole="button" accessibilityLabel="Retry photo history" onPress={()=>setRetry(n=>n+1)} style={s.join}><Text style={s.joinText}>Retry</Text></Pressable></View>}
   </>}
   ListEmptyComponent={<Text style={[s.copy,{marginTop:40,textAlign:'center'}]}>{page?'Your saved frame photos will appear here.':!scope?'Photo history is unavailable. Return to your room and try again.':error?'Your photo history is not available yet.':'Loading photo history…'}</Text>}
   ListFooterComponent={page?.nextCursor?<Pressable disabled={more} style={s.join} onPress={()=>void loadMore()}><Text style={s.joinText}>{more?'Loading more…':'More photos'}</Text></Pressable>:null}/>
  <Modal visible={!!photo} transparent animationType="fade" onRequestClose={()=>setSelected(null)}><View style={s.preview}>
   <Pressable accessibilityLabel="Close photo" accessibilityRole="button" style={[s.close,{top:insets.top+8}]}
    onPress={()=>setSelected(null)}><Feather name="x" size={24} color="#FFF9EF"/></Pressable>
   {photo&&<HistoryImage scope={scope} photo={photo} size={size} preview/>}
  </View></Modal>
  {editorOpen&&editorData&&<FramePhotoFlow key={scope} data={editorData} visible onClose={()=>setEditorScope('')}/>}
 </View>;
}
const s=StyleSheet.create({
 root:{flex:1,backgroundColor:'#FCF7ED'},
 header:{minHeight:60,flexDirection:'row',alignItems:'center',gap:2,paddingHorizontal:12,backgroundColor:'#FCF9F4'},
 back:{backgroundColor:'transparent'},title:{flex:1,fontSize:24,fontWeight:'800',color:'#4C2B22'},
 add:{width:44,height:44,alignItems:'center',justifyContent:'center'},disabled:{opacity:.4},pressed:{opacity:.72},
 grid:{paddingHorizontal:albumInset,paddingTop:16,gap:15,maxWidth:albumWidth,alignSelf:'center',width:'100%'},columns:{gap:columnGap},
 banner:{paddingHorizontal:24,paddingVertical:18,gap:16,borderRadius:20,backgroundColor:'#F1E7D7'},
 copy:{color:'#4C2B22',fontSize:15,lineHeight:22},status:{paddingVertical:12,gap:8},
 join:{alignSelf:'center',justifyContent:'center',minHeight:44,backgroundColor:'#66341F',borderRadius:25,paddingHorizontal:27,paddingVertical:9},
 joinText:{color:'#FFF9EF',fontSize:16,fontWeight:'700',textAlign:'center'},
 tile:{gap:6},thumbnail:{borderRadius:12,backgroundColor:'#F1E7D7'},date:{color:'#806A5B',fontSize:11,textAlign:'center'},
 preview:{flex:1,backgroundColor:'#000E',justifyContent:'center',alignItems:'center'},fullPhoto:{width:'100%',height:'80%'},
 close:{position:'absolute',right:16,zIndex:1,width:44,height:44,borderRadius:22,backgroundColor:'#FFFFFF33',alignItems:'center',justifyContent:'center'},
});
