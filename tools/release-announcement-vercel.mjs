// Minimal reviewed API/Admin snapshots, verified before promotion.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
import {deploymentSourceFiles} from './deployment-source-files.mjs';
const[mode,dir,kind,host]=process.argv.slice(2),root=path.resolve(import.meta.dirname,'..');assert.ok(dir?.startsWith('/private/tmp/burrow-announcement-release.'));assert.ok(['api','admin'].includes(kind));
const project=kind==='api'?'prj_M1hAWoSKmvvq5KVVp2z1waeNK2d4':'prj_uQSVQISOpSpHUgV6sjO4NEqaDASH';
const allowed=(kind==='api'?['apps/api/src/app/api/announcements/route.js','apps/api/src/app/api/launch-status/route.js','apps/api/src/lib/launch-notice-contract.mjs']:['apps/admin/src/app/admin/announcements/page.tsx','apps/admin/src/lib/announcement-image.ts']).sort();
const save=(n,v)=>fs.writeFileSync(`${dir}/${kind}-${n}.json`,JSON.stringify(v,null,2),{mode:0o600}),read=n=>JSON.parse(fs.readFileSync(`${dir}/${kind}-${n}.json`));
const hash=b=>createHash('sha1').update(b).digest('hex');
async function api(route){const{token}=JSON.parse(fs.readFileSync('/Users/nihao/Library/Application Support/com.vercel.cli/auth.json'));const r=await fetch('https://api.vercel.com'+route+(route.includes('?')?'&':'?')+'teamId=team_LqL9kutCs8amcePuwOnyqrlO',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});assert.equal(r.status,200,route);return r.json();}
function localFiles(base){const out=new Map();const walk=(base,prefix='')=>{for(const e of fs.readdirSync(base,{withFileTypes:true})){
 if(e.name==='.vercel'||e.name==='.gitignore')continue;const file=prefix+e.name;assert.ok(!e.isSymbolicLink());
 if(e.isDirectory())walk(path.join(base,e.name),file+'/');else{assert.ok(!file.startsWith('apps/mobile/')&&!file.startsWith('outputs/')&&!file.split('/').some(p=>p.startsWith('.env'))&&!/\.(p8|p12|pem|key|mobileprovision|ipa|log|zip)$/.test(file));out.set(file,hash(fs.readFileSync(path.join(base,e.name))));}
 }};walk(base);return out;}
function compare(now,old){assert.deepEqual([...old.keys()].filter(k=>!now.has(k)),[],'Production file removed');const changed=[...now].filter(([f,h])=>old.get(f)!==h).map(([f])=>f).sort();assert.ok(changed.length>0,'No announcement changes');assert.deepEqual(changed.filter(file=>!allowed.includes(file)),[],'Unreviewed deployment changes');return changed;}
if(mode==='prepare'){
 const p=await api('/v9/projects/'+project),d=await api('/v13/deployments/'+p.targets.production.id);assert.equal(d.readyState,'READY');
 const tree=await api('/v6/deployments/'+d.id+'/files');save('before',{id:d.id,url:d.url,crons:p.crons});save('before-files',tree);
 const tool=kind==='api'?'tools/prepare-api-production-release.mjs':'tools/prepare-admin-production-release.mjs';
 const snapshot=JSON.parse(execFileSync(process.execPath,[tool],{cwd:root,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024}));
 const now=localFiles(snapshot.destination),changed=compare(now,deploymentSourceFiles(tree));save('snapshot',{...snapshot,files:[...now]});
 console.log(JSON.stringify({kind,destination:snapshot.destination,files:now.size,changed,baseline:d.id}));
}else if(mode==='candidate'){
 assert.match(host??'',/^[\w-]+\.vercel\.app$/);const d=await api('/v13/deployments/'+host);assert.equal(d.projectId,project);assert.equal(d.readyState,'READY');
 const now=deploymentSourceFiles(await api('/v6/deployments/'+d.id+'/files')),changed=compare(now,deploymentSourceFiles(read('before-files')));assert.deepEqual([...now].sort(),read('snapshot').files.sort());
 assert.equal((await api('/v9/projects/'+project)).targets.production.id,read('before').id,'Premature promotion');save('candidate',{id:d.id,url:d.url,verifiedFiles:now.size,changed});console.log(JSON.stringify(read('candidate')));
}else if(mode==='live'){
 const c=read('candidate'),p=await api('/v9/projects/'+project);assert.equal(p.targets.production.id,c.id);const domain=kind==='api'?'api.soulsayit.com':'novame-monorepo-admin.vercel.app';
 const a=await api('/v4/aliases/'+domain);assert.equal(a.deploymentId??a.deployment?.id,c.id);const checks=[];
 if(kind==='api'){
  const cadence=rows=>rows.map(({path,schedule})=>({path,schedule})).sort((a,b)=>a.path.localeCompare(b.path));
  assert.equal(p.crons.disabledAt,null);assert.equal(p.crons.deploymentId,c.id);assert.deepEqual(cadence(p.crons.definitions),cadence(read('before').crons.definitions));for(const j of p.crons.definitions)assert.equal(j.host,c.url);
  for(const[endpoint,method]of[['/api/vnext/bootstrap','GET'],['/api/vnext/command','POST'],['/api/update-profile','POST']]){const r=await fetch('https://'+domain+endpoint,{method,headers:method==='POST'?{'Content-Type':'application/json'}:{},body:method==='POST'?JSON.stringify({userId:'00000000-0000-4000-8000-000000000000',displayName:'Alex',action:'room_care'}):undefined,signal:AbortSignal.timeout(30000)});assert.equal(r.status,401,endpoint);checks.push({endpoint,status:r.status});}
 }else{
  const status=execFileSync('curl',['--silent','--show-error','--location','--connect-timeout','10','--max-time','30','--output','/dev/null','--write-out','%{http_code}','https://'+domain+'/admin/login'],{encoding:'utf8',timeout:35000}).trim();assert.equal(status,'200');checks.push({endpoint:'/admin/login',status:200});
 }
 const result={...c,domain:'https://'+domain,checks,unchangedCronCount:kind==='api'?p.crons.definitions.length:undefined,verifiedAt:new Date().toISOString()};save('live',result);console.log(JSON.stringify(result));
}else throw Error('Use prepare/candidate/live');
