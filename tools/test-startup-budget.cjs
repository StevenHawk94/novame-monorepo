const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,clock}=require('./lifecycle-test-utils.cjs');
function harness(){const time=clock();return {time,api:load('apps/mobile/src/lib/home-entry-readiness.ts',{},time.globals)};}
test('cold root, auth and Home share the original absolute deadline, even if Home mounts late',()=>{
 const {time,api}=harness(),budget=api.beginColdLaunchBudget();
 time.advance(3100);api.beginHomeEntry({target:'home'});api.releaseColdLaunchBudget();
 assert.equal(api.getHomeEntryState().startedAt,budget.startedAt);assert.equal(api.homeEntryRemainingMs(),1900);
 time.advance(1900);assert.equal(api.homeEntryRemainingMs(),0);
 api.beginHomeEntry({target:'friends'});assert.equal(api.homeEntryRemainingMs(),0,'redirect cannot restart the budget');
});
test('only a pre-deadline confirmed unread announcement extends to ten seconds TOTAL',()=>{
 const {time,api}=harness(),budget=api.beginColdLaunchBudget();api.beginHomeEntry();
 time.advance(4200);assert.equal(api.extendLaunchBudgetForAnnouncement(budget),true);
 assert.equal(api.homeEntryRemainingMs(),5800);time.advance(5800);assert.equal(api.homeEntryRemainingMs(),0);
 assert.equal(api.extendLaunchBudgetForAnnouncement(budget),false);
});
test('a late or settled signal never extends or re-covers an already released entry',()=>{
 for(const settled of [true,false]){const {time,api}=harness(),budget=api.beginColdLaunchBudget();
  if(settled)budget.settled=true;else time.advance(5000);
  assert.equal(api.extendLaunchBudgetForAnnouncement(budget),false);assert.equal(budget.deadlineAt,budget.startedAt+5000);
 }
});
test('onboarding and later independent entries get their own budget, not an expired cold launch',()=>{
 const {time,api}=harness();api.beginColdLaunchBudget();api.releaseColdLaunchBudget();time.advance(60000);
 api.beginHomeEntry();assert.equal(api.homeEntryRemainingMs(),5000);
 api.timeoutHomeEntry(api.getHomeEntryState().attempt);time.advance(1000);api.beginHomeEntry();assert.equal(api.homeEntryRemainingMs(),5000);
});
