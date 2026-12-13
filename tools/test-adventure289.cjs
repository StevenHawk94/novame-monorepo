const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks,flush,deferred}=require('./lifecycle-test-utils.cjs');
const {presentationImports}=require('./motion-test-utils.cjs');
const model=load('apps/mobile/src/lib/cooperative-adventure.ts');
const now=Date.parse('2026-10-29T12:00:00Z'),iso=n=>new Date(n).toISOString();
const team={id:'party',version:1,ruleVersion:5,leaderId:'me',followerId:null,partnerId:'partner',pairVersion:'v',plus:false,
 startedAt:iso(now-3600000),progressAt:iso(now-3600000),progressFraction:0,endsAt:iso(now+3600000),nudged:false,leaderVariant:'biscuit',followerVariant:'pinky'};
const state=patch=>({userId:'me',partnerId:'partner',pairVersion:'v',adventureId:'trip',team,joinable:null,nudgeAvailable:true,nudgeStatus:{reason:'available'},...patch});
test('confirmed ongoing presentation keeps the four speed combinations and no invitation state',()=>{
 const teamUp='Team up with your partner to dig 1.5x faster.';
 for(const [plus,couple,label,speed] of [
  [false,false,'Solo Adventure','2x faster'],[true,false,'Solo Adventure','2x adventure'],
  [false,true,'You’re in Couple Mode','1.5x'],[true,true,'You’re in Plus+Couple Mode','3x'],
 ]){
  const p=model.adventureOngoingPresentation({...team,plus,followerId:couple?'partner':null},plus);
  assert.equal(p.label,label);assert.ok(p.copy.includes(speed));
  assert.equal(p.copy.split('\n')[0]===teamUp,!couple);
  assert.doesNotMatch(p.copy,/Nudge|Checking|Reminder submitted/);
 }
 const upgrading=model.adventureOngoingPresentation(team,true);assert.match(upgrading.copy,/boost is syncing/);assert.doesNotMatch(upgrading.copy,/Join Plus/);
 const expired=model.adventureOngoingPresentation({...team,plus:true},false);assert.match(expired.copy,/2x/);assert.doesNotMatch(expired.copy,/Join Plus/);
 assert.equal(model.adventureOngoingPresentation(undefined,false).copy,`${teamUp}\nJoin Plus to finish 2x faster.`);
});
const jsx=(type,props)=>({type,props}),nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
test('actual ongoing component has no manual invitation and retains Plus badge and route geometry',()=>{
 for(const reason of ['available','partner_finishing','partner_finished','economy_restricted','partner_adventuring'])for(const hasPlus of [false,true]){
  const h=hooks(),s=state({team:{...team,plus:true},nudgeAvailable:reason==='available',nudgeStatus:{reason}});
  const {AdventureProgressScreen}=load('apps/mobile/src/components/burrow/adventure-progress-screen.tsx',{
   ...presentationImports(h),react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
   'react-native':{View:'View',Text:'Text',StyleSheet:{create:x=>x,absoluteFillObject:{}}},
   '@/lib/app-viewport':{useAppViewport:()=>({width:320,height:568})},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:20,bottom:0})},
   '@/lib/adventure-journal-jobs':{useAdventureJournalJob:()=>undefined},'@/lib/burrow-store':{burrowClock:()=>0},
   '@/lib/adventure-screen-layout':load('apps/mobile/src/lib/adventure-screen-layout.ts'),
   './native-vertical-gradient':{NativeVerticalGradient:'Gradient'},
   './adventure-digging-route':{AdventureDiggingRoute:'Route'},'./burrow-back-button':{BurrowBackButton:'Back'},
  });
  const data={profile:{id:'me'},partner:{id:'partner',display_name:'Alex'},pairVersion:'v',hasPlus,specialQuests:[],adventureTeam:s,
   activeAdventure:{id:'trip',started_at:team.startedAt,ends_at:team.endsAt}};
  const t=nodes(h.render(()=>AdventureProgressScreen({data,now,onHome(){}})));
  assert.ok(t.some(n=>n.props?.children==='Solo Adventure'));
  assert.equal(t.some(n=>n.props?.accessibilityRole==='button'),false);
  assert.equal(t.some(n=>n.props?.children==='Plus'),hasPlus);assert.ok(t.find(n=>n.type==='Route').props.scale>0);
  h.unmount();
 }
});
test('Nudge worker keeps same key after uncertainty; definitive refusal reports once; stale account replies cannot alert',async()=>{
 const disk=new Map(),alerts=[],identity=[],calls=[];let outcome='offline',epoch=1,user='me';
 const data={profile:{id:'me'},partner:{id:'partner'},pairVersion:'v'},reply=deferred();
 const imports={react:hooks().react,'react-native':{AppState:{currentState:'active'}},'expo-crypto':{randomUUID:()=> 'key-'+calls.length},
  './api':{apiClient:{post:async(_url,body)=>{calls.push(body);if(outcome==='offline')throw Error('offline');if(outcome==='wait')return reply.promise;throw {body:{error:'adventure_invite_unavailable'}};}}},
  './storage':{storage:{getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v)}},'../shared/storage/keys':{kAdventureNudges:{name:'jobs'}},
  './session-lifecycle':{sessionUserId:()=>user,sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>identity.push(fn)},
  './burrow-store':{getBurrowSnapshot:()=>({data})},'./burrow-toast':{showBurrowToast:text=>alerts.push(text)},
 };
 const api=load('apps/mobile/src/lib/adventure-nudge.ts',imports);api.queueAdventureNudge('party');await api.resumeAdventureNudges();api.pauseAdventureNudges();
 const original=JSON.parse(disk.get('jobs'))[0];assert.equal(original.state,'queued');assert.equal(alerts.length,0);
 outcome='denied';await api.resumeAdventureNudges();assert.equal(calls.at(-1).idempotencyKey,original.key);assert.equal(JSON.parse(disk.get('jobs'))[0].state,'blocked');assert.equal(alerts.length,1);
 await api.resumeAdventureNudges();assert.equal(alerts.length,1);
 outcome='wait';api.queueAdventureNudge('another');user='other';epoch++;identity.forEach(fn=>fn());reply.reject({body:{error:'not_found'}});await flush();assert.equal(alerts.length,1);
 api.pauseAdventureNudges();
});
test('migration keeps every protected acquisition rule',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261029000289_adventure_nudge_availability.sql','utf8');
 assert.match(sql,/burrow_pair_economy_allowed_v1/);assert.match(sql,/economic_timezone_v1\(partner\)/);assert.match(sql,/ends_at>now\(\)/);
 assert.doesNotMatch(sql,/update public\.|update adventures|update adventure_parties|create or replace function public\.start_adventure/);
});
