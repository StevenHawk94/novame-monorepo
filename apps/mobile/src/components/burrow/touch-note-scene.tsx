import {useEffect,useMemo,useRef,useState} from 'react';
import {Alert,Pressable} from '@/components/ui/feedback-pressable';
import {ActivityIndicator,AppState,StyleSheet,Text,View} from 'react-native';
import {useFrameCallback,useReducedMotion,useSharedValue} from 'react-native-reanimated';
import {useIsFocused,usePreventRemove,useNavigation} from '@react-navigation/native';
import {router,useLocalSearchParams} from 'expo-router';
import {Feather} from '@expo/vector-icons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {rubTouchPoints,type LiveTouchBeat,type TouchEvent} from '@novame/domain';
import {useAppViewport} from '@/lib/app-viewport';
import {useBurrow} from '@/lib/burrow-store';
import {roomSlots} from '@/lib/burrow-presentation';
import {burrowArtForItem} from '@/lib/burrow-art-assets';
import {toyPhotoFor} from '@/lib/burrow-toy-photos';
import {useOwnerPlushieAppearance} from '@/lib/plushie-appearance';
import {createLiveTouchHaptics,touchCapabilities,touchInitialQuality,touchVisualOnly} from '@/lib/touch-note-runtime';
import {localNote,markNote,noteLeft,noteScope,queueNote,syncNotes,useNotes,type Note} from '@/lib/touch-notes';
import {noteBeat,noteClock} from '@/lib/touch-note-clock';
import {LiveTouchHeart} from './live-touch-heart';
import {TOUCH_EFFECT_SLOTS,type TouchAction,type TouchEffects} from './live-touch-motion';
import {PlushieTouchToy} from './plushie-touch-toy';
import {MoodSky,MainHeart,moods} from './touch-note-art';
import {Flying,Arrival} from './touch-note-flying';
import {flightBox,flightContact,makeFlight,type Flight} from '@/lib/touch-note-flight';

