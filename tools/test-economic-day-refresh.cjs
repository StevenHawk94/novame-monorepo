const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,clock,flush}=require('./lifecycle-test-utils.cjs');
const local=load('apps/mobile/src/lib/burrow-local-day.ts');
const api=load('apps/mobile/src/lib/economic-day-refresh.ts',{'./burrow-local-day':local});
test('hot day projections reuse a bounded timezone formatter instead of rebuilding Intl on each render',()=>{
 let builds=0;const day=load('apps/mobile/src/lib/burrow-local-day.ts',{}, {Intl:{DateTimeFormat:function(...args){builds++;return new Intl.DateTimeFormat(...args);}}});
 const at=Date.parse('2026-10-29T12:00:00Z');for(let i=0;i<1000;i++)assert.equal(day.burrowLocalDay(at+i,'UTC'),'2026-10-29');assert.equal(builds,1);
 for(const zone of ['America/Los_Angeles','Asia/Shanghai','Asia/Tokyo','Europe/London','Europe/Paris','Australia/Sydney','Pacific/Auckland','America/New_York'])day.burrowLocalDay(at,zone);
 day.burrowLocalDay(at,'UTC');assert.equal(builds,10,'first entry evicted after eight other zones');
});
test('fixed-zone midnight includes spring/fall DST and ignores display/device timezone',()=>{
 for(const [at,end] of [['2026-03-08T08:00:00Z','2026-03-09T07:00:00Z'],['2026-11-01T07:00:00Z','2026-11-02T08:00:00Z'],['2026-10-29T06:59:59Z','2026-10-29T07:00:00Z']])
  assert.equal(api.economicDayBoundary(Date.parse(at),'America/Los_Angeles'),Date.parse(end));
});
function harness(){const time=clock(Date.parse('2026-10-29T06:59:59Z'));let a={scope:'A:B:one',localDate:'2026-10-28',timezone:'America/Los_Angeles',serverNow:'2026-10-29T06:59:59Z',receivedAt:time.globals.Date.now()},calls=[];
 let refresh=async after=>{calls.push(after);a={...a,serverNow:new Date(time.globals.Date.now()).toISOString(),receivedAt:time.globals.Date.now(),localDate:local.burrowLocalDay(time.globals.Date.now(),a.timezone)};};
 const c=api.createEconomicDayRefresh({read:()=>a,now:time.globals.Date.now,refresh:after=>refresh(after),schedule:time.globals.setTimeout,cancel:time.globals.clearTimeout});
 return{c,time,calls,get a(){return a;},set a(v){a=v;},set refresh(v){refresh=v;}};
}
test('midnight refreshes once without waiting for a Home polling tick; success schedules next actual day',async()=>{
 const h=harness();h.c.start();h.time.advance(999);assert.equal(h.calls.length,0);h.time.advance(1);await flush();assert.equal(h.calls.length,1);assert.equal(h.a.localDate,'2026-10-29');h.time.advance(1);assert.equal(h.time.timers.size,1);h.c.stop();assert.equal(h.time.timers.size,0);
});
test('stale startup retries without mutating dates or hammering; stop/scope changes fence late refresh work',async()=>{
 const h=harness();h.time.advance(2000);h.refresh=async()=>{h.calls.push(1);throw Error('offline');};h.c.start();await flush();assert.equal(h.calls.length,1);assert.equal(h.a.localDate,'2026-10-28');h.time.advance(59999);await flush();assert.equal(h.calls.length,1);h.time.advance(1);await flush();assert.equal(h.calls.length,2);
 h.c.stop();h.time.advance(120000);assert.equal(h.calls.length,2);assert.equal(h.time.timers.size,0);
 const x=harness();let resolve;x.time.advance(2000);x.refresh=()=>new Promise(r=>{resolve=r;});x.c.start();await flush();x.a={...x.a,scope:'C:D:two'};resolve();await flush();assert.equal(x.time.timers.size,0);
});
test('resume checks a stale anchor immediately, but an invalid timestamp cannot reset quota or loop',async()=>{
 const h=harness();h.c.start();h.c.stop();h.time.advance(2000);h.c.start();await flush();assert.equal(h.calls.length,1);h.c.stop();
 h.a={...h.a,serverNow:'bad'};h.c.start();assert.equal(h.time.timers.size,0);h.c.stop();
});
