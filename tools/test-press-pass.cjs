const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,clock,deferred,flush}=require('./lifecycle-test-utils.cjs');
const model=load('apps/mobile/src/lib/press-pass-model.ts');
const question=require('../apps/mobile/src/lib/press-pass-catalog.json')[0],pair='a'.repeat(32),id='00000000-0000-4000-8000-000000000001';
const clone=v=>JSON.parse(JSON.stringify(v));
const round=()=>({id,seq:1,questionId:question.id,question,day:null,started:false,mine:null,partner:null,complete:false,seen:false,completedAt:null,votes:null});
function harness({disk=new Map(),post=async()=>{throw Error('offline')}}={}){
 const time=clock(),app={currentState:'active'},calls=[];let owner='owner',epoch=1,verified=true,identity,fail=false,n=0;
 let plan={round:round(),unread:[],ticket:id,day:'2026-12-11',resetAt:'2050-12-12T08:00:00Z',serverNow:new Date().toISOString(),limit:1,used:0,entrySeen:false};
 let get=async()=>clone(plan);class ApiError extends Error{}
 const store={getBurrowSnapshot:()=>({data:{profile:{id:owner},partner:{id:'partner'},pairAccessVerified:verified,pairVersion:pair}})};
 const api=load('apps/mobile/src/lib/press-pass.ts',{
  './press-pass-model':model,react:{useSyncExternalStore:(_,read)=>read()},'react-native':{AppState:app},'expo-crypto':{randomUUID:()=>`key-${++n}`},
  '@novame/api-client':{ApiError},'@/shared/storage':{kPressPass:{name:'press'},kPressPassHistory:{name:'press-history'}},'./storage':{storage:{getString:k=>disk.get(k),set:(k,v)=>{if(fail)throw Error('disk');disk.set(k,v)}}},
  './api':{apiClient:{get:()=>get(),post:(_,b)=>{calls.push(clone(b));return post(b)}}},'./burrow-store':{...store,useBurrowSelector:fn=>fn(store.getBurrowSnapshot()),refreshBurrow:async()=>{}},
  './session-lifecycle':{sessionEpoch:()=>epoch,sessionUserId:()=>owner,subscribeSessionIdentity:fn=>identity=fn},'./ui-idle':{yieldToUi:async()=>{}},
 },time.globals);
 return {api,time,calls,disk,app,plan,get:set=>get=set,fail:()=>fail=true,identity:()=>{owner='next';epoch++;identity()},denial:()=>Object.assign(new ApiError(),{status:403,body:{error:'economy_not_available'}}),invalidate:()=>verified=false};
}
test('Press or Pass matrix, real deadline countdown and hour-only reset boundaries',()=>{
 for(const c of [1,2,3,4]){
  assert.equal(model.pressReaction(c,true,false),'confused');assert.equal(model.pressReaction(c,false,true),'confused');
  assert.equal(model.pressReaction(c,true,true),c===1?'negative':'positive');assert.equal(model.pressReaction(c,false,false),c===2?'negative':'positive');
 }
 assert.equal(model.pressRemaining(10000,9200),1);assert.equal(model.pressRemaining(10000,12000),0);
 assert.equal(model.pressHours(new Date(3600001).toISOString(),0),'2h');assert.equal(model.pressHours(new Date(1).toISOString(),0),'1h');
 const catalog=require('../apps/mobile/src/lib/press-pass-catalog.json');assert.equal(catalog.length,480);assert.equal(new Set(catalog.map(q=>q.id)).size,480);
 for(const c of [1,2,3,4])assert.equal(catalog.filter(q=>q.category===c).length,120);
 assert.equal(catalog.find(q=>q.id==='4-02').category,3);assert.equal(catalog.find(q=>q.id==='3-07').category,4);
});
test('local answer survives offline and restart, sends identical immutable keys, commits without replay',async()=>{
 const h=harness();await h.api.refreshPress();assert.equal(h.api.pressAttention(h.api.readPress()),true);
 h.api.enterPress();assert.equal(h.api.pressAttention(h.api.readPress()),false);
 assert.equal(h.api.startPress(id),true);assert.equal(h.api.answerPress(id,true),true);assert.equal(h.api.answerPress(id,false),false);
 const saved=clone(h.api.readPress().jobs);await flush();assert.ok(saved.some(j=>j.vote===true));
 const restored=harness({disk:h.disk,post:async job=>({accepted:true,...(job.id?{round:{...round(),mine:job.action==='vote'?true:null,started:true}}:{})})});
 await restored.api.drainPress();await flush();assert.equal(restored.api.readPress().jobs.length,0);
 assert.deepEqual(restored.calls.map(({pair,...j})=>j),saved);assert.equal(restored.api.readPress().rounds[id].mine,true);
 assert.equal(restored.api.answerPress(id,false),false);
});
test('disk failure never plays a saved-success answer; stale scope responses cannot cross identities',async()=>{
 const h=harness();await h.api.refreshPress();h.fail();assert.throws(()=>h.api.startPress(id));assert.equal(h.api.readPress().jobs.length,0);
 const r=harness(),late=deferred();r.get(()=>late.promise);const task=r.api.refreshPress();r.identity();late.resolve(r.plan);await task;assert.equal(r.api.readPress().plan,null);
});
test('daily entry and result viewed are independent; late incomplete reads cannot erase completed result',async()=>{
 const h=harness();await h.api.refreshPress();h.api.enterPress();await flush();
 h.plan.round={...round(),mine:true,partner:false,complete:true,day:h.plan.day,votes:{press:180,pass:120,simulated:true}};h.plan.unread=[h.plan.round];await h.api.refreshPress();
 assert.equal(h.api.pressAttention(h.api.readPress()),true);h.api.seePress(id);assert.equal(h.api.pressAttention(h.api.readPress()),false);
 h.plan.round=round();h.plan.unread=[];await h.api.refreshPress();assert.equal(h.api.readPress().rounds[id].complete,true);
 assert.equal(h.api.readPress().rounds[id].votes.press,180);
});
test('entering without Start clears only that day; next day can alert, no repeated Plus-round badge',async()=>{
 const h=harness();await h.api.refreshPress();h.api.enterPress();await flush();h.plan.round={...round(),id:'next'};h.plan.limit=3;await h.api.refreshPress();assert.equal(h.api.pressAttention(h.api.readPress()),false);
 h.plan.day='2026-12-12';await h.api.refreshPress();assert.equal(h.api.pressAttention(h.api.readPress()),true);
});
test('a late Press cannot beat the deadline; a pending answer cannot restart its timer',async()=>{
 assert.equal(model.pressChoice(true,10000,9999),true);assert.equal(model.pressChoice(true,10000,10000),false);assert.equal(model.pressChoice(true,10000,11000),false);
 const h=harness();await h.api.refreshPress();h.api.startPress(id);h.api.answerPress(id,false);assert.equal(h.api.startPress(id),false);
});
test('completed history stays private to its owner and survives unpair offline',async()=>{
 const h=harness();h.plan.round={...round(),mine:true,partner:false,complete:true,completedAt:'2026-12-11T10:00:00Z'};await h.api.refreshPress();
 h.invalidate();assert.equal(h.api.readPress().plan,null);assert.equal(h.api.readPress().history.length,1);h.identity();assert.equal(h.api.readPress().history.length,0);
});
test('explicit refusal preserves the original answer and retries its immutable key on user request',async()=>{
 let refuse=true;const h=harness({post:async job=>{if(job.action==='vote'&&refuse)throw h.denial();return {accepted:true,round:{...round(),mine:job.action==='vote'?false:null,started:true}}}});
 await h.api.refreshPress();h.api.startPress(id);await flush();h.api.answerPress(id,false);await flush();
 assert.equal(h.api.pendingPressVote(h.api.readPress(),id),false);assert.equal(h.api.readPress().rejected[id],'economy_not_available');
 const original=h.calls.find(j=>j.action==='vote');refuse=false;h.api.retryPress(id);await flush();
 assert.deepEqual(h.calls.filter(j=>j.action==='vote'),[original,original]);assert.equal(h.api.readPress().rounds[id].mine,false);
});
test('the second finisher never deducts their already-counted shared round twice',()=>{
 const r={...round(),day:'2026-12-11',mine:true,partner:false,complete:true};
 const p={round:{...r,complete:false,mine:null,partner:null},day:r.day,used:2,limit:3,currentCounted:true};
 assert.equal(model.pressQuotaRemaining(p,r),true);assert.equal(model.pressQuotaRemaining({...p,used:3},r),false);
 assert.equal(model.pressQuotaRemaining({...p,currentCounted:false},r),false);
 assert.equal(model.pressQuotaRemaining({...p,currentCounted:false,used:0,limit:1,day:'2026-12-12'},r),true);
});
test('reentering after a completed round derives Start from the newly selected unanswered round',async()=>{
 const h=harness();h.plan.round={...round(),mine:true,partner:false,complete:true,seen:true};
 await h.api.refreshPress();h.api.selectPress(id);
 h.plan.round={...round(),id:'second-round',seq:2};h.plan.limit=3;h.plan.used=1;
 await h.api.refreshPress();
 const currentPhase=()=>{const s=h.api.readPress(),r=model.visiblePressRound(s);return model.pressScreenPhase('status',r?.mine??(r?model.pendingPressVote(s,r.id):undefined));};
 assert.equal(currentPhase(),'status');h.api.enterPress();
 assert.equal(model.visiblePressRound(h.api.readPress()).id,'second-round');
 assert.equal(currentPhase(),'start');assert.equal(h.api.startPress('second-round'),true);
 assert.equal(h.api.readPress().jobs.some(j=>j.action==='vote'),false);
});
test('idle presentation accepts durable false votes and never carries result status into an unanswered round',()=>{
 for(const idle of ['start','status']){
  for(const choice of [null,undefined])assert.equal(model.pressScreenPhase(idle,choice),'start');
  for(const choice of [false,true])assert.equal(model.pressScreenPhase(idle,choice),'status');
 }
 for(const phase of ['playing','personal','history'])for(const vote of [null,undefined,false,true])assert.equal(model.pressScreenPhase(phase,vote),phase);
});
test('Nudge requires a choice, follows pending Pass once and survives an offline restart',async()=>{
 const h=harness();await h.api.refreshPress();
 assert.equal(h.api.nudgePress(id),false);
 assert.ok(h.api.startPress(id));assert.ok(h.api.answerPress(id,false));
 assert.ok(h.api.nudgePress(id));assert.equal(h.api.nudgePress(id),false);
 const restored=harness({disk:h.disk});
 assert.deepEqual([...restored.api.readPress().jobs.map(j=>j.action)],['start','vote','nudge']);
 assert.equal(restored.api.nudgePress(id),false);
 const done=harness();Object.assign(done.plan.round,{mine:true,partner:false,complete:true});await done.api.refreshPress();
 assert.equal(done.api.nudgePress(id),false);
});

