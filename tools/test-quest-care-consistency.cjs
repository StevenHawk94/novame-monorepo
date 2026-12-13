// Regression for completed care -> old quest arrow -> misleading success toast.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const model=load('apps/mobile/src/lib/quest-progress-model.ts');
const care=load('apps/mobile/src/lib/burrow-care-cooldown.ts');
const iso='2026-10-29T18:00:00Z',now=Date.parse(iso);
const state=()=>({profile:{id:'me',timezone_name:'UTC'},partner:{id:'partner'},pairVersion:'pair',localDate:'2026-10-29',
 economicTimezone:'UTC',quests:{localDate:'2026-10-29',quests:[]},specialQuests:[],inventory:[],discoveries:[],moments:[],
 roomCare:{version:2,actorId:'me',partnerId:'partner',pairVersion:'pair',own:{water:{lastAt:iso,nextAt:'2026-10-30T06:00:00Z'}},partner:{}}});
const row=()=>({assignmentId:'water-assignment',questId:'water_partner_flower',target:1,progress:0,completedAt:null,claimedAt:null});
const nodes=t=>typeof t==='function'?nodes(t({pressed:false})):Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
function board(progress){const h=hooks(),go=[],claims=[],jsx=(type,props,key)=>({type,props,key});
 const {QuestBoard}=load('apps/mobile/src/components/burrow/quest-board.tsx',{
 react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',Text:'Text',Pressable:'Pressable',StyleSheet:{create:x=>x}},
 './burrow-image':{Image:'Image'},'@/lib/burrow-ui-assets':{BURROW_QUEST_BANNER:1,BURROW_QUEST_ICONS:{}},
 '@/lib/quest-progress-model':model,'@/lib/quest-progress-store':{questProgress:progress},
 '@/lib/coin-reward-store':{setNextCoinRewardOrigin(){}},'./quest-claim-confetti':{QuestClaimConfetti:'Confetti'},
 './quest-progress':{QuestProgress:'Progress'},'./quest-action':{QuestAction:'QuestAction'}});
 return{go,claims,render:data=>nodes(h.render(()=>QuestBoard({data,busy:false,onGo:id=>go.push(id),
 onClaim:async q=>{claims.push(q);return 10;},onSpecialClaim:async()=>0}))).find(n=>n.type==='Pressable'&&n.key==='water_partner_flower'),close:()=>h.unmount()};
}
function progress(disk){return model.createQuestProgress({load:()=>disk,save(){},changed(){}});}
test('fallback rotation matches SQL date origin for every day in a leap/non-leap year, without granting IDs',()=>{
 const ids=['play_game','water_partner_flower','feed_partner_bunny','interact_with_toy','send_meme','send_doodle'];
 for(let day=0;day<800;day++){const date=new Date(Date.parse('2026-01-01T12:00:00Z')+day*86400000).toISOString().slice(0,10);
  const rows=model.dailyQuestPlaceholders(date);assert.equal(rows[2].questId,ids[day%6]);assert.ok(rows.every(r=>r.assignmentId.startsWith('pending:')));}
});
test('same-day confirmed water plus temporarily missing assignments shows syncing, never another water shortcut or fake claim',()=>{
 const data=state(),p=progress(),ui=board(p),card=ui.render(data);
 assert.equal(card.props.disabled,true);assert.match(card.props.accessibilityLabel,/completion syncing/);
 card.props.onPress();assert.equal(ui.go.length,0);assert.equal(ui.claims.length,0);
 assert.equal(nodes(card).find(n=>n.type==='QuestAction').props.syncing,true);
 assert.throws(()=>p.captureClaim(data,'pending:water_partner_flower'),/not_completed/);ui.close();
});
test('same-day care proof repairs a stale assignment immediately, and a stale read cannot erase the proof',()=>{
 const data=state();data.quests.quests=[row()];const p=progress(),ui=board(p),shown=p.project(data);
 assert.equal(shown.quests.quests[0].progress,1);assert.equal(p.captureClaim(shown,'water-assignment').verified,true);
 const card=ui.render(shown);assert.match(card.props.accessibilityLabel,/collect reward/);card.props.onPress();
 assert.equal(ui.go.length,0);assert.equal(ui.claims.length,1);
 assert.equal(p.project({...data,quests:{...data.quests,quests:[row()]}}).quests.quests[0].progress,1);
 assert.equal(p.unproject(shown).quests.quests[0].progress,0,'do not forge raw server progress');ui.close();
});
test('yesterday cooldown, partner fertilizer, missing metadata and wrong relationship never manufacture today completion',()=>{
 for(const change of [d=>d.roomCare.own.water.lastAt='2026-10-28T23:30:00Z',
  d=>{d.roomCare.partner.fertilizer=d.roomCare.own.water;d.roomCare.own.water.lastAt=null;},
  d=>delete d.roomCare,d=>d.roomCare.pairVersion='old']){
  const d=state();d.quests.quests=[row()];change(d);assert.equal(progress().project(d).quests.quests[0].progress,0);
 }
 const d=state();d.roomCare.own.water={lastAt:'2026-10-28T23:30:00Z',nextAt:'2026-10-29T11:30:00Z'};
 const at=Date.parse('2026-10-29T00:30:00Z');assert.equal(care.careCoolingDown(d,'water',at),true);
 assert.equal(care.careEntryMessage(d,'water',at),'Your flower is fresh and growing.','approved copy removes countdown even on legacy cadence');
});
test('durable pending completion projects onto placeholders and real assignments, including after restart and before receipt',()=>{
 const d=state();delete d.roomCare;const intent={scope:'me:partner:pair',day:d.localDate,questId:'water_partner_flower'};
 const p=progress({facts:[{...intent,id:'care',status:'pending'}]}),ui=board(p);
 assert.match(ui.render(d).props.accessibilityLabel,/completion syncing/);
 d.quests.quests=[row()];const shown=p.project(d);assert.equal(shown.quests.quests[0].progress,1);
 assert.throws(()=>p.guard(p.captureClaim(shown,'water-assignment'),intent),/quest_sync_pending/);
 p.fact('care',intent,'confirmed');assert.doesNotThrow(()=>p.guard(p.captureClaim(shown,'water-assignment'),intent));
 ui.close();
});
test('pending care and unknown metadata have syncing feedback, not the success/cooldown copy',()=>{
 const d=state();care.configureCarePending(()=>true);
 assert.equal(care.careEntryMessage(d,'water',now),'Your care is syncing. Please try again shortly.');
 care.configureCarePending(()=>false);delete d.roomCare;
 assert.equal(care.careEntryMessage(d,'water',now),'Your care is syncing. Please try again shortly.');
});
test('economic day and own care are observed by retained Quests, without subscribing to unrelated room art',()=>{
 const {retainedPageChanged}=load('apps/mobile/src/lib/retained-page-model.ts'),d=state();
 assert.equal(retainedPageChanged(d,{...d,roomCare:{...d.roomCare}},'quests'),true);
 assert.equal(retainedPageChanged(d,{...d,economicTimezone:'Pacific/Honolulu'},'quests'),true);
 assert.equal(retainedPageChanged(d,{...d,roomPhotos:[]},'quests'),false);
 const shifted=state();shifted.economicTimezone='America/Los_Angeles';shifted.roomCare.own.water.lastAt='2026-10-29T01:00:00Z';
 assert.equal(model.ownCareQuestCompleted(shifted,'water_partner_flower'),false,'UTC date is not the economic date');
});
