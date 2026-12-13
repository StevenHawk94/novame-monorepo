import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { Pressable } from '@/components/ui/feedback-pressable';
import { UserAvatar } from '@/components/ui/user-avatar';
import { useAppViewport } from '@/lib/app-viewport';
import { burrowArtFor, burrowArtForItem } from '@/lib/burrow-art-assets';
import { WINDOW_MULLION_CENTER } from '@/lib/burrow-home-layout';
import { roomSlots } from '@/lib/burrow-presentation';
import { refreshBurrow, useBurrowSelector } from '@/lib/burrow-store';
import { dismissToRetainedTab } from '@/lib/retained-tab-navigation';
import { cachedSurpriseHistory, useSurpriseHistoryRevision } from '@/lib/surprise-history-cache';
import { latestReceivedSurprise, refreshSurpriseInbox, useSurpriseInbox, useSurpriseInboxStatus, verifiedSurpriseScope } from '@/lib/surprise-inbox';
import { surpriseAgeLabel, surpriseWindowAge, useSurpriseWindowAge } from '@/lib/use-surprise-window-age';
import { BurrowBackButton } from './burrow-back-button';
import { Image } from './burrow-image';
import { SeasonalWindowArtwork } from './window-artwork';
import { SurpriseAction, SurpriseGiftbox } from './surprise-composer-ui';

import {latestStudioReceived,useStudioRevision,warmStudioReceipt} from '@/lib/studio-gifts';
import {ChargingGift,GIFT_HOLD_MS} from './sweet-spot-unboxing';
import {createLiveTouchHaptics} from '@/lib/touch-note-runtime';
const ink='#4A291E';
const home='/(main)/(tabs)';