test('History centers only its empty message until completed rounds arrive',()=>{
 const h=require('./lifecycle-test-utils.cjs').hooks(),jsx=(type,props)=>({type,props});
 const state={history:[],historySummary:{total:0},jobs:[],rejected:{},scope:'pair'};
 const {PressPassScreen}=load('apps/mobile/src/components/burrow/press-pass-screen.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',ScrollView:'Scroll',Animated:{Value:class{}}},
  '@react-navigation/native':{useIsFocused:()=>false},'expo-router':{},'expo-font':{isLoaded:()=>true},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},
  '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844,fontScale:1.4})},
  '@/components/ui/feedback-pressable':{Pressable:'Pressable'},'@/components/ui/user-avatar':{},
  '@/lib/burrow-store':{useBurrowSelector:fn=>fn({data:{partner:{display_name:'Ben'}}})},
  '@/lib/interaction-preferences':{},'@/lib/burrow-audio-focus':{},'expo-audio':{},'@/lib/foreground-audio-mode':{},
  '@/lib/press-pass-font':{preparePressFont:async()=>{}},'@/lib/press-pass':{...model,usePressPair:()=>pair,usePressState:()=>state,
   visiblePressRound:()=>({...round(),mine:true}),pressUnread:()=>[],pressQuotaRemaining:()=>0,historyPress:async()=>{}},
  './press-pass-presentation':{PressStage:'Stage',PressHeader:'Header',PressCopy:'Copy',PressStatus:'Status',pressColors:{},pressPresentationStyles:{}}
 });
 const walk=x=>Array.isArray(x)?x.flatMap(walk):x?.props?[x,...walk(x.props.children)]:[];
 const render=()=>walk(h.settle(PressPassScreen));
 const header=()=>render().find(n=>n.type==='Header').props;
 assert.equal(header().disabled,false);
 header().history();
 assert.equal(header().historyPage,true);
 const empty=render();
 assert.equal(empty.find(n=>n.type==='Stage').props.height,763);
 const copy=empty.filter(n=>n.type==='Copy');
 assert.equal(copy.length,1);
 assert.equal(copy[0].props.children,'Your completed rounds will\nappear here.');
 assert.equal(empty.find(n=>n.props.children===copy[0]).props.style.justifyContent,'center');
 state.history=[{...round(),mine:true,partner:false,complete:true}];
 state.historySummary.total=1;
 const filled=render();
 for(const title of ['Past rounds','You','Ben',question.title])assert.ok(filled.some(n=>n.props.children===title));
 assert.ok(!filled.some(n=>n.props.children===copy[0].props.children));
 header().back();assert.equal(header().historyPage,false);
 h.unmount();
});