export function NoteScene(){
 const {mode,messageId='',mood,pairVersion,source}=useLocalSearchParams<{mode:string;messageId?:string;mood?:string;pairVersion?:string;source?:string}>();
 const n=useNotes(),scope=noteScope(),sender=mode==='record7';
 const row=n.rows.find(r=>r.id===messageId);
 const valid=!!scope&&n.scope===scope&&scope.split(':')[2]===pairVersion;
 const note=useMemo(()=>valid&&row?localNote(messageId):undefined,[valid,row?.id,messageId,scope]);
 const [missing,setMissing]=useState(false);
 useEffect(()=>{let here=true;void syncNotes().then(()=>{if(here)setMissing(true);});return()=>{here=false;};},[messageId]);
 if(!valid||!n.meta||(sender?!moods[Number(mood)]:!note))return <View style={s.center}>
  {!missing?<ActivityIndicator/>:<Pressable onPress={()=>{setMissing(false);void syncNotes().finally(()=>setMissing(true));}}><Text style={s.white}>Touch Note unavailable. Tap to retry.</Text></Pressable>}
  <Pressable onPress={()=>router.back()} style={s.button}><Text>Back</Text></Pressable>
 </View>;
 if(!sender&&note)return <NoteReceiver key={scope+messageId} scope={scope} note={note} id={messageId} autoplay={source==='banner'} date={source==='history'?row?.created:undefined}/>;
 return <Stage key={scope+mood} scope={scope} mood={Number(mood)}/>;
}
function Stage({scope,mood}:{scope:string;mood:number}){
 const n=useNotes(),{data}=useBurrow(false,'plushie'),focused=useIsFocused(),navigation=useNavigation();
 const {width:w,height:h}=useAppViewport(),safe=useSafeAreaInsets(),reduce=useReducedMotion();
 const owner=data?.profile.id;
 const selected=data&&owner?roomSlots(data,owner).couple_doll:undefined;
 const toyId=selected?.stable_id,photo=data&&owner?toyPhotoFor(data.roomPhotos,owner,toyId):undefined;
 const toy=useOwnerPlushieAppearance(burrowArtForItem(selected,'couple_dolls'),owner,toyId,false,focused);
 const composer=useRef<{ticket:string;start:string;photo:string;toy:string}|undefined>(undefined);
 const [budget,setBudget]=useState(noteLeft(n));
 const clock=useMemo(()=>noteClock(budget),[budget]);
 const [running,setRunning]=useState(false),[elapsed,setElapsed]=useState(0),[panel,setPanel]=useState(false);
 const [particles,setParticles]=useState<Flight[]>([]),[pulse,setPulse]=useState(0),[count,setCount]=useState(0);
 const [job,setJob]=useState(''),[fly,setFly]=useState(false),[done,setDone]=useState(false);
 const locked=useRef(false),arrival=useRef(0),seq=useRef(0),rub=useRef(0),beats=useRef<LiveTouchBeat[]>([]);
 const contacts=useRef(new Map<number,{x:number;y:number}>());
 const timers=useRef(new Set<ReturnType<typeof setTimeout>>());
 const tactile=useMemo(createLiveTouchHaptics,[]);
 const [quality,setQuality]=useState<'full'|'standard'>('standard');
 useEffect(()=>{
  let active=true;
  void touchCapabilities().then(c=>{if(active&&!clock.running())setQuality(touchInitialQuality(c,reduce));});
  const warning=AppState.addEventListener('memoryWarning',()=>{active=false;setQuality('standard');});
  return()=>{active=false;warning.remove();};
 },[clock,reduce]);
 const start=useSharedValue(-1),offset=useSharedValue(0);
 const complete=elapsed>=budget,paused=!running&&elapsed>0;
 const canRecord=!!toy&&!!toyId&&!!photo&&!photo.id.startsWith('local-')&&!!n.meta?.enabled;
 function later(fn:()=>void,delay:number){
  const token=setTimeout(()=>{timers.current.delete(token);fn();},Math.max(0,delay));
  timers.current.add(token);
 }
 function effect(b:LiveTouchBeat,point:ReturnType<typeof flightContact>,at?:number){
  if(tactile.custom)tactile.play(b,true,at);
  const prev=rubTouchPoints(rub.current);rub.current+=b[3];
  const amount=b[1]===1?rubTouchPoints(rub.current)-prev:1;
  if(amount)setCount(c=>c+amount);
  if(reduce||!toy)return;
  // Rub turns give immediate visual feedback even between scoring thresholds.
  const p=makeFlight(seq.current++,b[1],point,flightBox(toy,size,toyTop,targetY));
  const {duration}=p;
  arrival.current=Math.max(arrival.current,performance.now()+duration);
  setParticles(ps=>[...ps.slice(-59),p]);
  later(()=>{setParticles(ps=>ps.filter(x=>x.i!==p.i));setPulse(x=>x+1);},duration);
 }
 function pause(){
  if(!clock.running())return;
  const t=clock.pause(performance.now());
  contacts.current.clear();
  start.value=-1;offset.value=t;setElapsed(t);setRunning(false);setPanel(false);tactile.stop();
 }
 function begin(){
  if(locked.current||!focused||AppState.currentState!=='active'||scope!==noteScope()||clock.running())return;
  if(!canRecord||!budget||complete||!n.meta)return;
  if(!composer.current){
   if(Date.now()+n.delta>=Date.parse(n.meta.reset)){void syncNotes();return;}
   composer.current={toy:toyId!,photo:photo!.id,ticket:n.meta.ticket,start:new Date(Date.now()+n.delta).toISOString()};
  }
  tactile.prepare();setPanel(false);clock.resume(performance.now());setRunning(true);
 }
 // Timer and flying hearts re-render frequently. Keep the UI-thread gesture
 // and frame callback registered while forwarding to the latest recording.
 const handleInput=useRef(input);
 handleInput.current=input;
 const recordInput=useMemo(()=>(events:TouchEvent[],at?:number)=>handleInput.current(events,at),[]);
 function input(events:TouchEvent[],requestedAt?:number){
  if(locked.current||!focused||scope!==noteScope()||AppState.currentState!=='active')return;
  if(!clock.running()&&events.some(e=>[0,4,5].includes(e[1])))begin();
  if(!clock.running())return;
  const now=clock.elapsed(performance.now()),lag=requestedAt?Math.max(0,Date.now()-requestedAt):0;
  for(const ev of events){
   const t=Math.max(beats.current.at(-1)?.[0]??0,now-lag-(events[events.length-1][0]-ev[0]));
   const point=flightContact(contacts.current,ev);
   const beat=noteBeat(ev,Math.round(t));
   if(!beat||beats.current.length>=64000)continue;
   beats.current.push(beat);effect(beat,point,requestedAt);
  }
 }
 useEffect(()=>{
  if(!composer.current&&!running)setBudget(noteLeft(n));
 },[n,running]);
 useEffect(()=>{
  tactile.prepare();
  const sub=AppState.addEventListener('change',v=>{if(v!=='active')pause();});
  if(!focused)pause();
  return()=>{sub.remove();tactile.stop();};
 },[focused,clock,tactile]);
 useEffect(()=>()=>{for(const t of timers.current)clearTimeout(t);},[]);
 useEffect(()=>{
  if(!running)return;
  let timer:ReturnType<typeof setTimeout>;
  const tick=()=>{
   if(!clock.running())return;
   if(!focused||AppState.currentState!=='active'||scope!==noteScope()){pause();return;}
   const t=clock.elapsed(performance.now());
   if(t>=budget){pause();return;}
   timer=setTimeout(tick,Math.max(1,Math.min(budget-t,250)));
  };
  tick();return()=>clearTimeout(timer);
 },[running,clock,focused,budget,scope]);
 usePreventRemove(!job&&(running||!!elapsed),({data:leave})=>{
  pause();Alert.alert('Discard Touch Note?','Your sending time won’t be used.',[
   {text:'Continue',style:'cancel'},{text:'Discard',style:'destructive',onPress:()=>navigation.dispatch(leave.action)}
  ]);
 });
 function send(){
  if(!composer.current||!paused||locked.current||!beats.current.length)return;
  locked.current=true;
  try{
   const ms=Math.max(elapsed,beats.current.at(-1)![0],1);
   setJob(queueNote({...composer.current,note:{mood,ms,beats:beats.current.slice()}},scope));
  }catch{locked.current=false;Alert.alert('Couldn’t save this Touch Note','Check your device storage and try again.');return;}
  setPanel(false);later(()=>{setFly(true);later(()=>setDone(true),reduce?150:1250);},arrival.current-performance.now());
 }
 const size=Math.min(w*.94,h*.385,430),heart=Math.min(w*.26,h*.142,152),top=Math.max(h*.04,safe.top),bottom=Math.max(h*.065,safe.bottom+8);
 const toyTop=h*.4,targetY=h*.19+heart*.45;
 const total=n.meta?.plus?1000:60,left=Math.ceil(Math.max(0,budget-elapsed)/1000);
 const failed=n.failed.some(x=>x.id===job);
 const title=paused&&beats.current.length?'Tap heart to send':running?'Recording touches':'Tap to start';
 return <View style={{flex:1,backgroundColor:moods[mood].colors[2]}}>
  <MoodSky mood={mood}/>
  <View style={StyleSheet.absoluteFill} pointerEvents={job?'none':'auto'}>

   <View style={{position:'absolute',top:toyTop,width:w,height:h*.6,alignItems:'center'}} pointerEvents={complete?'none':'box-none'}>
    {toy&&<PlushieTouchToy asset={toy} photo={photo} scope={scope} size={size} recording={canRecord} heartMode="touch" suppressTouchParticles quality={quality}
     inputStart={start} inputOffset={offset} inputDuration={budget} onInput={recordInput} customTouchHaptics={tactile.custom}
     containerStyle={{width:w,height:h*.6,alignItems:'center'}} actionsStyle={{position:'absolute',top:h*.6-bottom-78,width:w*.88}}/>}
   </View>
   <Pressable accessibilityRole="button" accessibilityLabel="Send Touch Note" disabled={!paused||!beats.current.length}
    onPress={send}
    style={{position:'absolute',top:h*.19,left:(w-heart)/2}}>
    <MainHeart mood={mood} size={heart} label={String(count)} pulse={pulse} fly={fly}/>
   </Pressable>
   <View pointerEvents="none" style={{position:'absolute',left:w/2,top:targetY}}>
    {!reduce&&<Arrival pulse={pulse} size={heart}/>}
    {!reduce&&particles.map(p=><Flying key={p.i} flight={p} mood={mood} width={w}/>)}
   </View>
   <View style={{position:'absolute',left:w*.05,right:w*.05,top,flexDirection:'row',alignItems:'center'}}>
    <Pressable accessibilityLabel="Back" style={s.headerSide} onPress={()=>router.back()}><Feather name="chevron-left" color="#fff" size={30}/></Pressable>
    <Text numberOfLines={1} adjustsFontSizeToFit style={[s.white,{flex:1,fontSize:19}]}>{title}</Text>
    <Pressable style={[s.headerSide,running?s.pause:s.clock]} hitSlop={6} accessibilityLabel={running?'Pause':'Remaining sending time'} onPress={()=>running?pause():setPanel(!panel)}>
     {running?<Text style={{color:'#55213b',fontWeight:'800'}}>Pause</Text>:<Feather name="clock" color="white" size={24}/>}
    </Pressable>
   </View>
   {panel&&<Pressable accessibilityLabel="Close sending time" style={[StyleSheet.absoluteFill,{top:top+48}]} onPress={()=>setPanel(false)}/>}
   {panel&&<View style={[s.panel,{top:top+54,right:w*.05}]}>
    <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
     <Text style={[s.white,{textAlign:'left',fontSize:14,flexShrink:1}]}>Sending time</Text>
     <Text style={{fontSize:11,fontWeight:'900',color:'#3e2244',backgroundColor:n.meta?.plus?'#ffdc82':'#ffe2ec',paddingHorizontal:7,paddingVertical:2,borderRadius:7,overflow:'hidden'}}>{n.meta?.plus?'PLUS':'FREE'}</Text>
    </View><Text style={{color:'#ffe2ec',marginVertical:7,fontWeight:'800',fontSize:21}}>{left}s<Text style={{fontWeight:'500',fontSize:12,color:'#e1c8de'}}> of {total}s left</Text></Text>
    <View style={{height:7,overflow:'hidden',borderRadius:6,backgroundColor:'#725472'}}><View style={{height:7,backgroundColor:'#ff9ac3',width:`${left/total*100}%`}}/></View>
   </View>}
  </View>
  {done&&<View style={[StyleSheet.absoluteFill,s.center,{backgroundColor:'#160b2099'}]}>
   <View style={[s.panel,{width:'82%',maxWidth:340,padding:24,paddingTop:30,borderRadius:24,borderColor:'#976788',gap:16,alignItems:'center'}]}>
    <Text style={[s.white,{fontSize:23}]}>{failed?'Touch Note Not Sent':'Touch Note Sent'}</Text>
    <Text style={[s.white,{fontWeight:'500',lineHeight:22}]}>{failed?'Open Touch Note to try again.':'Your partner can feel your touch on their device.'}</Text>
    <Pressable style={s.button} onPress={()=>router.back()}><Text style={s.dark}>Done</Text></Pressable>
   </View>
  </View>}
 </View>;
}
const s=StyleSheet.create({
 white:{color:'#fff6ee',textAlign:'center',fontWeight:'800',fontSize:16},
 dark:{fontSize:17,color:'#5b3038',fontWeight:'800'},
 center:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#321931',gap:20},
 button:{backgroundColor:'#fff2dc',alignItems:'center',justifyContent:'center',height:54,borderRadius:18,width:195},
 headerSide:{width:58,height:44,justifyContent:'center',alignItems:'flex-start'},
 // Both icon centers sit 15 points from the outer edge (30pt back, 24pt clock).
 clock:{alignItems:'flex-end',paddingRight:3},
 pause:{alignItems:'center',height:38,borderRadius:22,backgroundColor:'#ffe2ee'},
 panel:{position:'absolute',width:215,borderRadius:20,backgroundColor:'#3e2244',padding:17,borderColor:'#ffffff30',borderWidth:1}
});