export function SurpriseWindowScreen() {
  const data=useBurrowSelector(snapshot=>snapshot.data);
  const invalidated=useBurrowSelector(snapshot=>snapshot.pairInvalidated);
  const roomError=useBurrowSelector(snapshot=>snapshot.syncError??snapshot.error);
  const scope=invalidated?'':verifiedSurpriseScope(data);
  const params=useLocalSearchParams<{id?:string}>();
  const insets=useSafeAreaInsets();
  const viewport=useAppViewport();
  const [bodyHeight,setBodyHeight]=useState(0);
  const focused=useIsFocused();
  const reduceMotion=useReducedMotion();
  const [active,setActive]=useState(AppState.currentState==='active');
  const navigationLocked=useRef(false);
  const inbox=useSurpriseInbox(scope);
  const status=useSurpriseInboxStatus(scope);
  useSurpriseHistoryRevision();
  const target=params.id;
  const cached=scope&&(target||status!=='ready')?cachedSurpriseHistory(scope,'received'):undefined;
  useStudioRevision();
  const studio=latestStudioReceived(scope,target);
  const legacy=latestReceivedSurprise(scope,cached?[...inbox,...cached.items]:inbox,target);
  const received=studio&&(!legacy||studio.sent_at>=legacy.sent_at)?studio:legacy;
  const age=useSurpriseWindowAge(received?.sent_at,true);
  const message=age===null?undefined:received;
  const [opening,setOpening]=useState<string|null>(null);
  const revealing=!!message&&opening===message.id&&!!scope&&(!focused||!message.opened_at);
  // The retained window remains visible outside the circle until the reveal finishes.
  const unread=!!message&&(!message.opened_at||revealing);
  const failed=!received&&(status==='error'&&(!!target||!cached?.loaded)||!scope&&!!roomError);
  const missing=!!target&&!received&&(status==='ready'||!!data&&!data.partner&&!invalidated);
  const name=data?.partner?.display_name?.trim()||'your person';
  const slots=data?roomSlots(data,data.profile.id):undefined;
  const asset=burrowArtForItem(slots?.window,'windows')??burrowArtFor('windows',1)!;
  const wallpaper=burrowArtForItem(slots?.wallpaper,'wallpapers')??burrowArtFor('wallpapers')!;
  const height=bodyHeight||viewport.height-insets.top-60;
  const size=Math.min(320,viewport.width*.56,height*.35);
  const giftSize=size*.36;
  const giftWidth=size*.63;
  const giftX=size*WINDOW_MULLION_CENTER.x/512;
  const giftY=size*WINDOW_MULLION_CENTER.y/512;
  const topSpace=Math.max(6,height*.30-size*.55);
  const giftTop=giftY-giftSize*(138.5/300); // Center the visible gift, including the ribbon's alpha bounds.

  const [holding,setHolding]=useState(false);
  const [haptics]=useState(createLiveTouchHaptics);
  const pulse=useRef<ReturnType<typeof setInterval>|null>(null);
  const deadline=useRef<ReturnType<typeof setTimeout>|null>(null);
  const scrollOffset=useRef(0);
  const cancelHold=useCallback(()=>{
    if(deadline.current!==null){clearTimeout(deadline.current);deadline.current=null;}
    if(pulse.current!==null){clearInterval(pulse.current);pulse.current=null;haptics.stop();}
    setHolding(false);
  },[haptics]);
  useLayoutEffect(()=>cancelHold,[scope,message?.id,unread,cancelHold]);

  useFocusEffect(useCallback(()=>{
    navigationLocked.current=false;setOpening(null);
    setActive(AppState.currentState==='active');
    const app=AppState.addEventListener('change',state=>{if(state!=='active'){cancelHold();setOpening(null);}setActive(state==='active');});
    if(scope&&AppState.currentState==='active')void refreshSurpriseInbox(scope).catch(()=>{});
    return()=>{app.remove();cancelHold();};
  },[scope,cancelHold]));
  const open=(destination:Href)=>{
    if(!focused||navigationLocked.current)return;
    navigationLocked.current=true;
    router.push(destination);
  };
  const play=()=>{
    if(!message||surpriseWindowAge(message.sent_at)===null||!scope||!focused||AppState.currentState!=='active'||navigationLocked.current)return;
    const center=viewport.height-height+topSpace+giftTop+giftSize/2-scrollOffset.current;
    if(unread)setOpening(message.id);
    open({pathname:'/(main)/surprise-room',params:{id:message.id,...(unread&&{
      giftCenter:String(Math.max(0,Math.min(1,center/viewport.height))),giftSize:String(giftSize)
    }),...(message===studio&&{studio:'1'}),receive:'1',windowPair:scope.split(':')[2]}});
  };
  // Pressability drops onLongPress for small drifts even inside the retained
  // press region. Keep the same deadline for the box and the bottom button.
  const finishHold=()=>{
    if(pulse.current===null)return;
    clearInterval(pulse.current);pulse.current=null;haptics.stop();
    if(deadline.current!==null){clearTimeout(deadline.current);deadline.current=null;}
    play();
    if(!navigationLocked.current)cancelHold();
  };
  const firstPress=unread?{
    accessibilityHint:'Hold for three seconds to open your gift.',
    delayLongPress:GIFT_HOLD_MS,
    onPressIn:()=>{
      if(!focused||!active||navigationLocked.current||pulse.current!==null)return;
      if(studio&&message===studio)void warmStudioReceipt(scope,studio.id,viewport.width,viewport.height,reduceMotion).catch(()=>{});
      setHolding(true);haptics.prepare();haptics.playAction(2);
      deadline.current=setTimeout(finishHold,GIFT_HOLD_MS);
      pulse.current=setInterval(()=>haptics.playAction(2),200);
    },
    onTouchEnd:()=>{if(!navigationLocked.current)cancelHold();},
    onTouchCancel:cancelHold,
    onPressOut:()=>{if(!navigationLocked.current)cancelHold();},
    onLongPress:finishHold,
    onAccessibilityTap:play,
  }:{onPress:play};
  const send=()=>{
    if(!data||data.partner&&!scope)return;
    open(data.partner?{pathname:'/(main)/surprise-room',params:{windowPair:data.pairVersion!}}:'/(main)/pair-partner');
  };
  const close=()=>{if(!params.id&&router.canGoBack())router.back();else dismissToRetainedTab(home);};
  return <View style={styles.root}>
    <View style={[styles.header,{paddingTop:insets.top+6}]}>
      <BurrowBackButton light onPress={close}/>
      <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.75} style={styles.title}>Sweet Spot</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Surprise history" style={styles.history}
        disabled={!data||!!data.partner&&!scope}
        onPress={()=>open({pathname:'/(main)/surprise-room',params:{history:'1',...(scope&&{windowPair:data?.pairVersion})}})}>
        <Feather name="clock" size={27} color="#FFF4E3"/>
      </Pressable>
    </View>
    <View style={styles.wall} onLayout={event=>setBodyHeight(event.nativeEvent.layout.height)}>
      <Image source={wallpaper.source} contentFit="cover" contentPosition="center"
        style={{position:'absolute',top:0,width:'100%',minHeight:'100%',aspectRatio:wallpaper.width/wallpaper.height}}
        pointerEvents="none" testID="surprise-window-wallpaper"/>
      <ScrollView onScroll={e=>{scrollOffset.current=e.nativeEvent.contentOffset.y;}} scrollEventThrottle={16} style={styles.scroll} bounces={false} contentContainerStyle={[styles.content,{paddingTop:topSpace,paddingBottom:Math.max(16,insets.bottom+8)+(unread?height*.04:0)}]}>
        <View style={[styles.details,{gap:Math.min(44,height*.055)}]}>
          <View testID="surprise-window-stage" style={{width:size,height:size}}>
            <SeasonalWindowArtwork asset={asset} mode={message?'message':'room'}
              style={{position:'absolute',width:size,height:size,bottom:0,left:0}} />
            {message&&<Pressable accessibilityRole="button" accessibilityLabel={unread?'Press to open':'Replay Gift'}
              testID="surprise-window-gift" style={[styles.gift,{opacity:revealing&&!focused?0:1,top:giftTop,width:giftWidth,left:giftX-giftWidth/2}]} {...firstPress}>
              {unread?<ChargingGift size={giftSize} holding={holding} wobble={focused&&active&&!reduceMotion}/>:<SurpriseGiftbox size={giftSize}/>}
              <Text style={[styles.giftLabel,{fontSize:Math.min(13,size*.055)}]}>{unread?'Press to open':'Tap to view'}</Text>
            </Pressable>}
          </View>
          <View style={[styles.note,message?styles.senderCard:styles.quietCard]} accessibilityLiveRegion="polite">
            {message&&age!==null?<>
              <UserAvatar userId={data?.partner?.id} otherUserId={data?.profile.id} avatarUrl={data?.partner?.avatar_url}
                isDefaultAvatar={data?.partner?.is_default_avatar} name={name} size={Math.min(54,viewport.width*.14)}/>
              <View style={styles.senderDetails}>
                <View style={styles.byline}><Text numberOfLines={1} style={styles.sender}>{name}</Text>
                  <Text style={styles.time}>{surpriseAgeLabel(age)}</Text></View>
                <Text style={styles.receivedText}>I stopped by your room and left you a little gift</Text>
              </View>
            </>:<Text style={styles.noteText}>{failed?'Couldn’t check for messages.':missing?'This message couldn’t be found. Check your Surprise history.':'Quiet for now.\nCute things can happen here.'}</Text>}
            {failed&&<Pressable accessibilityRole="button" onPress={()=>void (scope?refreshSurpriseInbox(scope):refreshBurrow()).catch(()=>{})}>
              <Text style={styles.retry}>Retry</Text>
            </Pressable>}
          </View>
        </View>
        <View style={styles.actions}>
          {message&&<SurpriseAction title={unread?'Press to open':'Replay Gift'} {...firstPress}/>}
          {!unread&&<SurpriseAction title={data?.partner?`Send ${name} a gift`:'Connect a partner'} dark={!!message}
            disabled={!data||!!data.partner&&!scope} onPress={send}/>}
        </View>
      </ScrollView>
    </View>

  </View>;
}

