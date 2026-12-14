const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,deferred,flush,clock}=require('./lifecycle-test-utils.cjs');
const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
function harness({history=false,canBack=true,width=393,height=852,fontScale=1,synced=false}={}){
 const keyboardEvents=new Map();
 const time=clock(),h=hooks(),reads=[],routes=[],saved=[],drafts=new Map(),toasts=[],gestures=[],request=deferred();let pageRead=[],identity='me';
 const answer=(id,authorId,body)=>({id,authorId,body,createdAt:'2026-10-24T12:00:00Z',updatedAt:'2026-10-24T12:00:00Z'});
 const today={id:'today',date:'2026-10-24',pageNumber:2,question:'Current question',questionId:'cj_02',answers:[answer('b','you','Their '.repeat(100))]};
 let snapshot={protocol:2,today,history:Array.from({length:8},(_,i)=>({id:'p'+i,pageNumber:i+1,date:'2026-10-23',question:'Past question '+i,answers:[answer('a'+i,'you','Past words')]})),hasMore:false};
 const data={profile:{id:'me',display_name:'Me'},partner:{id:'you',display_name:'You'},pairVersion:'one',pairAccessVerified:true};
 let displayVersion=synced?'one':undefined, version='one', fetches=0;
 const jsx=(type,props)=>({type,props});const journal={subscribeCoupleJournalCache:()=>()=>{},coupleJournalDisplayVersion:()=>displayVersion,
  rememberCoupleJournalRead:(_scope,_pageId,next)=>{displayVersion=next;},cachedCoupleJournal:()=>snapshot,localCoupleJournal:()=>snapshot,
  cacheCoupleJournal:(_s,next)=>snapshot=next,configureJournal(){},fetchCoupleJournal:()=>{fetches++;return request.promise;},fetchCoupleJournalPage:async id=>snapshot.history.find(p=>p.id===id),
  acknowledgeJournal:(_s,p)=>pageRead.push(p.id),journalJobs:()=>saved.map(({p,key})=>({pageId:p.id,key})),enqueueJournal:(_s,p,body,expected,key)=>{saved.push({p,body,expected,key});snapshot={...snapshot,today:{...p,answers:[...p.answers,answer('new','me',body)]}};},discardRejectedJournal(){}};
 const {CoupleJournalScreen}=load('apps/mobile/src/components/burrow/couple-journal-screen.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})},BackHandler:{addEventListener:()=>({remove(){}})},Keyboard:{addListener:(name,fn)=>{keyboardEvents.set(name,fn);return {remove(){keyboardEvents.delete(name);}};},dismiss(){}},KeyboardAvoidingView:'KeyboardAvoidingView',Platform:{OS:'ios',select:x=>x.ios},Pressable:'Pressable',ScrollView:'ScrollView',StatusBar:'StatusBar',StyleSheet:{create:x=>x,absoluteFillObject:{}},Text:'Text',TextInput:'TextInput',View:'View'},
  'expo-router':{router:{canGoBack:()=>canBack,back:()=>routes.push('back'),replace:r=>routes.push(r)}},'@react-navigation/native':{useIsFocused:()=>true},
  '@expo/vector-icons':{Feather:'Feather'},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:24,bottom:20})},'@/lib/app-viewport':{useAppViewport:()=>({width,height,fontScale})},
  '@/lib/memories-room-layout':load('apps/mobile/src/lib/memories-room-layout.ts'),
  '@/lib/burrow-store':{useBurrowSelector:select=>select({data})},'@/lib/use-partner-entry-gate':{usePartnerEntryGate(){}},'@/lib/use-page-back-gesture':{usePageBackGesture:x=>gestures.push(x)},
  '@/lib/burrow-text-drafts':{readBurrowTextDraft:(_s,p)=>drafts.get(p),keepBurrowTextDraft:(_s,p,body,expected)=>{const d={body,expectedUpdatedAt:expected,key:'k'};drafts.set(p,d);return d;},rebaseBurrowTextDraft(){}},
  '@/lib/couple-journal':journal,'@/lib/couple-journal-questions':{localJournalPageId:d=>'local:'+d},
  '@/lib/burrow-attention':{subscribeAttention:()=>()=>{},attentionRevision:()=>0,unreadBurrowUpdateIds:()=>['p0'],hasJournalHistoryReminder:()=>true,journalRenderedAttentionIds:(_d,p)=>[p.id],markBurrowUpdatesSeen:(_d,_c,ids)=>reads.push(...ids),dismissJournalHistoryReminder(){}},
  '@/lib/notification-content-version':{notificationContentVersion:()=> version},'@/lib/session-lifecycle':{sessionEpoch:()=>1,sessionUserId:()=>identity},'@/lib/burrow-toast':{showBurrowToast:x=>toasts.push(x)},
  '@/lib/room-header-typography':{ROOM_TITLE_STYLE:{fontSize:24,lineHeight:30}},'@/components/layout/app-modal':{AppModal:'Modal'},'@/components/ui/user-avatar':{UserAvatar:'Avatar'},'./burrow-back-button':{BurrowBackButton:'Back'},'./burrow-image':{Image:'Image'},'../../../assets/burrow-webp/memories-room.webp':'background',
 },time.globals);
 const render=()=>h.render(()=>CoupleJournalScreen({historyPage:history}));
 const find=(t,label)=>nodes(t).find(n=>n.props?.accessibilityLabel===label);
 return{render,find,h,time,keyboardEvents,reads,pageRead,routes,saved,drafts,toasts,gestures,request,setVerified:value=>{data.pairAccessVerified=value;},setIdentity:value=>identity=value,
   setVersion:value=>{version=value;},get snapshot(){return snapshot;},get fetches(){return fetches;}};
}
test('an already-synced room renders cached words without a new GET; a newer revision replaces them after it arrives', async () => {
 const s=harness({synced:true});
 const shows=(tree,body)=>nodes(tree).some(n=>n.props?.children===body);
 const original=s.snapshot.today.answers[0];
 assert.ok(shows(s.render(),original.body));assert.equal(s.fetches,0);
 s.setVersion('two');assert.ok(shows(s.render(),original.body));assert.equal(s.fetches,1);
 s.request.resolve({...s.snapshot,today:{...s.snapshot.today,answers:[{...original,body:'New words'}]}});
 await flush();assert.ok(shows(s.render(),'New words'));assert.equal(s.fetches,1);
 s.h.unmount();
});
test('saved previews truncate without changing original; both answers open full text',()=>{
 const s=harness();let tree=s.render();const text=nodes(tree).find(n=>n.props?.ellipsizeMode==='tail'&&String(n.props.children).startsWith('Their'));
 assert.equal(text.props.numberOfLines,4);s.find(tree,'Read full answer').props.onPress();tree=s.render();
 assert.equal(nodes(tree).find(n=>n.type==='Modal').props.visible,true);assert.ok(nodes(tree).some(n=>n.props?.selectable&&n.props.children===s.snapshot.today.answers[0].body));
 s.find(tree,'Close answer').props.onPress();assert.equal(nodes(s.render()).find(n=>n.type==='Modal'),undefined);s.h.unmount();
});
test('typing keeps draft, immediate Save queues without waiting and only own answer has Edit',async()=>{
 const s=harness();let tree=s.render();assert.equal(s.find(tree,'Edit your answer'),undefined);
 await s.find(tree,'Write your answer').props.onPress();tree=s.render();s.find(tree,'Your journal answer').props.onChangeText('My saved words');tree=s.render();
 assert.equal(s.drafts.get('today').body,'My saved words');s.find(tree,'Save journal answer').props.onPress();tree=s.render();
 assert.ok(!nodes(tree).some(n=>typeof n.props?.children==='string'&&/on this device|syncing quietly/i.test(n.props.children)));
 assert.equal(s.saved.length,1);assert.deepEqual(s.toasts,['Saved']);
 const button=s.find(tree,'Edit saved answer');
 assert.ok(nodes(button).some(n=>n.props?.children==='Edit Answer'));
 assert.ok(!nodes(tree).some(n=>n.props?.children==='Saved'));
 assert.ok(s.find(tree,'Edit your answer'));assert.equal(s.gestures.at(-1),true);
 s.find(tree,'Back').props.onPress();s.find(tree,'Back').props.onPress();assert.deepEqual(s.routes,['back']);s.h.unmount();
});
test('editing can leave in one Back; draft retained and missing navigation stack has safe fallback',async()=>{
 const s=harness({canBack:false});let tree=s.render();await s.find(tree,'Write your answer').props.onPress();tree=s.render();
 s.find(tree,'Your journal answer').props.onChangeText('Keep me');tree=s.render();s.find(tree,'Back').props.onPress();
 assert.deepEqual(s.routes,['/(main)/(tabs)/burrow']);assert.equal(s.drafts.get('today').body,'Keep me');s.h.unmount();
});
test('History is paginated, opens page detail, and never acknowledges Today behind it',()=>{
 const s=harness({history:true});let tree=s.render();assert.deepEqual(s.pageRead,[]);
 const rows=nodes(tree).filter(n=>n.props?.accessibilityLabel?.startsWith('Open page '));assert.equal(rows.length,8);
 assert.ok(nodes(tree).some(n=>n.props?.children==='History'));
 s.find(tree,'Open page 1, Past question 0').props.onPress();tree=s.render();
 const next=nodes(tree).find(n=>n.type==='Pressable'&&nodes(n).some(k=>k.props?.children==='Next Page'));
 next.props.onPress();tree=s.render();assert.ok(s.pageRead.includes('p1'));
 assert.ok(s.pageRead.includes('p0'));assert.ok(!s.pageRead.includes('today'));assert.ok(s.find(tree,'Read full answer'));s.h.unmount();
});
test('switching identity immediately hides an open private answer before effects run',()=>{
 const s=harness();let tree=s.render();s.find(tree,'Read full answer').props.onPress();tree=s.render();
 assert.equal(nodes(tree).find(n=>n.type==='Modal').props.visible,true);s.setIdentity('other');tree=s.render();
 assert.equal(nodes(tree).find(n=>n.type==='Modal'),undefined);s.h.unmount();
});
test('Today and History share safe-area sheet bounds and native root resize cannot push them off the paper',()=>{
 const geometry=load('apps/mobile/src/lib/memories-room-layout.ts');
 for(const history of [false,true])for(const [width,height,fontScale] of [[320,568,1],[393,852,1],[414,896,1],[430,932,1],[393,852,1.8],[852,393,1]]){
  const s=harness({history,width,height,fontScale});let tree=s.render();
  const paper=nodes(tree).find(n=>n.props?.testID==='memories-paper-content'),outer=nodes(tree).find(n=>n.props?.testID==='memories-page-and-actions'),bounds=outer.props.style[1];
  const footer=nodes(outer).find(n=>n.props?.testID==='memories-page-footer');
  assert.equal(outer.type,'KeyboardAvoidingView');assert.equal(outer.props.behavior,'padding');
  assert.equal(paper.props.style.flex,1);assert.equal(Boolean(footer),!history);
  if(footer){assert.ok(outer.props.children.includes(footer));assert.ok(!nodes(paper).includes(footer));
    assert.ok(s.find(footer,'Save Answer'));assert.ok(nodes(footer).some(n=>n.props?.children?.startsWith?.('After you both save')));
    const placeholder=nodes(paper).find(n=>n.props?.children==='Write here...');
    assert.ok(placeholder);assert.ok(!placeholder.props.style.some(style=>style.fontFamily||style.fontStyle==='italic'));
  }
  assert.deepEqual(JSON.parse(JSON.stringify(bounds)),JSON.parse(JSON.stringify(geometry.memoriesRoomLayout(width,height,fontScale,24,20).page)));
  assert.ok(bounds.left>=12);assert.equal(bounds.left*2+bounds.width,width);
  assert.ok(bounds.top>=24+44);assert.ok(bounds.top+bounds.height<=height-20);
  assert.equal(paper.props.contentInsetAdjustmentBehavior,'never');assert.equal(paper.props.automaticallyAdjustContentInsets,false);
  assert.equal(paper.props.style.overflow,'hidden');
  assert.equal(paper.props.contentContainerStyle.paddingLeft,undefined,'no second, independent screen inset');
  tree.props.onLayout({nativeEvent:{layout:{width:width-10,height:height-40}}});tree=s.render();
  const resized=nodes(tree).find(n=>n.props?.testID==='memories-page-and-actions');
  assert.equal(resized.props.style[1].width,geometry.memoriesRoomLayout(width-10,height-40,fontScale).page.width);s.h.unmount();
 }
});
test('History capacity uses bounded paper height and respects large fonts instead of overflowing the background',()=>{
 const {memoriesRoomLayout:layout}=load('apps/mobile/src/lib/memories-room-layout.ts');
 assert.equal(layout(393,852).historyPageSize,5);assert.equal(layout(430,1100).historyPageSize,5);
 assert.ok(layout(320,568).historyPageSize<4);assert.ok(layout(393,852,1.8).historyPageSize<4);
});

