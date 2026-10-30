const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const{load,clock,flush}=require('./lifecycle-test-utils.cjs');
const lib='apps/mobile/src/lib/',local=load(lib+'burrow-local-day.ts');
const calendar={version:2,timezone:'Asia/Shanghai',localDate:'2026-10-29',heldDate:'2026-10-29',
 holdFrom:'2026-10-29T16:01:00Z',holdUntil:'2026-10-30T16:00:00Z',nextResetAt:'2026-10-30T16:00:00Z',previousTimezone:'UTC'};
const data=()=>({profile:{id:'A',timezone_name:'Asia/Shanghai'},economicTimezone:'Asia/Shanghai',economicCalendar:calendar,
 localDate:'2026-10-29',hasPlus:false,dailyAdventureUsed:true,affectionUsage:{localDate:'2026-10-29',used:1},activeAdventure:null,adventureResult:null});
test('phone midnight uses server calendar; transition holds existing date and quotas through OLD UTC midnight',()=>{
 const {adventureEntryState}=load(lib+'adventure-entry-state.ts');
 const {freeAffectionUsedToday}=load(lib+'burrow-daily-entry.ts');const d=data();
 for(const at of ['2026-10-29T16:01:01Z','2026-10-30T00:01:00Z','2026-10-30T15:59:59Z']){
  const now=Date.parse(at);assert.equal(local.burrowEconomicDay(d,now),'2026-10-29');
  assert.equal(adventureEntryState(d,now).kind,'napping');assert.equal(freeAffectionUsedToday(d,now),true);
 }
 const at=Date.parse('2026-10-30T16:00:00Z');assert.equal(local.burrowEconomicDay(d,at),'2026-10-31');
 assert.equal(adventureEntryState(d,at).kind,'log');assert.equal(freeAffectionUsedToday(d,at),false);
});
test('unfinished Adventure settlement outranks the new day, without resetting journey IDs or rewards',()=>{
 const {adventureEntryState}=load(lib+'adventure-entry-state.ts'),d=data();
 d.activeAdventure={id:'old',local_date:'2026-10-29',status:'result_ready',ends_at:'2026-10-30T12:00:00Z'};
 const at=Date.parse('2026-10-30T16:00:00Z');assert.equal(adventureEntryState(d,at).kind,'settlement');
 assert.equal(adventureEntryState(d,at,[{id:'old',owner:'A',scope:'A:solo:',journeyDay:'2026-10-29',finish:{}}]).kind,'log');
});
test('care completion date is server-attributed, not reinterpreted after repeated phone-zone changes',()=>{
 const {ownCareQuestCompleted}=load(lib+'quest-progress-model.ts'),d=data();d.partner=null;d.pairVersion=null;
 d.roomCare={version:2,actorId:'A',partnerId:null,pairVersion:null,own:{water:{lastAt:'2026-10-29T16:00:00Z',nextAt:null,lastEconomicDate:'2026-10-29'}}};
 assert.equal(ownCareQuestCompleted(d,'water_partner_flower'),true);d.roomCare.own.water.lastEconomicDate='2026-10-28';
 assert.equal(ownCareQuestCompleted(d,'water_partner_flower'),false);
});
test('bounded server history preserves earlier held dates after repeated zone switches, and never guesses older unknown evidence',()=>{
 const d=data();d.economicCalendar={...calendar,timezone:'America/Los_Angeles',previousTimezone:'Asia/Shanghai',holdFrom:'2026-10-30T00:30:00Z',
  holdUntil:'2026-10-30T07:00:00Z',history:[
   {from:'2026-10-30T00:30:00Z',timezone:'America/Los_Angeles',heldDate:'2026-10-29',holdUntil:'2026-10-30T07:00:00Z'},
   {from:'2026-10-29T16:01:00Z',timezone:'Asia/Shanghai',heldDate:'2026-10-29',holdUntil:'2026-10-30T16:00:00Z'},
   {from:null,timezone:'UTC',heldDate:null,holdUntil:null}]};
 assert.equal(local.burrowEconomicDay(d,Date.parse('2026-10-29T20:00:00Z')),'2026-10-29');
 assert.equal(local.burrowEconomicDay(d,Date.parse('2026-10-30T07:00:00Z')),'2026-10-30');
 d.economicCalendar.history.pop();assert.equal(local.burrowEconomicDay(d,Date.parse('2026-10-29T15:00:00Z')),'');
});
test('foreground day controller waits for held boundary; switching phone zone requests quiet authoritative refresh',async()=>{
 const {createEconomicDayRefresh}=load(lib+'economic-day-refresh.ts');
 const time=clock(Date.parse('2026-10-30T00:00:00Z')),calls=[];
 let anchor={scope:'A',localDate:'2026-10-29',timezone:'Asia/Shanghai',calendar,deviceTimezone:'Asia/Shanghai',serverNow:'2026-10-30T00:00:00Z',receivedAt:time.globals.Date.now()};
 const c=createEconomicDayRefresh({read:()=>anchor,now:time.globals.Date.now,refresh:async()=>calls.push(1),schedule:time.globals.setTimeout,cancel:time.globals.clearTimeout});
 c.start();await flush();assert.equal(calls.length,0);assert.equal([...time.timers.values()][0].at-time.globals.Date.now(),16*3600000);
 c.stop();anchor={...anchor,deviceTimezone:'America/Los_Angeles'};c.start();await flush();assert.equal(calls.length,1);c.stop();
});
test('API accepts only a valid zone preference and uses the authenticated actor, never a device date',async()=>{
 const {canonicalDeviceTimezone,syncDeviceEconomicCalendar}=await import('../apps/api/src/lib/device-economic-calendar.mjs');
 assert.equal(canonicalDeviceTimezone('Asia/Shanghai'),'Asia/Shanghai');for(const bad of ['',null,'2026-10-30','bad/zone'])assert.equal(canonicalDeviceTimezone(bad),null);
 const calls=[],db={rpc:async(name,args)=>{calls.push({name,args});return{data:calendar};}};
 await syncDeviceEconomicCalendar(db,'verified-A','Asia/Shanghai');assert.deepEqual(calls,[{name:'sync_device_economic_calendar_v2',args:{p_user:'verified-A',p_timezone:'Asia/Shanghai'}}]);
 await assert.rejects(syncDeviceEconomicCalendar(db,'A','bad'),/invalid_timezone/);assert.equal(calls.length,1);
 await assert.rejects(syncDeviceEconomicCalendar({rpc:async()=>({error:Error('offline')})},'A','UTC'),/offline/);
});
test('phone-zone sync cannot be hidden by the 15-minute presence throttle or inherit another account',async()=>{
 let owner='A',zone='UTC';const calls=[];
 const api=load(lib+'activity.ts',{'./api':{apiClient:{post:async(path,body)=>calls.push({path,body,owner})}},
  './supabase':{supabase:{auth:{getSession:async()=>({data:{session:{user:{id:owner}}}})}}},'./burrow-local-day':{deviceTimezone:()=>zone}},
 {Intl:{DateTimeFormat:()=>({resolvedOptions:()=>({timeZone:zone})})}});
 await api.touchActivity();await api.touchActivity();assert.equal(calls.length,1);zone='Asia/Shanghai';await api.touchActivity();assert.equal(calls.length,2);
 owner='B';await api.touchActivity();assert.equal(calls.length,3);
});
test('coin projection dates follow monotonic server time, ignore phone wall clock and cannot regress on old receipts',()=>{
 let elapsed=1000;const identities=[];
 const api=load(lib+'coin-reward-store.ts',{
  react:{useSyncExternalStore(){}},'./session-lifecycle':{sessionEpoch:()=>1,sessionUserId:()=> 'A',subscribeSessionIdentity:fn=>identities.push(fn)},
  './coin-reward-ledger':load(lib+'coin-reward-ledger.ts'),'./burrow-motion':{coinArrivalTiming:()=>({flightEnd:1200})},
  '@novame/domain':load('packages/domain/src/room-care.ts'),'./burrow-local-day':local,
 },{performance:{now:()=>elapsed},Date:class extends Date{static now(){return Date.parse('2050-01-01T00:00:00Z');}}});
 const value={wallet:{balance:100,version:1},serverNow:'2026-10-30T01:00:00Z',timezone:'Asia/Shanghai',localDate:'2026-10-29',economicCalendar:calendar,credits:[]};
 api.syncCoinWallet(value.wallet,value);assert.equal(api.dailyCoinRewardKey('record-first'),'record-first:2026-10-29');
 elapsed+=15*3600000;assert.equal(api.dailyCoinRewardKey('record-first'),'record-first:2026-10-31');
 const old={...value,wallet:{balance:110,version:2},serverNow:'2026-10-29T20:00:00Z'};
 api.syncCoinWallet(old.wallet,old);assert.equal(api.dailyCoinRewardKey('record-first'),'record-first:2026-10-31');
 identities.forEach(fn=>fn());assert.equal(api.dailyCoinRewardKey('record-first'),null);
});
test('only scoped calendar consumers are migrated; Memories, cooldowns, wallets and existing rows are not rewritten',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261029000291_device_economic_calendar.sql','utf8');
 assert.doesNotMatch(sql,/update\s+(?:public\.)?(wallets|adventures|reflects|currency_ledger|couple_journal_pages)\s/i);
 assert.match(sql,/Missing\/ambiguous calendar consumer/);assert.match(sql,/Same-zone retries NEVER/);
 assert.match(fs.readFileSync(lib+'app-major-update-api.ts','utf8'),/X-Burrow-Timezone/);
 assert.match(fs.readFileSync('apps/mobile/src/components/burrow/plushie-touch-sync-gate.tsx','utf8'),/\[user,partner,pair,calendarKey\]/);
});
