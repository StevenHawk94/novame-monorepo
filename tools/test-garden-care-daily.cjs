const{test}=require('node:test'),assert=require('node:assert/strict');
const{load}=require('./lifecycle-test-utils.cjs');
const care=load('apps/mobile/src/lib/burrow-care-cooldown.ts'),model=load('apps/mobile/src/lib/room-care-model.ts');
const before=Date.parse('2026-10-30T15:59:59Z'),after=before+1000;
function state(){const room=()=>Object.fromEntries(['carrot','water','leaf','fertilizer'].map(k=>[k,{lastAt:null,nextAt:null,usedDate:null}]));return{
 profile:{id:'A',timezone_name:'Asia/Shanghai'},partner:{id:'B'},pairVersion:'pair',localDate:'2026-10-30',serverNow:'2026-10-30T15:00:00Z',
 economicTimezone:'Asia/Shanghai',roomCare:{version:2,cadence:'daily',actorId:'A',partnerId:'B',pairVersion:'pair',own:room(),partner:room()},moments:[]};}
test('all four completed actions reopen at phone midnight, without a twelve-hour wait or full-meter gate',()=>{
 const d=state();d.roomNeeds={food:100,water:100};
 for(const[side,action,need,owner]of[['own','carrot','food','A'],['own','water','water','A'],['partner','leaf','food','B'],['partner','fertilizer','water','B']]){
  d.roomCare[side][action]={lastAt:'2026-10-30T15:00:00Z',nextAt:'2026-10-31T03:00:00Z',usedDate:'2026-10-30'};
  assert.equal(care.careCoolingDown(d,need,before,owner),true);
  assert.equal(care.careCoolingDown(d,need,after,owner),false);
 }
});
test('same local day stays used after twelve hours; helper and own actions remain independent',()=>{
 const d=state();d.roomCare.own.carrot={lastAt:'2026-10-29T16:01:00Z',nextAt:'2026-10-30T04:01:00Z',usedDate:'2026-10-30'};
 assert.equal(care.careCoolingDown(d,'food',before),true);assert.equal(care.careCoolingDown(d,'water',before),false);
 assert.equal(care.careCoolingDown(d,'food',before,'B'),false);
});
test('completed entry copy has no countdown, all four owner-specific messages remain exact',()=>{
 const d=state();for(const[side,action,need,owner,name,expected]of[
  ['own','carrot','food','A',undefined,'Your bunny is full and happy.'],['own','water','water','A',undefined,'Your flower is fresh and growing.'],
  ['partner','leaf','food','B','Irina',"Irina's bunny is full and happy."],['partner','fertilizer','water','B','Irina',"Irina's flower is nourished and growing!"]]){
  d.roomCare[side][action]={lastAt:'2026-10-30T15:00:00Z',nextAt:'2026-10-30T16:00:00Z',usedDate:'2026-10-30'};
  assert.equal(care.careEntryMessage(d,need,before,owner,name),expected);
 }
});
test('held phone-zone business day does not refill at the old midnight; missing facts never become success',()=>{
 const d=state();d.economicCalendar={version:2,timezone:'Asia/Shanghai',heldDate:'2026-10-29',holdFrom:'2026-10-29T16:01:00Z',holdUntil:'2026-10-30T16:00:00Z',previousTimezone:'UTC',nextResetAt:'2026-10-30T16:00:00Z'};
 d.roomCare.own.water={lastAt:'2026-10-29T16:02:00Z',nextAt:'2026-10-30T16:00:00Z',usedDate:'2026-10-29'};
 assert.equal(care.careCoolingDown(d,'water',before),true);assert.equal(care.careCoolingDown(d,'water',after),false);
 delete d.roomCare.own.water.usedDate;assert.equal(care.careCoolingDown(d,'water',before),true);
 assert.match(care.careEntryMessage(d,'water',before),/syncing/);
});
test('new care captures projected current day rather than stale bootstrap date; does not mutate the old intent',()=>{
 const d=state(),p=model.roomCarePayload(d,'A','water','one',after);
 assert.equal(p.localDate,'2026-10-31');assert.equal(d.localDate,'2026-10-30');
 assert.equal(model.roomCarePayload(d,'B','food','two',before).localDate,'2026-10-30');
});
test('legacy and daily state cannot merge timer/usage semantics across a rollout',()=>{
 const daily=state(),legacy=state();delete legacy.roomCare.cadence;
 legacy.roomCare.own.carrot={lastAt:'2026-10-30T15:59:00Z',nextAt:'2026-10-31T03:59:00Z'};
 assert.equal(model.mergeRoomCare(legacy,daily),daily);
 assert.equal(daily.roomCare.own.carrot.usedDate,null,'old twelve-hour state cannot erase the daily capability');
});
