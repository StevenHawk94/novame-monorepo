import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert, Pressable } from '@/components/ui/feedback-pressable';
import {useAppViewport as useWindowDimensions} from '@/lib/app-viewport';
import {AppModal as Modal} from '@/components/layout/app-modal';
import { useIsFocused } from '@react-navigation/native';
import UIAnimated,{useAnimatedStyle,useSharedValue} from 'react-native-reanimated';
import { Image } from './burrow-image';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AffectionType } from '@novame/domain';
import { freeAffectionUsedToday } from '@/lib/burrow-daily-entry';
import type { MajorUpdateBootstrap } from '@/lib/app-major-update-api';
import { markAffectionRead } from '@/lib/app-major-update-api';
import {AffectionBackground} from './affection-background';
import { burrowClock, receiveBurrowAffectionLocally, confirmReceivedAffections, refreshBurrow, runBurrowAction } from '@/lib/burrow-store';
import { BURROW_AFFECTION_ICONS } from '@/lib/burrow-ui-assets';
import { haptics } from '@/lib/haptics';
import { AFFECTION_COPY } from './affection-gesture';
import { BurrowBackButton } from './burrow-back-button';
import { AffectionLimitScreen } from './affection-limit-screen';
import {ReceiveHeartMotion} from './affection-heart-particles';
import {collectButtonScale,HEART_COLLECT_MS} from '@/lib/affection-heart-motion';
import { requirePartner } from '@/lib/partner-pairing';
import { useBurrowAttention } from '@/lib/burrow-attention';
import {groupAffectionInbox,affectionReceivedCopy,type AffectionGroup} from '@/lib/affection-inbox';
import { useSceneSounds } from '@/lib/use-scene-sounds';
import { UpdateBadge, tabUpdateBadgeSize } from './update-badge';

const order: AffectionType[] = ['cuddle', 'kiss', 'miss_you', 'hug', 'spicy', 'gratitude'];

