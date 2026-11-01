const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const sql=fs.readFileSync('supabase/migrations/20261030000294_replace_temporary_test_pair.sql','utf8');
test('294 replaces only the approved three identities and preserves the original expiry ceiling',()=>{
 assert.deepEqual([...new Set(sql.match(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/g))].sort(),[
  '08bf6e16-663e-465a-9641-1327a37cacb9','36b75655-a89b-45dd-b232-a35db4efe502','4d95e1b8-09e9-4904-aaaa-5e564dabb603']);
 assert.match(sql,/and not enabled/);assert.match(sql,/expires_at<='2026-11-04 16:29:48\.916233Z'/);
 assert.match(sql,/Approved replacement relationship changed/);assert.match(sql,/Original temporary permission changed/);
 assert.doesNotMatch(sql,/create(?: or replace)? function|grant |disable row level security|delete from/i);
});
test('294 changes configuration and admission constraints, never identities, entitlements, quota or assets',()=>{
 assert.deepEqual([...sql.matchAll(/(?:update|insert into) public\.(\w+)/g)].map(m=>m[1]),['burrow_temporary_test_pair','burrow_temporary_test_pair']);
 assert.equal((sql.match(/drop constraint/g)||[]).length,2);assert.match(sql,/lock_timeout='5s'/);assert.match(sql,/statement_timeout='60s'/);
 assert.doesNotMatch(sql,/interval '7 days'|interval '168 hours'|cron\.schedule|alter table public\.profiles/i);
});
test('294 protected release verifies all rows, function definitions and existing permissions before commit',async()=>{
 const {test294Transaction}=await import('./release-test-pair294.mjs');
 const transaction=test294Transaction({pairVersion:'a'.repeat(32),constraints:Array.from({length:11},(_,i)=>({table:'burrow_temporary_test_pair',name:'constraint'+i,definition:'CHECK (true)'}))});
 for(const message of ['Reviewed pair version changed','Reviewed permission constraint changed','Protected rows changed','Function changed','Existing permissions changed','Permission boundary failed'])assert.ok(transaction.includes(message));
 assert.match(transaction,/begin isolation level repeatable read/);assert.match(transaction,/schema_migrations\(version,name,statements\)/);
 assert.ok(transaction.indexOf('Protected rows changed')<transaction.indexOf('insert into supabase_migrations'));
});
