import {useEffect,useRef,useState} from 'react';
import {AppState,Platform,StyleSheet,Text,View} from 'react-native';
import {router} from 'expo-router';
import {FullWindowOverlay} from 'react-native-screens';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {AppWindowLayer} from '@/components/layout/app-window-layer';
import {Pressable} from '@/components/ui/feedback-pressable';
import {apiClient} from '@/lib/api';
import {useDoodleScope} from '@/lib/doodle-room';
import {offerDoodleReturn,subscribeDoodleInvitation,type DoodleInvitation as Invite} from '@/lib/doodle-invite-signal';
import {useBurrowSelector} from '@/lib/burrow-store';
import {Image} from './burrow-image';
import {BURROW_ROOM_ICONS} from '@/lib/burrow-ui-assets';

export function DoodleInvitationBanner(){
  const scope=useDoodleScope();
  const eligible=useBurrowSelector(s=>!!s.data?.hasPlus&&!!s.data.pairAccessVerified);
  const name=useBurrowSelector(s=>s.data?.partner?.display_name||'Your partner');
  const safe=useSafeAreaInsets();
  const [invite,setInvite]=useState<Invite|null>(null);
  const joined=useRef('');
  useEffect(()=>{
    setInvite(null);joined.current='';
    if(!scope||!eligible)return;
    let active=true,revision=0,timer:ReturnType<typeof setTimeout>;
    const refresh=()=>{
      const request=++revision;
      if(!active||AppState.currentState!=='active')return;
      void apiClient.get<{invite:Invite|null}>(`/api/vnext/doodle?v=3&invite=1&pair=${scope.pair}`).then(({invite})=>{
        if(!active||revision!==request)return;
        clearTimeout(timer);
        const valid=invite&&invite.pair===scope.pair&&invite.partner===scope.partner&&Date.parse(invite.expiresAt)>Date.now();
        if(valid&&offerDoodleReturn(scope.owner,invite)){setInvite(null);return;}
        setInvite(valid?invite:null);
        if(valid)timer=setTimeout(()=>{setInvite(null);refresh();},Date.parse(invite.expiresAt)-Date.now());
      }).catch(()=>{});
    };
    const unsubscribe=subscribeDoodleInvitation(owner=>{if(owner===scope.owner)refresh();});
    const app=AppState.addEventListener('change',state=>{if(state==='active')refresh();else{revision++;setInvite(null);clearTimeout(timer);}});
    refresh();
    return ()=>{active=false;clearTimeout(timer);unsubscribe();app.remove();};
  },[scope,eligible]);
  if(!eligible||!invite||invite.pair!==scope?.pair||invite.partner!==scope.partner||joined.current===invite.id)return null;
  const banner=<AppWindowLayer><View style={[styles.banner,{top:safe.top+8}]} accessibilityLiveRegion="polite">
    <Image source={BURROW_ROOM_ICONS.doodle_room} style={{width:40,height:40}} contentFit="contain"/>
    <Text style={styles.copy}>{name} invited you to doodle together!</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Join" style={styles.join} onPress={()=>{
      joined.current=invite.id;setInvite(null);
      router.navigate({pathname:'/(main)/doodle-room',params:{invitation:invite.id,invitePair:invite.pair}});
    }}><Text style={styles.label}>Join</Text></Pressable>
  </View></AppWindowLayer>;
  return Platform.OS==='ios'?<FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>{banner}</FullWindowOverlay>:banner;
}
const styles=StyleSheet.create({
  banner:{position:'absolute',left:12,right:12,borderRadius:18,padding:14,gap:12,backgroundColor:'#fff9ee',flexDirection:'row',alignItems:'center',zIndex:10000},
  copy:{flex:1,fontSize:15,fontWeight:'700',color:'#382217'},join:{backgroundColor:'#57351f',borderRadius:16,paddingHorizontal:22,minHeight:44,justifyContent:'center'},
  label:{color:'#fff',fontSize:16,fontWeight:'700'},
});
