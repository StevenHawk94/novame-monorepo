import {useEffect,useState} from 'react';
import {AppState,StyleSheet,Text,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useIsFocused} from '@react-navigation/native';
import {router,usePathname} from 'expo-router';
import {useBurrowSelector} from '@/lib/burrow-store';
import {refreshPlushieTouch,usePlushieTouches} from '@/lib/plushie-touch-store';
import {Pressable} from '@/components/ui/feedback-pressable';
import {TouchNoteIcon} from './touch-note-ui';

function OpenBanner({id,pair,copy,top}:{id:string;pair:string;copy:string;top:number}){
 return <View pointerEvents="box-none" style={[touchBannerStyles.position,{top}]}>
  <View style={touchBannerStyles.banner}><TouchNoteIcon size={50}/><Text style={touchBannerStyles.copy}>{copy}</Text>
   <Pressable accessibilityRole="button" hitSlop={5} style={touchBannerStyles.button} onPress={()=>router.push({
    pathname:'/(main)/plushie-touch',params:{mode:'live',messageId:id,pairVersion:pair},
   })}><Text style={touchBannerStyles.buttonText} numberOfLines={1} adjustsFontSizeToFit>Open</Text></Pressable></View>
 </View>;
}

export function LiveTouchBanner({missed=false}:{missed?:boolean}){
 const {top}=useSafeAreaInsets(),path=usePathname(),focused=useIsFocused(),state=usePlushieTouches();
 const scope=useBurrowSelector(s=>!s.pairInvalidated&&s.data?.pairAccessVerified&&s.data?.partner?
  `${s.data.profile.id}:${s.data.partner.id}:${s.data.pairVersion}`:'');
 const name=useBurrowSelector(s=>s.data?.partner?.display_name?.trim()||'Your partner');
 const [foreground,setForeground]=useState(AppState.currentState==='active'),[now,setNow]=useState(Date.now);
 const active=state.meta?.liveActive;
 const activeEnds=active?Date.parse(active.createdAt)+60_000:0;
 const serverDelta=state.meta?.liveClockOffset??0;
 const remaining=activeEnds-now-serverDelta;
 useEffect(()=>{
  const sub=AppState.addEventListener('change',status=>{setForeground(status==='active');if(status==='active')setNow(Date.now());});
  return()=>sub.remove();
 },[]);
 useEffect(()=>{
  if(missed||!activeEnds||!foreground)return;
  const left=activeEnds-Date.now()-serverDelta;
  setNow(Date.now());
  const hide=setTimeout(()=>setNow(Date.now()),Math.max(0,left));
  const refresh=setTimeout(()=>void refreshPlushieTouch(),Math.max(0,left+8_250));
  return()=>{clearTimeout(hide);clearTimeout(refresh);};
 },[missed,activeEnds,serverDelta,foreground]);
 if(!foreground||!scope||state.scope!==scope||!state.meta||path.includes('/plushie-touch'))return null;
 if(missed&&!focused)return null;
 const unread=missed?state.meta.items.find(m=>m.clip_version===6&&!m.read_at&&!state.seen.includes(m.id)&&state.ready.includes(m.id))
  :remaining>0&&active&&!active.readAt&&!state.seen.includes(active.id)?active:undefined;
 if(!unread)return null;
 return <OpenBanner id={unread.id} pair={state.meta.pairVersion} copy={missed?
  `${name} sent you a touch. Feel it?`:`${name} is touching you right now. Feel it?`} top={top+8}/>;
}
export const touchBannerStyles=StyleSheet.create({
 position:{position:'absolute',left:10,right:10,zIndex:60,elevation:8},
 banner:{backgroundColor:'#FFF9EF',borderRadius:14,minHeight:76,paddingHorizontal:12,paddingVertical:12,flexDirection:'row',alignItems:'center',gap:14},
 copy:{flex:1,color:'#100B08',fontSize:13,lineHeight:17,fontWeight:'700'},
 button:{width:80,minHeight:34,paddingHorizontal:10,paddingVertical:6,borderRadius:14,backgroundColor:'#57321F',alignItems:'center',justifyContent:'center'},
 buttonText:{color:'#FFF9EF',fontSize:14,fontWeight:'700',textAlign:'center'},
});
