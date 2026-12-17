import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ActivityIndicator,Animated,AppState,Platform,ScrollView,Text,View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {router} from 'expo-router';
import {isLoaded} from 'expo-font';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useAppViewport} from '@/lib/app-viewport';
import {Alert,Pressable} from '@/components/ui/feedback-pressable';
import {UserAvatar} from '@/components/ui/user-avatar';
import {useBurrowSelector} from '@/lib/burrow-store';
import {getInteractionPreferences} from '@/lib/interaction-preferences';
import {privateAudioFocused} from '@/lib/burrow-audio-focus';
import {createAudioPlayer,setAudioModeAsync} from 'expo-audio';
import {FOREGROUND_AUDIO_MODE} from '@/lib/foreground-audio-mode';
import {answerPress,drainPress,enterPress,historyPress,nudgePress,pendingPressVote,pressChoice,pressHours,pressQuotaRemaining,pressRemaining,pressScreenPhase,pressUnread,readPress,refreshPress,retryPress,seePress,selectPress,startPress,usePressPair,usePressState,visiblePressRound,type PressPhase} from '@/lib/press-pass';
import {PRESS_PASS_FONT as face,preparePressFont} from '@/lib/press-pass-font';
import {ChoiceMark,Chevron,QuestionDetail,PressStage,PressCopy as Copy,PressButton as Button,PressHeader,PressStart,PressPlaying,PressPersonal,PressStatus,pressColors,pressPresentationStyles as s} from './press-pass-presentation';
const {ink,paper,green,pass}=pressColors;
function HistoryOverview({summary}:{summary:NonNullable<NonNullable<ReturnType<typeof readPress>>['historySummary']>}){
 const profile=useBurrowSelector(s=>s.data?.profile),partner=useBurrowSelector(s=>s.data?.partner);
 return <View style={[s.card,{paddingHorizontal:0,paddingVertical:12,backgroundColor:paper,flexDirection:'row',borderRadius:18}]}>
  {[profile,partner].map((p,i)=><View key={i} style={{flex:1,minWidth:0,alignItems:'center',gap:6,paddingHorizontal:6}}>
   <UserAvatar userId={p?.id} name={i?summary.partnerName:summary.ownName} avatarUrl={p?.avatar_url} isDefaultAvatar={p?.is_default_avatar} size={66}/>
   <View style={{backgroundColor:'#70442f',borderRadius:7,paddingHorizontal:12,paddingVertical:3,maxWidth:'100%'}}><Copy size={15} lines={1} color={paper}>{i?summary.partnerName:summary.ownName}</Copy></View>
   <View style={{flexDirection:'row',flexWrap:'wrap',width:'100%',justifyContent:'center',columnGap:8,rowGap:2}}>
    <Copy size={14} color={green}>{i?summary.partnerPress:summary.minePress} Pressed</Copy>
    <Copy size={14} color={pass}>{i?summary.partnerPass:summary.minePass} Passed</Copy>
   </View>
  </View>)}
  <View style={{position:'absolute',left:'50%',top:12,bottom:12,width:1,backgroundColor:'#885d45'}}/>
 </View>;
}
const historyCell={width:'19%',alignItems:'center'} as const;
const historyRow={flexDirection:'row',alignItems:'center',paddingHorizontal:10} as const;
export function PressPassScreen(){
 const pair=usePressPair(),state=usePressState(),focused=useIsFocused(),insets=useSafeAreaInsets(),{height,width,fontScale}=useAppViewport();
 const [requestedPhase,setPhase]=useState<PressPhase>('start'),[seconds,setSeconds]=useState(10),[font,setFont]=useState(isLoaded(face)),[now,setNow]=useState(Date.now()),[expanded,setExpanded]=useState<string|null>(null),[notice,setNotice]=useState('');
 const historyReturn=useRef<'start'|'status'>('start');
 const depth=useRef(new Animated.Value(0)).current;
 const deadline=useRef(0),activeId=useRef<string|null>(null),voting=useRef(false),audio=useRef<ReturnType<typeof createAudioPlayer>|null>(null);
 const round=(requestedPhase==='playing'||requestedPhase==='personal')&&activeId.current?state?.rounds[activeId.current]??null:visiblePressRound(state),vote=round?(round.mine??(state?pendingPressVote(state,round.id):undefined)):undefined;
 const phase=pressScreenPhase(requestedPhase,vote);
 const emptyHistory=phase==='history'&&!state?.history.length;
 const android=Platform?.OS==='android';
 const [scrollHeight,setScrollHeight]=useState(0);
 const viewportHeight=(android&&scrollHeight||height-insets.top)-insets.bottom;
 const stageHeight=emptyHistory?viewportHeight:Math.max(520,viewportHeight)*Math.max(1,fontScale/1.2);
 const partnerName=useBurrowSelector(s=>s.data?.partner?.display_name??'your partner');
 useEffect(()=>{let live=true;void preparePressFont().then(()=>{if(live)setFont(true);}).catch(()=>{if(live)setFont(true);});return()=>{live=false;};},[]);
 useLayoutEffect(()=>{deadline.current=0;activeId.current=null;setPhase('start');setNotice('');},[state?.scope]);
 useEffect(()=>{if(!focused){deadline.current=0;setPhase(p=>p==='playing'?'start':p);return;}void refreshPress();void drainPress();try{enterPress();}catch{}},[focused,pair]);
 useEffect(()=>{if(focused)try{enterPress(false);}catch{}},[focused,state?.plan?.day]);
 useEffect(()=>{
  if(!focused)return;const sub=AppState.addEventListener('change',value=>{if(value!=='active'){deadline.current=0;audio.current?.pause();setPhase(p=>p==='playing'?'start':p);}else{setNow(Date.now());void refreshPress();}});
  return()=>{sub.remove();deadline.current=0;audio.current?.pause();};
 },[focused]);
 useEffect(()=>{if(!focused||!state?.plan)return;const delay=Date.parse(state.plan.resetAt)-Date.now()-state.offset;if(delay<=0)return;const timer=setTimeout(()=>setNow(Date.now()),Math.min(Math.max(100,delay%3600000),3600000));return()=>clearTimeout(timer);},[focused,state?.plan?.resetAt,state?.offset,now]);
 useEffect(()=>{
  if(!focused||!font)return;let cancelled=false;
  void setAudioModeAsync(FOREGROUND_AUDIO_MODE).then(()=>{if(!cancelled)audio.current=createAudioPlayer(require('../../../assets/sound-effect/press-pass-tick.wav'),{keepAudioSessionActive:false});}).catch(()=>{});
  return()=>{cancelled=true;audio.current?.remove();audio.current=null;};
 },[focused,font]);
 const submit=(choice:boolean)=>{
  const id=activeId.current;if(!id||voting.current||!deadline.current||!focused||AppState.currentState!=='active')return;
  choice=pressChoice(choice,deadline.current,performance.now());voting.current=true;deadline.current=0;audio.current?.pause();
  try{if(answerPress(id,choice)){setPhase('personal');void refreshPress();}else{setPhase('status');}}
  catch{setPhase('start');Alert.alert('Please try again','Your choice could not be completed.');}finally{voting.current=false;}
 };
 useEffect(()=>{
  if(!focused||phase!=='playing')return;
  let previous=11;const tick=()=>{if(AppState.currentState!=='active'||!deadline.current)return;const remaining=pressRemaining(deadline.current,performance.now());setSeconds(remaining);
   if(remaining===0){submit(false);return;}
   if(remaining!==previous){previous=remaining;const player=audio.current;if(player?.isLoaded&&getInteractionPreferences().sound&&!privateAudioFocused()){const at=performance.now();void player.seekTo(0).then(()=>{if(deadline.current&&performance.now()-at<100&&AppState.currentState==='active'&&getInteractionPreferences().sound&&!privateAudioFocused())player.play();}).catch(()=>{});}}
  };tick();const timer=setInterval(tick,100);return()=>clearInterval(timer);
 },[focused,phase]);
 useEffect(()=>{if(phase==='status'&&round?.complete&&focused&&AppState.currentState==='active'){try{seePress(round.id);}catch{}}},[phase,round?.id,round?.complete,focused]);
 const begin=(id:string)=>{if(deadline.current||!focused)return;try{if(startPress(id)){activeId.current=id;deadline.current=performance.now()+10000;setSeconds(10);depth.setValue(0);setNotice('');setPhase('playing');}else{void refreshPress();setNotice('This question isn’t available yet. Please try again.');}}catch{Alert.alert('Please try again','This question could not be opened.');}};
 const back=()=>{deadline.current=0;audio.current?.pause();if(phase==='history'){setPhase(historyReturn.current);return;}router.back();};
 const openHistory=()=>{if(phase!=='history')historyReturn.current=phase==='status'?'status':'start';setPhase('history');void historyPress().catch(()=>{});};
 const quotaRemaining=pressQuotaRemaining(state?.plan??null,round);
 const next=state?.plan?.round;
 const availableNext=round?.complete&&next&&next.id!==round.id&&!next.complete&&next.mine===null&&!!state?.plan?.ticket;
 const continueNext=()=>{
  const current=readPress();
  if(!availableNext||!next||current?.plan?.round?.id!==next.id||current.scope!==state?.scope)return;
  const unreadResult=pressUnread(current).find(r=>r.id!==round?.id);
  if(unreadResult){selectPress(unreadResult.id);return;}
  begin(next.id);
 };
 const unread=pressUnread(state).filter(r=>r.id!==round?.id);
 const footer=<View style={{gap:7,alignItems:'center'}}>
  {unread.length?<Button label="View next result" onPress={()=>selectPress(unread[0].id)}/>:availableNext||quotaRemaining?<Button label="Next Question" disabled={!availableNext} onPress={continueNext}/>:state?.plan?.limit===1?<Button label="Join Plus" onPress={()=>router.push('/(main)/(modals)/subscription-paywall')}/>:<Button label="Next Question" disabled onPress={()=>{}}/>}
  {!availableNext&&!quotaRemaining&&state?.plan&&<Copy size={12} lines={2}>Next question available in {pressHours(state.plan.resetAt,now+state.offset)}{state.plan.limit===1?' or join PLUS to play more.':''}</Copy>}
 </View>;
 const [sent,setSent]=useState('');
 const nudgeKey=JSON.stringify([state?.scope,round?.id,state?.plan?.day]);
 const [sending,setSending]=useState('');
 useEffect(()=>{
  if(!sending)return;
  const timer=setTimeout(()=>setSending(''),1000);
  return()=>clearTimeout(timer);
 },[sending]);
 const pendingNudge=state?.jobs.some(j=>j.action==='nudge'&&j.id===round?.id);
 const rejectedNudge=state?.rejectedJobs?.some(j=>j.action==='nudge'&&j.id===round?.id);
 const nudged=pendingNudge||(sent===nudgeKey&&!rejectedNudge);
 const spinning=sending===nudgeKey&&!rejectedNudge;
 const nudgeLabel=spinning?'Sending nudge':nudged?'Nudge Sent':`Nudge ${partnerName}`;
 const nudge=<Pressable accessibilityRole="button" accessibilityLabel={nudgeLabel}
  accessibilityState={{busy:spinning,disabled:!!nudged||!!rejectedNudge||vote==null}} disabled={!!nudged||!!rejectedNudge||vote==null} onPress={()=>{
   if(!round||nudged)return;
   try{if(nudgePress(round.id)){setSending(nudgeKey);setSent(nudgeKey);setNotice('');}
    else void refreshPress();
   }catch{setNotice('Couldn’t send a reminder yet. Please try again.');}
  }} style={{backgroundColor:'#fff7e5',borderRadius:10,padding:8,alignItems:'center',...(android?{minHeight:48,justifyContent:'center'}:{})}}>
  {android?<Text numberOfLines={1} ellipsizeMode="tail" style={{fontFamily:face,fontSize:16,color:ink,opacity:spinning?0:1}}>{nudgeLabel}</Text>
   :<Copy size={15} lines={1} style={{opacity:spinning?0:1}}>{nudgeLabel}</Copy>}
  {spinning&&<ActivityIndicator pointerEvents="none" color={ink} size="small" style={{position:'absolute',top:0,bottom:0,left:0,right:0}}/>}
 </Pressable>;
 const status=(animate=true,hideOwnLabel=false)=>round?<PressStatus round={round} pending={vote??undefined} nudge={nudge} footer={footer} animate={animate} hideOwnLabel={hideOwnLabel}/>:null;
 return <View style={{flex:1,backgroundColor:paper,paddingTop:insets.top}}>
  <ScrollView bounces={false} onLayout={android?e=>setScrollHeight(e.nativeEvent.layout.height):undefined}
   scrollEnabled={phase==='history'||stageHeight>viewportHeight} contentContainerStyle={{flexGrow:1,paddingBottom:android?insets.bottom:0}}>
  <PressStage width={width} height={stageHeight} bottomBleed={android?insets.bottom:0} fontScale={fontScale}>
   {emptyHistory?<View style={{flex:1,justifyContent:'center',paddingHorizontal:width*.06,paddingBottom:viewportHeight*.05}}>
    <Copy size={21} lines={2}>{'Your completed rounds will\nappear here.'}</Copy>
   </View>:phase==='history'?<ScrollView bounces={false} style={{marginTop:52}} contentContainerStyle={{paddingTop:10,paddingHorizontal:width*.06,paddingBottom:24,gap:8}}>
    {state?.historySummary&&<HistoryOverview summary={state.historySummary}/>}
    <View style={[s.row,{marginTop:9}]}><Copy size={24} color="#391e12" lines={1}>Past rounds</Copy>{state?.historySummary&&<Copy size={15} color="#704630" lines={1}>{state.historySummary.total} {state.historySummary.total===1?'round':'rounds'}</Copy>}</View>
    <View style={[historyRow,{marginHorizontal:3}]}><View style={{flex:1}}/>{['You',partnerName].map((name,i)=><View key={i} style={historyCell}><Copy lines={1} size={15} color="#704630">{name}</Copy></View>)}<View style={{width:'11%'}}/></View>
    {state?.history.map(r=><View key={r.id} style={[s.card,{borderRadius:15,padding:0}]}>
     <Pressable accessibilityRole="button" accessibilityState={{expanded:expanded===r.id}} accessibilityLabel={`Round ${r.seq}: ${r.question.title}`} accessibilityValue={{text:`You ${r.mine?'pressed':'passed'}, ${partnerName} ${r.partner?'pressed':'passed'}`}} onPress={()=>setExpanded(expanded===r.id?null:r.id)} style={[historyRow,{minHeight:46,paddingVertical:8}]}>
      <View style={{flex:1,paddingLeft:3}}><Copy size={15} style={{textAlign:'left'}}>{r.question.title}</Copy></View>
      {[r.mine,r.partner].map((vote,i)=><View key={i} style={historyCell}><ChoiceMark history vote={vote} size={24}/></View>)}
      <View style={{width:'11%',alignItems:'center'}}><Chevron open={expanded===r.id}/></View>
     </Pressable>
     {expanded===r.id&&<View style={{paddingHorizontal:13}}><QuestionDetail round={r}/></View>}
    </View>)}
    {state?.historyBefore&&<Button label="More rounds" onPress={()=>void historyPress(true).catch(()=>setNotice('Could not load older rounds. Please try again.'))}/>}
   </ScrollView>:!pair?<View style={{flex:1,justifyContent:'center',padding:28}}><Copy>Pair up to play Press or Pass.</Copy></View>:phase==='personal'&&round&&vote!==undefined&&vote!==null?<PressPersonal key={round.id} round={round} vote={vote} seconds={seconds} depth={depth} result={status(false,true)} onDone={()=>{selectPress(round.id);setPhase('status');}}/>:phase==='playing'&&round?<PressPlaying round={round} seconds={seconds} depth={depth} onPress={()=>submit(true)}/>:phase==='status'&&round?status():<>
    <PressStart onStart={()=>{if(round)begin(round.id);}} disabled={!round||!font}/>
    {!round&&<Pressable onPress={()=>void refreshPress()} style={{position:'absolute',bottom:8,left:24,right:24}}><Copy size={15}>Try again</Copy></Pressable>}
   </>}
   <PressHeader back={back} history={openHistory} historyPage={phase==='history'} disabled={phase==='playing'||phase==='personal'||(phase==='start'&&!!pair&&!state?.history.length&&!state?.historySummary?.total)}/>
  </PressStage>
  </ScrollView>
  {!!notice&&<Pressable accessibilityRole="button" accessibilityLabel="Dismiss notice" onPress={()=>setNotice('')} style={{position:'absolute',top:insets.top+48,left:22,right:22,backgroundColor:paper,padding:10,borderWidth:1,borderColor:'#cdbda6',borderRadius:12}}><Copy size={16}>{notice}</Copy></Pressable>}
  {round&&state?.rejected[round.id]&&<View style={{padding:12,backgroundColor:paper}}><Button label="Try again" onPress={()=>{try{retryPress(round.id);}catch{setNotice('Please try again.');}}}/></View>}
 </View>;
}