test('a fast answer queued during start is sent on receipt without waiting for a retry timer',async()=>{
 const start=deferred();
 const h=harness({post:async job=>job.action==='start'?start.promise:{accepted:true,round:{...round(),mine:false,partner:true,complete:true}}});
 await h.api.refreshPress();h.api.startPress(id);h.api.answerPress(id,false);
 assert.equal(h.calls.length,1);
 start.resolve({accepted:true,round:round()});await flush();
 assert.deepEqual(h.calls.map(job=>job.action),['start','vote']);
 assert.equal(h.api.readPress().rounds[id].complete,true);
});

test('personal reveal and status do not infer partner inactivity from a concealed answer',()=>{
 const {hooks}=require('./lifecycle-test-utils.cjs'),h=hooks(),jsx=(type,props)=>({type,props});
 const {PressStatus}=load('apps/mobile/src/components/burrow/press-pass-presentation.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{View:'View',StyleSheet:{create:s=>s},Animated:{View:'Animated',Value:class{interpolate(){return 0;}}},
   AccessibilityInfo:{isReduceMotionEnabled:async()=>true,addEventListener:()=>({remove(){}})},
   AppState:{currentState:'active',addEventListener:()=>({remove(){}})}},
  'react-native-svg':{},'@react-navigation/native':{useIsFocused:()=>true},'@/components/ui/feedback-pressable':{},
  '@/components/ui/user-avatar':{UserAvatar:'Avatar'},'@/lib/burrow-store':{useBurrowSelector:fn=>fn({data:{profile:{},partner:{}}})},
  '@/lib/press-pass-font':{},'@/lib/press-pass-fit-text':{},'@/lib/press-pass-motion':{pressCurve:()=>({})},'@/lib/press-pass':model,
 });
 const walk=x=>Array.isArray(x)?x.flatMap(walk):x?.props?[x,...walk(x.props.children)]:[];
 function render(mine,partner,hideOwnLabel=false){
  return h.render(()=>{
   const body=walk(PressStatus({round:{...round(),mine,partner,complete:partner!==null},pending:false,nudge:'nudge',animate:false,hideOwnLabel}));
   const people=body.find(n=>n.type?.name==='People');
   const rows=walk(people.type(people.props));
   return {labels:rows.map(n=>n.props.children).filter(x=>typeof x==='string'),
    nudge:body.find(n=>n.type?.name==='Plunger')?.props.nudge,marks:rows.filter(n=>n.type?.name==='ChoiceMark').length};
  });
 }
 assert.deepEqual(render(null,null,true),{labels:[],nudge:null,marks:1});
 assert.deepEqual(render(null,null),{labels:['Passed'],nudge:null,marks:1});
 assert.deepEqual(render(false,null),{labels:['Passed','Not Played Yet'],nudge:'nudge',marks:2});
 assert.deepEqual(render(false,true).labels,['Passed','Pressed']);
 h.unmount();
});