export function ReceiveModal({ visible, messages, partnerName, onClose, onReceive }: {
  visible: boolean; messages: AffectionGroup[]; partnerName: string;
  onClose: () => void; onReceive: (ids: string[]) => void;
}) {
  const sounds=useSceneSounds();
  // Receiving acknowledges the exact current group immediately. Only its
  // presentation waits for gather completion; late callbacks cannot close a new group.
  type Rect={x:number;y:number;width:number;height:number};
  type Frozen=AffectionGroup&{queueCount:number;name:string};
  const [selected,setSelected]=useState<AffectionType|undefined>(()=>messages[0]?.affection_type);
  const [frozen,setFrozen]=useState<Frozen|null>(null);
  const accepted=useRef(new Set<string>()),locked=useRef(false),generation=useRef(0),sequence=useRef(0);
  const batch=useRef<{id:number;generation:number}|null>(null),deadline=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const viewport=useRef({width:0,height:0});
  const live=useRef(messages);live.current=messages;
  const [receiving,setReceiving]=useState(false),[presentation,setPresentation]=useState(0),[collectionId,setCollectionId]=useState(0);
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  const [card,setCard]=useState<Rect>({x:0,y:0,width:0,height:0}),[icon,setIcon]=useState<Rect>({x:0,y:0,width:0,height:0}),[button,setButton]=useState<Rect>({x:0,y:0,width:0,height:0});
  const clock=useSharedValue(0),buttonStyle=useAnimatedStyle(()=>({transform:[{scale:collectButtonScale(clock.value)}]}));
  const queue=messages.map(g=>({...g,ids:g.ids.filter(id=>!accepted.current.has(id))})).filter(g=>g.ids.length);
  const message=frozen??queue.find(g=>g.affection_type===selected)??queue[0];
  const finishRef=useRef<(id:number)=>void>(()=>{});
  function finish(id:number){
    const current=batch.current;if(!current||current.id!==id||current.generation!==generation.current)return;
    batch.current=null;if(deadline.current)clearTimeout(deadline.current);deadline.current=undefined;
    const next=live.current.find(g=>g.ids.some(id=>!accepted.current.has(id)));
    setFrozen(null);setSelected(next?.affection_type);locked.current=false;setReceiving(false);setPresentation(n=>n+1);
    if(!next)onClose();
  }
  finishRef.current=finish;
  function dismiss(){
    generation.current++;batch.current=null;locked.current=true;
    if(deadline.current)clearTimeout(deadline.current);deadline.current=undefined;
    onClose();
  }
  useLayoutEffect(()=>{
    generation.current++;
    if(visible){accepted.current.clear();setSelected(messages[0]?.affection_type);setFrozen(null);locked.current=false;setReceiving(false);setPresentation(n=>n+1);}
    return()=>{generation.current++;batch.current=null;locked.current=true;if(deadline.current)clearTimeout(deadline.current);deadline.current=undefined;};
  },[visible]);
  useEffect(()=>{
    let active=true;setForeground(AppState.currentState==='active');
    const sub=AppState.addEventListener('change',state=>{
      if(!active)return;setForeground(state==='active');
      // Background interruption settles presentation only, never receives twice.
      if(state!=='active'&&batch.current)finishRef.current(batch.current.id);
    });return()=>{active=false;sub.remove();};
  },[]);
  function receive(){
    if(!visible||AppState.currentState!=='active'||!message||locked.current)return;
    const ids=message.ids.filter(id=>!accepted.current.has(id));if(!ids.length)return;
    locked.current=true;const id=++sequence.current;batch.current={id,generation:generation.current};
    const snapshot={...message,ids,queueCount:queue.length,name:partnerName};setFrozen(snapshot);
    snapshot.ids.forEach(id=>accepted.current.add(id));setCollectionId(id);setReceiving(true);
    void haptics.medium().catch(()=>{});onReceive(snapshot.ids);sounds.play('clink');
    // Lost/interrupted native callbacks must not leave Receive permanently locked.
    deadline.current=setTimeout(()=>finishRef.current(id),HEART_COLLECT_MS+250);
  }
  const queueCount=frozen?.queueCount??queue.length;
  const source=useMemo(()=>card.width&&icon.width?{x:card.x+icon.x+icon.width/2,y:card.y+icon.y+icon.height/2}:undefined,[card,icon]);
  const target=useMemo(()=>card.width&&button.width?{x:card.x+button.x+button.width/2,y:card.y+button.y+button.height/2}:undefined,[card,button]);
  if (!message) return null;
  const type = message.affection_type;
  const copy=affectionReceivedCopy(type,frozen?.name??partnerName,message.ids.length);
  return <Modal transparent visible={visible} animationType="fade" onRequestClose={dismiss} presentationStyle="overFullScreen">
    <View style={styles.scrim} onLayout={e=>{
      const next=e.nativeEvent.layout,old=viewport.current;viewport.current=next;
      if(old.width&&(old.width!==next.width||old.height!==next.height)&&batch.current)finishRef.current(batch.current.id);
    }}>
      <Pressable style={StyleSheet.absoluteFillObject} onPress={dismiss}/>
      <View style={styles.receiveCard} accessibilityViewIsModal onLayout={e=>setCard(e.nativeEvent.layout)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={dismiss} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable>
        <Image source={BURROW_AFFECTION_ICONS[type]} contentFit="contain" style={styles.receiveIcon} onLayout={e=>setIcon(e.nativeEvent.layout)}/>
        <Text style={styles.receiveTitle}>{copy.title}</Text>
        <Text style={styles.receiveSubtitle}>{copy.body}</Text>
        <UIAnimated.View style={[styles.receiveButtonMotion,buttonStyle]} onLayout={e=>setButton(e.nativeEvent.layout)}>
          <Pressable accessibilityRole="button" disabled={receiving} onPress={receive} style={[styles.receiveButton, receiving && { opacity: .7 }]}><Text style={styles.receiveButtonText}>{receiving ? 'Receiving…' : 'Receive'}</Text></Pressable>
        </UIAnimated.View>
        {queueCount > 1 && <Text style={styles.queueCount}>{queueCount} little moments waiting</Text>}
      </View>
      <ReceiveHeartMotion active={visible&&foreground} receiving={receiving} collectionId={collectionId} presentation={presentation}
        source={source} target={target} clock={clock} onComplete={finish}/>
    </View>
  </Modal>;
}

export const AffectionHub=memo(function AffectionHub({ data, loading, initialInbox = false,receivedAt:received }: {
  data: MajorUpdateBootstrap | null; loading: boolean; initialInbox?: boolean;receivedAt?:number;
}) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const firstClock=useRef(burrowClock()),receivedAt=received??firstClock.current;
  const [now, setNow] = useState(burrowClock());
  const updates=useBurrowAttention(data,undefined,'affection');
  const [inbox, setInbox] = useState(()=>initialInbox&&!!data?.affectionInbox.length);
  const openedInitial = useRef(initialInbox&&!!data?.affectionInbox.length);
  useEffect(() => {
    if (!focused) return;
    const tick = () => { if (AppState.currentState === 'active') setNow(burrowClock()); };
    tick();
    const interval = setInterval(tick, 1000);
    const sub = AppState.addEventListener('change', tick);
    return () => { clearInterval(interval); sub.remove(); };
  }, [focused]);
  useLayoutEffect(() => {
    if (!initialInbox || openedInitial.current || !data?.affectionInbox.length) return;
    openedInitial.current = true;
    if (data.affectionInbox.length) setInbox(true);
  }, [initialInbox, data]);
  const projectedNow = data ? Date.parse(data.serverNow) + Math.max(0, now - receivedAt) : now;
  const dailyUsed = freeAffectionUsedToday(data, projectedNow);
  const tileWidth = Math.min(240, (width - 54) / 2);
  const tileHeight = Math.min(166, Math.max(120, tileWidth * .78));
  function choose(type: AffectionType) {
    if (requirePartner(data)) return;
    if (dailyUsed) return;
    router.push({ pathname: '/(main)/affection-detail', params: { type } } as Href);
  }
  function receive(ids: string[]) {
    receiveBurrowAffectionLocally(ids);
    void runBurrowAction(`receive-affection:${ids.join(',')}`, async() => {
      // Exact membership freezes at the tap. Transport chunks are not a
      // user allowance and cannot acknowledge a later arriving affection.
      for(let i=0;i<ids.length;i+=100)await markAffectionRead(ids.slice(i,i+100));
    }, { silent: true }).then(ok => {
      confirmReceivedAffections(ids,ok);
      if (!ok) {
        void refreshBurrow({ silent: true });
        Alert.alert('Could not receive yet', 'Your connection is having trouble. This affection will appear again so you can retry.');
      }
    });
  }
  if(dailyUsed) return <View style={styles.root}>
    <AffectionLimitScreen hasPlus={data?.hasPlus} unreadCount={updates.affection} onInbox={()=>setInbox(true)}/>
    {data && <ReceiveModal visible={focused&&inbox} messages={groupAffectionInbox(data)} partnerName={data.partner?.display_name ?? 'Your person'}
      onClose={()=>setInbox(false)} onReceive={receive}/>}
  </View>;
  return <View style={styles.root}>
    <AffectionBackground/>
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 30 }]} showsVerticalScrollIndicator={false}>
      <View style={styles.top}><BurrowBackButton onPress={() => router.back()}/>
        {data && updates.affection > 0 && <Pressable accessibilityRole="button" accessibilityLabel={`${updates.affection} unread affection`} onPress={() => setInbox(true)} style={styles.inboxBadge}><UpdateBadge count={updates.affection} exact size={tabUpdateBadgeSize(width)} style={styles.inboxIndicator}/></Pressable>}
      </View>
      <Text style={styles.title}>Send a little love</Text>
      <Text style={styles.subtitle}>What do you want to send to {data?.partner?.display_name ?? 'your person'}?</Text>
      {!data ? <View style={styles.loading}>{loading ? <ActivityIndicator color="#FFF7F1"/> : <Pressable onPress={() => void refreshBurrow()}><Text style={styles.subtitle}>Your burrow could not load. Tap to retry.</Text></Pressable>}</View>
        : <View style={styles.grid}>{order.map(type => <Pressable key={type} accessibilityRole="button" accessibilityLabel={`Send ${AFFECTION_COPY[type].label}`} onPress={() => choose(type)}
          style={({ pressed }) => [styles.tile, { width: tileWidth, height: tileHeight }, pressed && { opacity: .76 }]}>
          <Image source={BURROW_AFFECTION_ICONS[type]} contentFit="contain" style={{ width: tileHeight * .54, height: tileHeight * .54 }}/>
          <Text style={styles.tileLabel}>{AFFECTION_COPY[type].label}</Text>
        </Pressable>)}</View>}
    </ScrollView>
    {data && <ReceiveModal visible={focused&&inbox} messages={groupAffectionInbox(data)} partnerName={data.partner?.display_name ?? 'Your person'} onClose={() => setInbox(false)} onReceive={receive}/>}
  </View>;
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#7A4738' },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20, flexGrow: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 50 },
  inboxBadge: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  inboxIndicator: { position:'relative',top:0,right:0 },
  title: { color: '#FFF8F1', fontSize: 29, fontWeight: '800', marginTop: 24 },
  subtitle: { color: '#FFF3E9', fontSize: 18, lineHeight: 25, marginTop: 9, marginBottom: 22 },
  loading: { minHeight: 250, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'space-between' },
  tile: { backgroundColor: '#FFF8F0', borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 8 },
  tileLabel: { color: '#4F3327', fontSize: 18, fontWeight: '800' },
  scrim: { flex: 1, backgroundColor: '#2516129C', justifyContent: 'center', paddingHorizontal: 24 },
  receiveCard: { backgroundColor: '#FFF9F3', borderRadius: 25, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 25, alignItems: 'center', gap: 14 },
  close: { position: 'absolute', right: 14, top: 9, width: 34, height: 34, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  closeText: { color: '#4C2B22', fontSize: 34, lineHeight: 36 },
  receiveIcon: { width: 125, height: 125 },
  receiveTitle: { color: '#201310', fontSize: 23, lineHeight: 30, fontWeight: '800', textAlign: 'center' },
  receiveSubtitle: { color: '#4C2B22', fontSize: 17, textAlign: 'center' },
  receiveButton: { width: '100%', minHeight: 55, backgroundColor: '#633B32', borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  receiveButtonMotion:{width:'100%',marginTop:8},
  receiveButtonText: { color: '#FFF9F3', fontSize: 20, fontWeight: '800' },
  queueCount: { color: '#9F756C', fontSize: 13 },
});