const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:ink},header:{flexDirection:'row',alignItems:'center',paddingHorizontal:16,paddingBottom:11,gap:8},
  title:{flex:1,textAlign:'center',fontSize:20,fontWeight:'800',color:'#FFF9EF'},history:{width:44,height:44,alignItems:'center',justifyContent:'center'},
  wall:{flex:1,overflow:'hidden',backgroundColor:'#F2CBCD'},scroll:{flex:1},
  content:{flexGrow:1,alignItems:'center',justifyContent:'space-between',paddingHorizontal:'6.7%',gap:16},
  details:{width:'100%',maxWidth:425,alignItems:'center'},
  gift:{position:'absolute',alignItems:'center',gap:4,minHeight:48},
  giftLabel:{color:'#FFF8EF',fontSize:13,fontWeight:'800',textAlign:'center'},
  note:{backgroundColor:'rgba(17,11,12,.65)',paddingVertical:10,paddingHorizontal:12},
  senderCard:{width:'100%',flexDirection:'row',gap:12,alignItems:'center',borderRadius:19},
  senderDetails:{flex:1,gap:3},byline:{flexDirection:'row',alignItems:'baseline',gap:8},
  sender:{flex:1,color:'white',fontSize:13,fontWeight:'700',textTransform:'uppercase'},time:{color:'white',fontSize:12},
  receivedText:{color:'white',fontSize:14,lineHeight:18},
  quietCard:{width:'93%',borderRadius:14,alignItems:'center'},noteText:{color:'white',fontSize:16,lineHeight:20,textAlign:'center'},
  retry:{color:'white',fontWeight:'800',fontSize:15,padding:6},actions:{width:'100%',maxWidth:425,gap:9},
});
