// API-only candidate: compare every uploaded file with current production.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
import {deploymentSourceFiles} from './deployment-source-files.mjs';
const[mode,dir]=process.argv.slice(2),root=path.resolve(import.meta.dirname,'..');assert.ok(dir?.startsWith('/private/tmp/burrow-care295.'));
const project='prj_M1hAWoSKmvvq5KVVp2z1waeNK2d4',team='team_LqL9kutCs8amcePuwOnyqrlO';
const allowed=['apps/api/src/app/api/update-profile/route.js','apps/api/src/app/api/user-sync/route.js','apps/api/src/lib/room-care-contract.mjs','packages/domain/src/index.ts','packages/domain/src/profile-name.ts','packages/domain/src/room-care.ts'].sort();
const hash=bytes=>createHash('sha1').update(bytes).digest('hex');
const save=(name,v)=>fs.writeFileSync(`${dir}/${name}.json`,JSON.stringify(v,null,2),{mode:0o600}),read=name=>JSON.parse(fs.readFileSync(`${dir}/${name}.json`));
async function vercel(route){const {token}=JSON.parse(fs.readFileSync('/Users/nihao/Library/Application Support/com.vercel.cli/auth.json'));const r=await fetch('https://api.vercel.com'+route+(route.includes('?')?'&':'?')+'teamId='+team,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});assert.equal(r.status,200,'Vercel read failed: '+route);return r.json();}
function localFiles(snapshot){const map=new Map();function walk(dir,prefix=''){for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(e.name==='.vercel'||e.name==='.gitignore')continue;const file=prefix+e.name;if(e.isDirectory())walk(path.join(dir,e.name),file+'/');else map.set(file,hash(fs.readFileSync(path.join(dir,e.name))));}}walk(snapshot);return map;}
function compare(now,before){for(const file of before.keys())assert.ok(now.has(file),'Removed production file '+file);const diff=[...now].filter(([file,sha])=>sha!==before.get(file)).map(([file])=>file).sort();assert.deepEqual(diff,allowed,'Unexpected source changes');return diff;}
if(mode==='prepare'){
 const p=await vercel('/v9/projects/'+project),d=await vercel('/v13/deployments/'+p.targets.production.id);assert.equal(d.readyState,'READY');
 const tree=await vercel('/v6/deployments/'+d.id+'/files'),before=deploymentSourceFiles(tree);
 const out=JSON.parse(execFileSync(process.execPath,['tools/prepare-api-production-release.mjs','--report='+dir+'/snapshot-report.json'],{cwd:root,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024}));
 const snapshot=out.destination,now=localFiles(snapshot);compare(now,before);
 save('api-before',{id:d.id,url:d.url,crons:p.crons});save('api-before-files',tree);save('admin-before',await vercel('/v4/aliases/novame-monorepo-admin.vercel.app'));
 save('api-snapshot',{snapshot,files:[...now],allowed,baseline:d.id});console.log(JSON.stringify({snapshot,baseline:d.id,sourceFiles:now.size,changedFiles:allowed,shopSupport:out.shopSupport}));
}else if(mode==='candidate'){
 const hosts=[...fs.readFileSync(dir+'/api-deploy.log','utf8').matchAll(/https:\/\/([\w-]+\.vercel\.app)/g)].map(m=>m[1]);assert.ok(hosts.length);
 const d=await vercel('/v13/deployments/'+hosts.at(-1));assert.equal(d.projectId,project);assert.equal(d.readyState,'READY');
 const tree=await vercel('/v6/deployments/'+d.id+'/files'),now=deploymentSourceFiles(tree),snapshot=read('api-snapshot');compare(now,deploymentSourceFiles(read('api-before-files')));
 assert.deepEqual([...now].sort(),snapshot.files.sort(),'Uploaded bytes differ');
 assert.equal((await vercel('/v9/projects/'+project)).targets.production.id,read('api-before').id,'Candidate promoted before source review');
 const result={id:d.id,url:d.url,verifiedFiles:now.size,changedFiles:allowed};save('api-candidate',result);console.log(JSON.stringify(result));
}else if(mode==='live'){
 const c=read('api-candidate'),p=await vercel('/v9/projects/'+project);assert.equal(p.targets.production.id,c.id);
 const alias=await vercel('/v4/aliases/api.soulsayit.com');assert.equal(alias.deploymentId??alias.deployment?.id,c.id);
 const admin=await vercel('/v4/aliases/novame-monorepo-admin.vercel.app'),old=read('admin-before');assert.equal(admin.deploymentId??admin.deployment?.id,old.deploymentId??old.deployment?.id);
 assert.equal(p.crons.disabledAt,null);assert.equal(p.crons.deploymentId,c.id);
 // Vercel legitimately retargets each cron host on promotion. Protect path /
 // schedule and independently require every host to be the verified candidate.
 const cadence=rows=>rows.map(({path,schedule})=>({path,schedule})).sort((a,b)=>a.path.localeCompare(b.path));
 assert.deepEqual(cadence(p.crons.definitions),cadence(read('api-before').crons.definitions));
 for(const job of p.crons.definitions)assert.equal(job.host,c.url);
 const checks=[];for(const[endpoint,method]of[['/api/vnext/bootstrap','GET'],['/api/vnext/command','POST'],['/api/update-profile','POST'],['/api/user-sync','POST']]){
  const r=await fetch('https://api.soulsayit.com'+endpoint,{method,headers:method==='POST'?{'Content-Type':'application/json'}:{},body:method==='POST'?JSON.stringify({userId:'00000000-0000-4000-8000-000000000000',displayName:'Alex',action:'room_care'}):undefined,signal:AbortSignal.timeout(30000)});assert.equal(r.status,401,endpoint);checks.push({endpoint,status:401});}
 const result={...c,domain:'https://api.soulsayit.com',adminUnchanged:true,unchangedCrons:p.crons.definitions.length,authSmoke:checks,verifiedAt:new Date().toISOString()};save('api-live',result);console.log(JSON.stringify(result));
}else throw Error('Use prepare / candidate / live');
