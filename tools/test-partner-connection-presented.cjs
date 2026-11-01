const{test}=require('node:test'),assert=require('node:assert/strict');
const{load}=require('./lifecycle-test-utils.cjs');
const{createPartnerConnectionJournal:create}=load('apps/mobile/src/lib/partner-connection-presented.ts',{
 './storage':{storage:{}},'../shared/storage/keys':{kPartnerConnectionPresented:{name:'test'}},
 './session-lifecycle':{sessionUserId:()=>null,subscribeSessionIdentity(){}},
});
test('one shared claim survives restart; different generation remains eligible and identities cannot share it',()=>{
 let owner='A',disk;const deps={owner:()=>owner,read:()=>disk,write:v=>disk=v},a=create(deps);
 assert.equal(a.claim('A','B','one'),true);assert.equal(a.claim('A','B','one'),false);
 const restarted=create(deps);assert.equal(restarted.claim('A','B','one'),false);assert.equal(restarted.claim('A','B','two'),true);
 owner='C';assert.equal(restarted.has('A','B','two'),false);assert.equal(restarted.claim('C','B','two'),true);
});
test('onboarding handoff binds once to the verified generation, without suppressing a later real rematch',()=>{
 let disk;const a=create({owner:()=> 'A',read:()=>disk,write:v=>disk=v});
 a.mark('A','B');assert.equal(a.has('A','B','one'),true);assert.equal(a.has('A','B','two'),false);
 assert.equal(a.claim('A','B','two'),true);assert.equal(JSON.parse(disk).seen.some(k=>k.endsWith(':pending')),false);
});
test('a repeated pending handoff for an already known generation is consumed, never hiding the next real rematch',()=>{
 let disk;const a=create({owner:()=> 'A',read:()=>disk,write:v=>disk=v});
 a.mark('A','B','one');a.mark('A','B');
 assert.equal(a.has('A','B','one'),true);assert.equal(JSON.parse(disk).seen.includes('B:pending'),false);
 assert.equal(a.claim('A','B','two'),true);
});
test('bounded corrupt cache and disk failures cannot grant access, block navigation, or repeat in the same runtime',()=>{
 const a=create({owner:()=> 'A',read:()=>'{bad',write:()=>{throw Error('disk full');}});
 assert.equal(a.claim('A','B','one'),true);assert.equal(a.claim('A','B','one'),false);
 for(let n=0;n<80;n++)a.mark('A','B',String(n));assert.equal(a.has('A','B','79'),true);
});