function NoteReceiver({scope,note,id,date,autoplay}:{
 scope:string;note:Note;id:string;date?:string;autoplay:boolean;
}){
 const {data}=useBurrow(false,'plushie'),focused=useIsFocused();
 const {width,height}=useAppViewport(),safe=useSafeAreaInsets(),reduced=useReducedMotion();
 const size=Math.min(width,height*.83,640),{mood,ms,beats}=note;
 const clock=useMemo(()=>noteClock(ms),[ms]),tactile=useMemo(createLiveTouchHaptics,[]);
 const cursor=useRef(0),leaving=useRef(false),started=useRef(false),vibrate=useRef(false);
 const [laidOut,setLaidOut]=useState(false);
 const [action,setAction]=useState<TouchAction|null>(null),[phase,setPhase]=useState<'ready'|'playing'|'paused'|'done'>('ready');
 const effects=useSharedValue<TouchEffects>({count:0,slots:Array(TOUCH_EFFECT_SLOTS).fill(null)});
 const time=useSharedValue(0),until=useSharedValue(0),animating=useSharedValue(false);
 // Keep the visual clock independent of the clip length so even a final tap
 // at the very end gets both waves. Freeze this clock on interruption.
 useFrameCallback(frame=>{
  if(animating.value&&time.value<until.value){
   time.value+=Math.min(frame.timeSincePreviousFrame??0,50);
  }
 });
 function pause(){
  animating.value=false;tactile.stop();
  if(clock.running()){
   const elapsed=clock.pause(performance.now());
   if(!leaving.current)setPhase(elapsed>=ms?'done':'paused');
  }
  if(clock.elapsed(performance.now())>=ms)time.value=until.value;
 }
 function play(){
  if(leaving.current||!focused||scope!==noteScope()||AppState.currentState!=='active'||clock.running())return;
  if(!started.current){
   try{markNote(id);}catch{Alert.alert('Couldn’t save playback progress','Check your device storage and try again.');return;}
   started.current=true;
  }
  if(phase==='done'){
   clock.rewind();cursor.current=0;setAction(null);tactile.stop();
   effects.value={count:0,slots:Array(TOUCH_EFFECT_SLOTS).fill(null)};
  }
  tactile.prepare();clock.resume(performance.now());animating.value=true;setPhase('playing');
 }
 useEffect(()=>{
  // Let the native heart surface mount before the first action and haptic.
  if(!laidOut)return;
  let live=true,frame:number|undefined;
  if(!focused)pause();
  else void touchCapabilities().then(c=>{
   if(!live)return;
   vibrate.current=!touchVisualOnly(c)&&c?.systemHaptics!=='disabled';
   if(autoplay&&!started.current)frame=requestAnimationFrame(()=>{if(live&&!started.current)play();});
  });
  const app=AppState.addEventListener('change',state=>{if(state!=='active')pause();});
  return()=>{live=false;if(frame!==undefined)cancelAnimationFrame(frame);app.remove();animating.value=false;tactile.stop();};
 },[laidOut,focused,autoplay,clock,tactile,animating]);
 useEffect(()=>{
  if(!focused||phase!=='playing')return;
  let timer:ReturnType<typeof setTimeout>;
  function tick(){
   if(!clock.running())return;
   if(scope!==noteScope()||AppState.currentState!=='active'){pause();return;}
   const t=clock.elapsed(performance.now());
   const first=cursor.current;
   while(cursor.current<beats.length&&beats[cursor.current][0]<=t){
    const beat=beats[cursor.current++],action=beat[1];
    effects.modify(current=>{
     'worklet';
     const at=time.value;
     until.value=at+920;
     current.slots[current.count%TOUCH_EFFECT_SLOTS]={action,at};
     current.count++;
     return current;
    },true);
    if(vibrate.current)tactile.play(beat);
   }
   if(cursor.current>first)setAction(beats[cursor.current-1][1]);
   if(t>=ms){clock.pause(performance.now());setPhase('done');return;}
   timer=setTimeout(tick,Math.max(1,Math.min(250,(beats[cursor.current]?.[0]??ms)-t)));
  }
  tick();return()=>clearTimeout(timer);
 },[phase,focused,scope,clock,ms,beats,tactile,effects,time,until]);
 useEffect(()=>{
  if(phase!=='done')return;
  const tail=setTimeout(()=>{tactile.stop();setAction(null);},920);
  return()=>clearTimeout(tail);
 },[phase,tactile]);
 return <View style={{flex:1,backgroundColor:moods[mood].colors[2]}}>
  <MoodSky mood={mood}/>
  <LiveTouchHeart width={size} mood={mood} glow={moods[mood].edge} action={action} time={time} effects={effects} reduced={reduced}
   onLayout={laidOut?undefined:()=>setLaidOut(true)}/>
  <View style={{position:'absolute',left:width*.05,right:width*.05,top:Math.max(height*.04,safe.top),flexDirection:'row',alignItems:'center'}}>
   <Pressable accessibilityLabel="Back" style={{width:58,height:44,justifyContent:'center'}} onPress={()=>{leaving.current=true;pause();router.back();}}><Feather name="chevron-left" color="#fff" size={30}/></Pressable>
   <Text numberOfLines={1} adjustsFontSizeToFit style={[s.white,{flex:1,fontSize:19,marginRight:58}]}>Touch From {data?.partner?.display_name||'your partner'}</Text>
  </View>
  <View style={{position:'absolute',bottom:Math.max(height*.065,safe.bottom+8),alignSelf:'center',alignItems:'center',gap:12}}>
   {date&&<Text style={s.white}>{new Date(date).toLocaleDateString()}</Text>}
   {laidOut&&phase!=='playing'&&<Pressable accessibilityRole="button" style={s.button} onPress={play}>
    <Text style={s.dark}>{phase==='done'?'Replay':phase==='paused'?'Resume':'Play'}</Text>
   </Pressable>}
  </View>
 </View>;
}