test('Android plunger leaves room for the waiting control and expands the question without changing iOS',()=>{
 const jsx=(type,props)=>({type,props});
 for(const OS of ['ios','android']){
  let metrics;
  const {PressStage,PressQuestion}=load('apps/mobile/src/components/burrow/press-pass-presentation.tsx',{
   react:{createContext:()=>({Provider:'Provider'}),useContext:()=>metrics},'react/jsx-runtime':{jsx,jsxs:jsx},
   'react-native':{Platform:{OS},StyleSheet:{create:s=>s}},'react-native-svg':{},'@react-navigation/native':{},
   '@/components/ui/feedback-pressable':{},'@/components/ui/user-avatar':{},'@/lib/burrow-store':{},'@/lib/press-pass-font':{},
   '@/lib/press-pass-fit-text':{pressFitText:()=>15},'@/lib/press-pass-motion':{},'@/lib/press-pass':model,
  });
  for(const height of [520,640,780,820,930]){
   metrics=PressStage({width:390,height,fontScale:1.1}).props.value;
   const box=PressQuestion({round:round()}).props;
   if(OS==='ios'){
    assert.equal(metrics.plungerDrop,0);
    assert.equal(box.h,245);
    continue;
   }
   assert.ok(box.h>=282);
   assert.ok(box.y+box.h+16<=550+metrics.plungerDrop);
   assert.ok((86-metrics.plungerDrop)*metrics.y>=48);
   if(height>=780)assert.ok(metrics.plungerDrop>=20);
  }
 }
});
