import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Animated,AppState,Text,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useReducedMotion} from 'react-native-reanimated';
import {router} from 'expo-router';
import {Pressable} from '@/components/ui/feedback-pressable';
import {useBurrowSelector} from '@/lib/burrow-store';
import {noteScope,noteSnapshot,subscribeNoteArrival,useNotes} from '@/lib/touch-notes';
import {touchBannerStyles as styles} from './live-touch-banner';
import {TouchNoteIcon} from './touch-note-ui';

export function TouchNoteBanner({scope}:{scope:string}){
 const [queue,setQueue]=useState<string[]>([]);
 const notes=useNotes();
 useLayoutEffect(()=>{
  let since=Date.now();
  const sub=AppState.addEventListener('change',status=>{
   if(status==='active')since=Date.now();
   else setQueue([]);
  });
  const unsubscribe=subscribeNoteArrival(row=>{
   const n=noteSnapshot();
   if(n.scope!==scope||scope!==noteScope()||AppState.currentState!=='active')return;
   // Server timestamps are authoritative. Restored history and deliveries
   // from before this foreground session stay in the inbox only.
   if(Date.parse(row.created)-n.delta<since)return;
   setQueue(q=>[...q,row.id]);
  });
  return()=>{unsubscribe();sub.remove();};
 },[scope]);
 const id=queue[0],ready=!!id&&notes.scope===scope&&scope===noteScope()&&notes.rows.some(r=>r.id===id&&!r.seen);
 const dismiss=()=>setQueue(q=>q.filter(x=>x!==id));
 useEffect(()=>{if(id&&!ready)dismiss();},[ready,id]);
 return id&&ready?<NoteArrival key={id} id={id} scope={scope} dismiss={dismiss}/>:null;
}

function NoteArrival({id,scope,dismiss}:{id:string;scope:string;dismiss:()=>void}){
 const name=useBurrowSelector(s=>s.data?.partner?.display_name?.trim()||'your partner');
 const {top}=useSafeAreaInsets(),reduce=useReducedMotion();
 const [progress]=useState(()=>new Animated.Value(0));
 const closed=useRef(false);
 useEffect(()=>{
  closed.current=false;
  const timer=setTimeout(()=>{
   closed.current=true;
   Animated.timing(progress,{toValue:1,duration:reduce?100:240,useNativeDriver:true})
    .start(({finished})=>{if(finished)dismiss();});
  },5000);
  return()=>{closed.current=true;clearTimeout(timer);progress.stopAnimation();};
 },[progress,id]);
 function play(){
  const n=noteSnapshot();
  if(closed.current||AppState.currentState!=='active'||scope!==noteScope()||n.scope!==scope||
   !n.rows.some(r=>r.id===id&&!r.seen))return;
  closed.current=true;
  dismiss();
  router.push({pathname:'/(main)/plushie-touch',params:{
   mode:'note7',messageId:id,pairVersion:scope.split(':')[2],source:'banner',
  }});
 }
 return <Animated.View pointerEvents="box-none" style={[styles.position,{top:top+8,
  opacity:progress.interpolate({inputRange:[0,1],outputRange:[1,0]}),
  transform:[{translateY:progress.interpolate({inputRange:[0,1],outputRange:[0,reduce?0:-top-150]})}],
 }]}>
  <View style={styles.banner}>
   <TouchNoteIcon size={50}/>
   <Text accessibilityLiveRegion="polite" style={styles.copy}>{`You received some touches from ${name}.`}</Text>
   <Pressable accessibilityRole="button" accessibilityLabel="Play Touch Note" hitSlop={5} style={styles.button} onPress={play}>
    <Text style={styles.buttonText}>Play</Text>
   </Pressable>
  </View>
 </Animated.View>;
}
