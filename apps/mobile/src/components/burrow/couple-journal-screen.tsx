import {useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {afterUiSettles} from '@/lib/ui-idle';
import { AppState, BackHandler, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '@/components/ui/feedback-pressable';
import {router} from 'expo-router';
import {useIsFocused} from '@react-navigation/native';
import {Feather} from '@expo/vector-icons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useAppViewport} from '@/lib/app-viewport';
import {useBurrowSelector} from '@/lib/burrow-store';
import {usePartnerEntryGate} from '@/lib/use-partner-entry-gate';
import {usePageBackGesture} from '@/lib/use-page-back-gesture';
import {keepBurrowTextDraft,readBurrowTextDraft,rebaseBurrowTextDraft} from '@/lib/burrow-text-drafts';
import {acknowledgeJournal,cacheCoupleJournal,cachedCoupleJournal,configureJournal,discardRejectedJournal,enqueueJournal,
  fetchCoupleJournal,fetchCoupleJournalPage,journalJobs,localCoupleJournal,coupleJournalDisplayVersion,rememberCoupleJournalRead,subscribeCoupleJournalCache,
  type CoupleJournalAnswer,type CoupleJournalPage} from '@/lib/couple-journal';
import {localJournalPageId} from '@/lib/couple-journal-questions';
import {dismissJournalHistoryReminder,hasJournalHistoryReminder,journalRenderedAttentionIds,markBurrowUpdatesSeen,subscribeAttention,
  attentionRevision,unreadBurrowUpdateIds} from '@/lib/burrow-attention';
import {notificationContentVersion} from '@/lib/notification-content-version';
import {sessionEpoch,sessionUserId} from '@/lib/session-lifecycle';
import {showBurrowToast} from '@/lib/burrow-toast';
import {ROOM_TITLE_STYLE} from '@/lib/room-header-typography';
import {AppModal} from '@/components/layout/app-modal';
import {UserAvatar} from '@/components/ui/user-avatar';
import {BurrowBackButton} from './burrow-back-button';
import {memoriesRoomLayout} from '@/lib/memories-room-layout';
const serif=Platform.select({ios:'Georgia',default:'serif'});

export function CoupleJournalScreen({initialPageId,historyPage=false}:{initialPageId?:string;historyPage?:boolean}={}){
  // No wallet, decoration or quest subscription in this text-only domain.
  const data=useBurrowSelector(s=>s.data,(a,b)=>a?.profile===b?.profile&&a?.partner===b?.partner&&a?.pairVersion===b?.pairVersion
    &&a?.pairAccessVerified===b?.pairAccessVerified&&(!a||!b?a===b:notificationContentVersion(a,'journal')===notificationContentVersion(b,'journal')));
  usePartnerEntryGate(data);
  const focused=useIsFocused(),viewport=useAppViewport(),insets=useSafeAreaInsets();
  const [size,setSize]=useState({width:viewport.width,height:viewport.height});
  const {width,height}=size,layout=memoriesRoomLayout(width,height,viewport.fontScale??1,insets.top,insets.bottom);
  const styles=useMemo(()=>roomStyles(width),[width]);
  const paper=useRef<ScrollView>(null);
  const [keyboardVisible,setKeyboardVisible]=useState(false);
  const [paperHeight,setPaperHeight]=useState(0);
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  const [partnerCard,setPartnerCard]=useState<{id:string;y:number;height:number}|null>(null);
  const [paperOffset,setPaperOffset]=useState(0);
  useEffect(()=>{
    const listener=AppState.addEventListener('change',state=>setForeground(state==='active'));
    return ()=>listener.remove();
  },[]);
  const [cardY,setCardY]=useState(0);
  const [input,setInput]=useState({y:0,height:0});
  useEffect(()=>{
    const show=Keyboard.addListener(Platform.OS==='ios'?'keyboardWillShow':'keyboardDidShow',()=>setKeyboardVisible(true));
    const hide=Keyboard.addListener(Platform.OS==='ios'?'keyboardWillHide':'keyboardDidHide',()=>setKeyboardVisible(false));
    return ()=>{show.remove();hide.remove();};
  },[]);
  useEffect(()=>{
    if(keyboardVisible&&input.height&&paperHeight){
      const y=Math.max(0,cardY+input.y+(input.height-paperHeight)/2);
      paper.current?.scrollTo({y,animated:false});
    }
  },[keyboardVisible,input,cardY,paperHeight]);
  const scope=data?`${data.profile.id}:${data.pairVersion??'solo'}`:'',zone=data?.profile.timezone_name??'UTC';
  const currentScope=useRef(scope);currentScope.current=scope;
  const sequence=useRef(0),alive=useRef(true),seen=useRef(''),leaving=useRef(false),moreRequested=useRef('');
  const exitRecovery=useRef<ReturnType<typeof setTimeout>|null>(null);
  const prepared=useSyncExternalStore(subscribeCoupleJournalCache,()=>cachedCoupleJournal(scope),()=>null);
  const localSnapshot=prepared??localCoupleJournal(scope,zone);
  const snapshot=useMemo(()=>{
    if(!localSnapshot||!data?.partner||data.pairAccessVerified===true)return localSnapshot;
    // Question + the owner's own saved words can paint before reconciliation.
    // This is not cached authorization to expose the partner's answer bodies.
    const own=(page:CoupleJournalPage)=>({...page,answers:page.answers.filter(a=>a.authorId===data.profile.id)});
    return {...localSnapshot,today:own(localSnapshot.today),history:localSnapshot.history.map(own)};
  },[localSnapshot,data?.profile.id,data?.partner?.id,data?.pairAccessVerified]);
  useSyncExternalStore(subscribeAttention,attentionRevision,attentionRevision);
  const [view,setView]=useState<'today'|'history'|'detail'>(historyPage?'history':'today');
  const [selected,setSelected]=useState<string|null>(initialPageId??null);
  const [saved,setSaved]=useState<{page:string}|null>(null);
  useEffect(()=>{
    if(!saved)return;
    const timer=setTimeout(()=>setSaved(null),2000);
    return ()=>clearTimeout(timer);
  },[saved]);
  const [editor,setEditor]=useState<{pageId:string;body:string;expected:string|null}|null>(null);
  const [storedFull,setFull]=useState<CoupleJournalAnswer|null>(null),fullScope=useRef(scope);
  const full=fullScope.current===scope&&!!data&&data.profile.id===sessionUserId()
    &&(!data.partner||data.pairAccessVerified===true||storedFull?.authorId===data.profile.id)?storedFull:null;
  const [error,setError]=useState(''),[loadingMore,setLoadingMore]=useState(false);
  const pages=snapshot?.history??[],chosen=editor?[snapshot?.today,...pages].find(p=>p?.id===editor.pageId):view==='detail'?[snapshot?.today,...pages].find(p=>p?.id===selected):snapshot?.today;
  const listOffset=useRef(0);
  const selectedIndex=pages.findIndex(page=>page.id===selected);
  const nextPage=selectedIndex>=0?pages[selectedIndex+1]:undefined;
  const [advanceFrom,setAdvanceFrom]=useState<string|null>(null);
  useEffect(()=>{
    if(advanceFrom===null)return;
    if(view!=='detail'||selected!==advanceFrom||error)setAdvanceFrom(null);
    else if(nextPage){setAdvanceFrom(null);setSelected(nextPage.id);}
    else if(!snapshot?.hasMore){setAdvanceFrom(null);setView('history');}
  },[advanceFrom,view,selected,nextPage,error,snapshot?.hasMore]);
  const version=data?notificationContentVersion(data,'journal'):'';
  const canSync=!!data&&(!data.partner||data.pairAccessVerified===true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;sequence.current++;};},[]);
  useEffect(()=>{setView(historyPage?'history':initialPageId&&snapshot?.today.id!==initialPageId?'detail':'today');setSelected(initialPageId??null);setEditor(null);setFull(null);setError('');seen.current='';moreRequested.current='';},[scope,historyPage,initialPageId]);
  const load=useCallback(async(more=false)=>{
    if(!scope||!canSync)return;const before=more?snapshot?.nextBefore:undefined;if(more&&!before)return;
    const token=++sequence.current,epoch=sessionEpoch();if(more){moreRequested.current=before!;setLoadingMore(true);}
    try{
      const fresh=await fetchCoupleJournal(before??undefined,scope);
      if(!alive.current||currentScope.current!==scope||epoch!==sessionEpoch()||token!==sequence.current)return;
      const previous=localCoupleJournal(scope,zone);
      fresh.history=[...(more?previous?.history??[]:fresh.history),...(more?fresh.history:previous?.history??[])]
        .filter((p,i,all)=>all.findIndex(q=>p.id===q.id)===i);
      if(initialPageId&&initialPageId!==fresh.today.id&&!fresh.history.some(p=>p.id===initialPageId)){
        const page=await fetchCoupleJournalPage(initialPageId);
        if(!alive.current||currentScope.current!==scope||epoch!==sessionEpoch()||token!==sequence.current)return;
        fresh.history.push(page);
      }
      if (!more) rememberCoupleJournalRead(scope, fresh.today.id, version);
      cacheCoupleJournal(scope,fresh);setError('');
    }catch{if(alive.current&&currentScope.current===scope&&token===sequence.current)setError('Could not sync. Your words are safe. Tap to retry.');}
    finally{if(alive.current&&token===sequence.current)setLoadingMore(false);}
  },[scope,zone,snapshot?.nextBefore,version,initialPageId,canSync]);
  useEffect(()=>{if(!focused||!data||(data.partner&&data.pairAccessVerified!==true))return;
    const reconcile=()=>{configureJournal(data);
      const current = cachedCoupleJournal(scope);
      if (!current || coupleJournalDisplayVersion(scope, current.today.id) !== version
        || (initialPageId && ![current.today, ...current.history].some(page => page.id === initialPageId))) void load();};
    if(Platform.OS==='android')return afterUiSettles(reconcile,{delayMs:220});
    reconcile();
  },[focused,scope,version,load,data?.pairAccessVerified,initialPageId,snapshot?.today.id]);
  useEffect(()=>{if(focused)leaving.current=false;return()=>{if(exitRecovery.current)clearTimeout(exitRecovery.current);};},[focused]);
  useEffect(()=>{
    if(view==='detail'&&selectedIndex>=pages.length-2&&snapshot?.hasMore&&!loadingMore&&moreRequested.current!==snapshot.nextBefore)void load(true);
  },[view,selectedIndex,pages.length,snapshot?.hasMore,snapshot?.nextBefore,loadingMore,load]);
  useEffect(()=>{
    const frame=setTimeout(()=>paper.current?.scrollTo({y:view==='history'?listOffset.current:0,animated:false}),0);
    return ()=>clearTimeout(frame);
  },[view,selected]);
  useEffect(()=>{if(!focused||(data?.partner&&data.pairAccessVerified!==true))return;const check=()=>{if(!cachedCoupleJournal(scope))void load();};
    const sub=AppState.addEventListener('change',s=>{if(s==='active')check();});
    const timer=setInterval(()=>{if(AppState.currentState==='active')check();},30000);
    return()=>{sub.remove();clearInterval(timer);};},[focused,scope,load,data?.partner?.id,data?.pairAccessVerified]);
  // Only the displayed revision is read. History focus never reads Today.
  const partnerVisible=!!partnerCard&&partnerCard.id===chosen?.id&&partnerCard.y+72<paperOffset+paperHeight
    &&partnerCard.y+partnerCard.height>paperOffset;
  useEffect(()=>{if(!foreground||!focused||!data||!chosen||view==='history'||full||editor||leaving.current||
      data.profile.id!==sessionUserId()||data.partner&&data.pairAccessVerified!==true)return;
    if(view==='today'&&chosen.answers.some(a=>a.authorId===data.partner?.id)&&!partnerVisible)return;
    const ids=journalRenderedAttentionIds(data,chosen),revision=`${scope}:${chosen.id}:${chosen.answers.map(a=>`${a.id}:${a.updatedAt}`).join('|')}:${ids.join('|')}`;
    if(seen.current===revision)return;
    try{acknowledgeJournal(scope,chosen);markBurrowUpdatesSeen(data,'journal',ids);seen.current=revision;}catch{/* Keep unread if receipt persistence failed. */}
  },[foreground,partnerVisible,focused,data,chosen,view,scope,full,editor]);
  // Drafting and background saving never lock the page's native exit.
  usePageBackGesture(view!=='detail'&&!full);
  const back=useCallback(()=>{Keyboard.dismiss();if(full){setFull(null);return;}
    if(view==='detail'){setView('history');setEditor(null);return;}
    if(view==='history'&&!historyPage){setView('today');setEditor(null);return;}
    if(leaving.current)return;leaving.current=true;
    // An overlapping native modal dismissal can reject a pop. Never retain
    // a permanent exit latch on the still-visible page; normal pops unmount.
    exitRecovery.current=setTimeout(()=>{leaving.current=false;},500);
    if(router.canGoBack())router.back();else router.replace('/(main)/(tabs)/burrow');},[full,view,historyPage]);
  useEffect(()=>{if(!focused)return;const sub=BackHandler.addEventListener('hardwareBackPress',()=>{back();return true;});return()=>sub.remove();},[focused,back]);
  const edit=async(page:CoupleJournalPage)=>{
    const pending=journalJobs().find(j=>j.pageId===page.id);if(pending&&!pending.error)return;
    let answer=page.answers.find(a=>a.authorId===data?.profile.id);
    if(pending?.error){try{const epoch=sessionEpoch(),fresh=await fetchCoupleJournalPage(page.id);
      if(currentScope.current!==scope||epoch!==sessionEpoch()||!alive.current)return;
      answer=fresh.answers.find(a=>a.authorId===data?.profile.id);
      const draft=readBurrowTextDraft(scope,page.id);if(draft)rebaseBurrowTextDraft(scope,page.id,draft.key,answer?.updatedAt??null);
      discardRejectedJournal(pending.key);
      const latest=localCoupleJournal(scope,zone);if(latest)cacheCoupleJournal(scope,{...latest,today:latest.today.id===fresh.id?fresh:latest.today,history:latest.history.map(p=>p.id===fresh.id?fresh:p)});
      setError('Review your draft before replacing the latest answer.');
    }catch{setError('Could not load the latest answer. Your draft is safe.');return;}}
    const draft=readBurrowTextDraft(scope,page.id)??readBurrowTextDraft(scope,localJournalPageId(page.date));
    if(Platform.OS==='android')setSaved(null);
    setEditor({pageId:page.id,body:draft?.body??answer?.body??'',expected:draft?.expectedUpdatedAt??answer?.updatedAt??null});
  };
  const save=()=>{if(!editor||!chosen||editor.pageId!==chosen.id||!editor.body.trim()||!data)return;
    try{configureJournal(data);const draft=keepBurrowTextDraft(scope,chosen.id,editor.body,editor.expected);
      enqueueJournal(scope,chosen,editor.body,draft.expectedUpdatedAt,draft.key);
      Keyboard.dismiss();setEditor(null);setError('');
      if(Platform.OS==='android')setSaved({page:chosen.id});
      else showBurrowToast('Saved');
    }catch{setError('Could not keep this save. Your draft is still available; please try again.');}};
  const unread=new Set(data?unreadBurrowUpdateIds(data,'journal'):[]);
  const unreadPage=(page:CoupleJournalPage)=>!!data&&data.pairAccessVerified===true&&(
    journalRenderedAttentionIds(data,page).some(id=>unread.has(id))||
    (page.unread===true&&page.answers.some(a=>a.authorId===data.partner?.id)));
  const historyDot=!!data&&hasJournalHistoryReminder(data,pages.map(p=>p.id));
  const openHistory=()=>{listOffset.current=0;Keyboard.dismiss();setEditor(null);setView('history');if(data)dismissJournalHistoryReminder(data,pages.map(p=>p.id));};
  const card=(page:CoupleJournalPage,mine:boolean)=>{
    const person=mine?data?.profile:data?.partner;if(!person)return null;
    const answer=page.answers.find(a=>a.authorId===person.id),editing=mine&&editor?.pageId===page.id;
    const partnerSyncing = !mine && !answer && (data?.pairAccessVerified !== true
      || !!data.attention?.journal?.some(item => item.pageId === page.id && item.kind === 'answer'));
    const pending=mine?journalJobs().find(j=>j.pageId===page.id):null,name=person.display_name?.trim()||(mine?'You':'Your person');
    const draft=mine?readBurrowTextDraft(scope,page.id)??readBurrowTextDraft(scope,localJournalPageId(page.date)):null;
    return <View key={page.id+':'+person.id} style={styles.card} onLayout={mine?e=>setCardY(e.nativeEvent.layout.y):e=>{
      const {y,height}=e.nativeEvent.layout;
      setPartnerCard({id:page.id,y,height});
    }}>
      <View style={styles.cardHeading}><UserAvatar userId={person.id} name={name} avatarUrl={person.avatar_url} size={32}/><Text numberOfLines={1} style={styles.name}>{name}</Text>
        {view==='today'&&mine&&saved?.page===page.id&&!editing&&!pending?.error&&
          <Text accessibilityLiveRegion="polite" style={styles.saved}>Saved</Text>}
        {view!=='detail'&&mine&&!!answer&&!editing&&<Pressable accessibilityRole="button" accessibilityLabel="Edit your answer" onPress={()=>void edit(page)} hitSlop={12}><Feather name="edit-2" size={19} color="#8B735B"/></Pressable>}</View>
      <View style={styles.rule}/>
      {editing?<TextInput accessibilityLabel="Your journal answer" multiline autoFocus maxLength={1500} scrollEnabled textAlignVertical="top"
        onLayout={e=>{const {y,height}=e.nativeEvent.layout;setInput(old=>old.y===y&&old.height===height?old:{y,height});}}
        value={editor.body} placeholder="Write here..." placeholderTextColor="#8D6F74" style={styles.input}
        onChangeText={body=>{setEditor({...editor,body});try{keepBurrowTextDraft(scope,page.id,body,editor.expected);}catch{setError('Draft could not be kept on this device. Please keep a copy.');}}}/>
        :<Pressable accessibilityRole="button" accessibilityLabel={answer?'Read full answer':mine?'Write your answer':partnerSyncing?'Syncing their words':'Waiting for their words'} disabled={!answer&&(!mine||view==='detail')}
          onPress={()=>{Keyboard.dismiss();if(answer){fullScope.current=scope;setFull(answer);}else void edit(page);}} style={styles.bodyArea}>
          <Text numberOfLines={4} ellipsizeMode="tail" style={[styles.body,!answer&&styles.placeholder]}>{answer?.body??(mine?(draft?.body?'Continue your draft…':'Write here...'):partnerSyncing?'Syncing their words…':'Waiting for their words...')}</Text></Pressable>}
      {pending?.error&&<Text style={styles.error}>Not shared yet. Tap Edit to review your saved draft.</Text>}
    </View>;
  };
  const mine=chosen?.answers.find(answer=>answer.authorId===data?.profile.id);
  const pending=chosen&&journalJobs().find(job=>job.pageId===chosen.id);
  const modalPerson=full?.authorId===data?.profile.id?data?.profile:data?.partner;
  return <View style={styles.root} onLayout={event=>{
    const {width,height}=event.nativeEvent.layout;
    if(width>0&&height>0)setSize(old=>old.width===width&&old.height===height?old:{width,height});
  }}><StatusBar barStyle="dark-content"/>
    <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFillObject} onPress={Keyboard.dismiss}/>
    <KeyboardAvoidingView testID="memories-page-and-actions" behavior={Platform.OS==='ios'?'padding':undefined}
      pointerEvents="box-none" style={[styles.pageAndActions,layout.page]}>
    <ScrollView ref={paper} onLayout={e=>setPaperHeight(e.nativeEvent.layout.height)} testID="memories-paper-content" style={styles.paper}
      onScroll={({nativeEvent:e})=>{
        if(view!=='history'){setPaperOffset(e.contentOffset.y);return;}
        listOffset.current=e.contentOffset.y;
        if(e.contentOffset.y+e.layoutMeasurement.height+200>=e.contentSize.height&&snapshot?.hasMore&&!loadingMore&&moreRequested.current!==snapshot.nextBefore)void load(true);
      }} scrollEventThrottle={100}
      automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
      contentContainerStyle={keyboardVisible?[styles.paperContent,{paddingBottom:paperHeight/2}]:styles.paperContent}>
      {view==='history'?<>
        {pages.map(page=><Pressable key={page.id} accessibilityRole="button" accessibilityLabel={`Open page ${page.pageNumber}, ${page.question}`}
          style={styles.historyItem} onPress={()=>{setSelected(page.id);setView('detail');setEditor(null);}}>
          <View style={styles.historyRow}><Text style={styles.pageTag}>Page {page.pageNumber}</Text>{unreadPage(page)&&<View testID={`journal-unread-${page.id}`} style={styles.dot}/>}</View>
          <Text numberOfLines={2} style={styles.historyQuestion}>{page.question}</Text></Pressable>)}
        {!pages.length&&<Text testID="journal-history-empty" style={styles.empty}>No history yet</Text>}</>:chosen?<>
        <Text style={styles.marker}>PAGE {chosen.pageNumber} {view==='today'?' · TODAY':''}</Text>
        {view==='today'&&unreadPage(chosen)&&!partnerVisible&&<View style={[styles.dot,{alignSelf:'center'}]} testID="journal-answer-unread"/>}
        <Text style={styles.heart}>♥</Text>
        <Text style={styles.question}>{chosen.question}</Text>{card(chosen,true)}{!chosen.private&&card(chosen,false)}
      </>:<Text style={styles.empty}>Your journal is preparing. You can go back at any time.</Text>}
      {!!error&&<Pressable accessibilityRole="button" onPress={()=>{Keyboard.dismiss();void load(view==='history'&&!!snapshot?.hasMore);}}><Text style={styles.error}>{error}</Text></Pressable>}
    </ScrollView>
      {view==='detail'&&chosen&&<View style={styles.pageFooter}><Pressable accessibilityRole="button" style={styles.save}
        onPress={()=>{if(nextPage)setSelected(nextPage.id);else if(snapshot?.hasMore){setAdvanceFrom(selected);if(!loadingMore)void load(true);}else setView('history');}}>
        <Text style={styles.saveText}>{nextPage||snapshot?.hasMore?'Next Page':'Back to History'}</Text></Pressable></View>}
      {view==='today'&&chosen&&<View testID="memories-page-footer" style={styles.pageFooter}>
        <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFillObject} onPress={Keyboard.dismiss}/>
        {editor&&!keyboardVisible&&<Pressable accessibilityRole="button" onPress={()=>{Keyboard.dismiss();setEditor(null);}} style={styles.cancel}><Text style={styles.cancelText}>Cancel</Text></Pressable>}
        <Pressable accessibilityRole="button" accessibilityLabel={editor?'Save journal answer':mine?'Edit saved answer':'Save Answer'}
          disabled={editor?!editor.body.trim():!!pending&&!pending.error}
          onPress={()=>{if(editor)save();else void edit(chosen);}} style={[styles.save,editor&&!editor.body.trim()&&styles.disabled]}>
          <Text style={styles.saveText}>{editor||!mine?'Save Answer':'Edit Answer'}</Text>
        </Pressable>
        {!chosen.private&&!keyboardVisible&&<Text pointerEvents="none" style={styles.footer}>After you both save your answers, a new page will be ready the next day.</Text>}</View>}
    </KeyboardAvoidingView>
    <View pointerEvents="box-none" style={[styles.topBar,{top:insets.top+4}]}><BurrowBackButton accessibilityLabel="Back" onPress={back} style={[styles.backButton,Platform.OS==='android'&&styles.androidBack]}/><Text pointerEvents="none" style={styles.topTitle}>{view==='history'?'History':view==='detail'?chosen?.date:'Our Memories'}</Text>
      {view==='today'?<Pressable accessibilityRole="button" accessibilityLabel="Open journal history" style={styles.historyButton} onPress={openHistory}><Feather name="clock" size={26} color="#56303A"/>{historyDot&&<View style={[styles.dot,styles.historyDot]}/>}</Pressable>:<View/>}</View>
    {!!full&&<AppModal visible transparent animationType="fade" onRequestClose={()=>setFull(null)}>
      <View style={styles.modalBackdrop}><Pressable accessibilityRole="button" accessibilityLabel="Close full answer" onPress={()=>setFull(null)} style={StyleSheet.absoluteFillObject}/>
        <View style={[styles.modalCard,{maxHeight:height*.8}]}><View style={styles.cardHeading}><UserAvatar userId={full?.authorId} name={modalPerson?.display_name} avatarUrl={modalPerson?.avatar_url} size={36}/><Text style={styles.name}>{modalPerson?.display_name??'Your person'}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close answer" onPress={()=>setFull(null)} hitSlop={12}><Feather name="x" size={24} color="#633C20"/></Pressable></View>
          <Text style={styles.date}>{full?.updatedAt?new Date(full.updatedAt).toLocaleDateString():''}</Text><ScrollView><Text selectable style={styles.fullBody}>{full?.body}</Text></ScrollView>
        </View></View></AppModal>}
  </View>;
}
function roomStyles(width:number){
  const scale=Math.max(.82,Math.min(1,width/428));
  const pt=(size:number)=>Math.round(size*scale*10)/10;
  return StyleSheet.create({
  backButton:{backgroundColor:'transparent'},androidBack:{zIndex:1},
  root:{flex:1,backgroundColor:'#F6E8E4'},
  pageAndActions:{position:'absolute'},
  paper:{flex:1,overflow:'hidden',borderWidth:1,borderRadius:4,borderColor:'#ECD5CF',backgroundColor:'#FFF8F0'},
  paperContent:{flexGrow:1,paddingHorizontal:22,paddingTop:30,paddingBottom:12},
  topBar:{position:'absolute',left:14,right:14,height:44,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  topTitle:{...ROOM_TITLE_STYLE,fontSize:pt(ROOM_TITLE_STYLE.fontSize),lineHeight:pt(ROOM_TITLE_STYLE.lineHeight),position:'absolute',left:48,right:48,textAlign:'center',color:'#50303A'},
  historyButton:{width:44,height:44,alignItems:'center',justifyContent:'center'},
  marker:{fontSize:pt(11),fontWeight:'700',letterSpacing:2,color:'#815960',textAlign:'center'},
  heart:{color:'#A64E65',fontSize:pt(27),textAlign:'center',marginVertical:8},
  question:{fontFamily:serif,fontStyle:'italic',fontSize:pt(28),lineHeight:pt(35),color:'#58343C',textAlign:'center',marginBottom:14},
  card:{borderWidth:1,borderColor:'#E6C8C4',borderRadius:12,padding:13,marginTop:14,backgroundColor:'#FFFAF5'},
  saved:{color:'#386048',fontSize:pt(14),fontWeight:'700'},
  cardHeading:{flexDirection:'row',alignItems:'center',gap:10},name:{flex:1,color:'#52303A',fontSize:pt(15),fontWeight:'700'},
  rule:{height:1,backgroundColor:'#E9D5D0',marginTop:8,marginBottom:10},
  bodyArea:{minHeight:74},body:{fontSize:pt(16),lineHeight:pt(22),color:'#55363B'},
  placeholder:{color:'#8D6F74'},
  input:{minHeight:74,maxHeight:146,fontSize:pt(16),lineHeight:pt(22),color:'#55363B',padding:0},
  pageFooter:{paddingTop:16,paddingHorizontal:10},cancel:{minHeight:44,justifyContent:'center',alignItems:'center'},
  cancelText:{fontSize:pt(14),color:'#804B5B'},save:{backgroundColor:'#904B5D',borderRadius:28,minHeight:46,padding:12,alignItems:'center',justifyContent:'center'},
  disabled:{opacity:.65},saveText:{color:'#FFF8F0',fontSize:pt(16),fontWeight:'700'},
  historyItem:{padding:14,backgroundColor:'#F5E6E2',borderRadius:14,marginBottom:14,minHeight:83},historyRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},pageTag:{alignSelf:'flex-start',backgroundColor:'#904B5D',color:'#FFF',fontSize:pt(13),fontWeight:'700',paddingHorizontal:7,paddingVertical:4,borderRadius:5},historyQuestion:{fontSize:pt(14),lineHeight:pt(20),color:'#211914',marginTop:8},
  dot:{width:9,height:9,borderRadius:5,backgroundColor:'#EB4863'},historyDot:{position:'absolute',top:5,right:5},footer:{textAlign:'center',color:'#79545C',marginTop:10,fontSize:pt(12),lineHeight:pt(16)},empty:{fontSize:pt(14),color:'#5F4839',textAlign:'center',marginTop:50},error:{color:'#A23C2B',fontSize:pt(12),marginTop:14,textAlign:'center'},modalBackdrop:{flex:1,backgroundColor:'rgba(47,28,12,.6)',alignItems:'center',justifyContent:'center',padding:24},modalCard:{width:'100%',maxWidth:560,borderRadius:15,backgroundColor:'#FCF8F1',padding:24},fullBody:{fontSize:pt(17),lineHeight:pt(25),color:'#211914',paddingVertical:16},date:{color:'#705840',fontSize:pt(12),textAlign:'right',marginTop:10},
});
}