test('cached question and own answer remain visible before verification; hidden partner words are not marked read',()=>{
 const h=harness();h.setVerified(false);const tree=h.render();
 assert.ok(nodes(tree).some(n=>n.props?.children===h.snapshot.today.question));
 assert.ok(!nodes(tree).some(n=>typeof n.props?.children==='string'&&n.props.children.startsWith('Their')));
 h.setVerified(true);assert.ok(nodes(h.render()).some(n=>typeof n.props?.children==='string'&&n.props.children.startsWith('Their')));h.h.unmount();
});

test('a rejected native pop cannot permanently latch Memories Back; normal double presses stay deduplicated',()=>{
 const s=harness();const back=()=>s.find(s.render(),'Back').props.onPress();back();back();assert.deepEqual(s.routes,['back']);
 s.time.advance(500);back();assert.deepEqual(s.routes,['back','back']);s.h.unmount();assert.equal(s.time.timers.size,0);
});

test('keyboard reduces the fixed footer to Save and centers the actual input in the remaining paper', async()=>{
 const s=harness({width:375});let tree=s.render();
 await s.find(tree,'Write your answer').props.onPress();tree=s.render();
 const paper=nodes(tree).find(n=>n.props.testID==='memories-paper-content');
 const input=s.find(tree,'Your journal answer'),card=nodes(tree).find(n=>n.type==='View'&&n.props.onLayout&&nodes(n).includes(input)&&n!==tree);
 let scroll;paper.props.ref.current={scrollTo:value=>{scroll=value.y;}};
 const layout=(node,box)=>node.props.onLayout({nativeEvent:{layout:box}});
 layout(paper,{height:210});layout(card,{y:240});layout(input,{y:56,height:80});
 s.keyboardEvents.get('keyboardWillShow')();tree=s.render();
 assert.equal(scroll,231);
 const footer=nodes(tree).find(n=>n.props.testID==='memories-page-footer');
 assert.ok(s.find(footer,'Save journal answer'));
 assert.ok(!nodes(footer).some(n=>n.props.children==='Cancel'||n.props.children?.startsWith?.('After you both save')));
 s.keyboardEvents.get('keyboardWillHide')();assert.ok(nodes(s.render()).some(n=>n.props.children==='Cancel'));
 s.h.unmount();
});
test('narrow room scales question, answer, title and Save together',()=>{
 const small=harness({width:375}),large=harness({width:428});
 const sizes=h=>{const tree=h.render();return ['Current question','Save Answer','Our Memories','Write here...'].map(t=>{
  const node=nodes(tree).find(n=>n.props.children===t);
  return Object.assign({},...[node.props.style].flat()).fontSize;
 });};
 const a=sizes(small),b=sizes(large);for(let i=0;i<a.length;i++)assert.ok(a[i]<b[i]);
 small.h.unmount();large.h.unmount();
});

test('an offscreen partner answer keeps its dot until the answer scrolls into view',()=>{
 const s=harness({synced:true});
 try {
  s.snapshot.today.unread=true;
  let tree=s.render();
  const paper=nodes(tree).find(n=>n.props.testID==='memories-paper-content');
  paper.props.onLayout({nativeEvent:{layout:{height:300}}});
  const card=nodes(paper).find(n=>n.type==='View'&&n.props.onLayout&&nodes(n).includes(s.find(tree,'Read full answer')));
  card.props.onLayout({nativeEvent:{layout:{y:420,height:180}}});
  tree=s.render();
  assert.ok(nodes(tree).some(n=>n.props.testID==='journal-answer-unread'));
  assert.deepEqual(s.pageRead,[]);
  paper.props.onScroll({nativeEvent:{contentOffset:{y:300}}});
  tree=s.render();
  assert.deepEqual(s.pageRead,['today']);
  assert.ok(!nodes(tree).some(n=>n.props.testID==='journal-answer-unread'));
 }finally{s.h.unmount();}
});
