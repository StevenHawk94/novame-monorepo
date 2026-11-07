// User-authorized Surprise 309 animation-only release; no App or Admin deployment.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
import {deploymentSourceFiles} from './deployment-source-files.mjs';
const[mode,dir,host]=process.argv.slice(2),kind='api',root=path.resolve(import.meta.dirname,'..');assert.ok(dir?.startsWith('/private/tmp/burrow-surprise309-release.'));assert.ok(['api','admin'].includes(kind));
const project=kind==='api'?'prj_M1hAWoSKmvvq5KVVp2z1waeNK2d4':'prj_uQSVQISOpSpHUgV6sjO4NEqaDASH';
const allowed=['apps/api/src/app/api/vnext/surprise/route.js','apps/api/src/lib/burrow-surprise.mjs'];
const save=(n,v)=>fs.writeFileSync(`${dir}/${kind}-${n}.json`,JSON.stringify(v,null,2),{mode:0o600}),read=n=>JSON.parse(fs.readFileSync(`${dir}/${kind}-${n}.json`));
async function api(route){const{token}=JSON.parse(fs.readFileSync('/Users/nihao/Library/Application Support/com.vercel.cli/auth.json'));const r=await fetch('https://api.vercel.com'+route+(route.includes('?')?'&':'?')+'teamId=team_LqL9kutCs8amcePuwOnyqrlO',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});assert.equal(r.status,200,route);return r.json();}
function localFiles(base){const out=new Map();function walk(base,prefix=''){for(const e of fs.readdirSync(base,{withFileTypes:true})){
 if(e.name==='.vercel'||e.name==='.gitignore')continue;assert.ok(!e.isSymbolicLink());const file=prefix+e.name;
 if(e.isDirectory())walk(path.join(base,e.name),file+'/');else{assert.ok(!file.startsWith('apps/mobile/')&&!file.startsWith('outputs/')&&!file.split('/').some(p=>p.startsWith('.env'))&&!/\.(p8|p12|pem|key|mobileprovision|ipa|log|zip)$/.test(file));out.set(file,createHash('sha1').update(fs.readFileSync(path.join(base,e.name))).digest('hex'));}
 }}walk(base);return out;}
function compare(now,old){assert.deepEqual([...old.keys()].filter(k=>!now.has(k)),[],'Unexpected production source removal');const changed=[...now].filter(([f,h])=>old.get(f)!==h).map(([f])=>f).sort();assert.deepEqual(changed,allowed,'Unreviewed version-release changes');return changed;}
if(mode==='prepare'){
 const p=await api('/v9/projects/'+project),d=await api('/v13/deployments/'+p.targets.production.id);assert.equal(d.readyState,'READY');
 const tree=await api('/v6/deployments/'+d.id+'/files');save('before',{id:d.id,url:d.url,crons:p.crons});save('before-files',tree);
 const tool=kind==='api'?'tools/prepare-api-production-release.mjs':'tools/prepare-admin-production-release.mjs';
 const snapshot=JSON.parse(execFileSync(process.execPath,[tool],{cwd:root,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024}));
 const productionLock=path.join(dir,kind+'-production-pnpm-lock.yaml');
 const lockUid=deploymentSourceFiles(tree).get('pnpm-lock.yaml');
 const lockReply=await api('/v8/deployments/'+d.id+'/files/'+lockUid),lockBytes=Buffer.from(lockReply.data,'base64');
 assert.equal(createHash('sha1').update(lockBytes).digest('hex'),lockUid);
 fs.writeFileSync(productionLock,lockBytes,{mode:0o600});fs.copyFileSync(productionLock,path.join(snapshot.destination,'pnpm-lock.yaml'));
 // Preserve the production root dependency contract too: pending root pnpm SVG
 // patch metadata belongs only to the separately archived mobile application.
 const rootUid=deploymentSourceFiles(tree).get('package.json'),rootReply=await api('/v8/deployments/'+d.id+'/files/'+rootUid),rootBytes=Buffer.from(rootReply.data,'base64');
 assert.equal(createHash('sha1').update(rootBytes).digest('hex'),rootUid);
 fs.writeFileSync(path.join(dir,kind+'-production-package.json'),rootBytes,{mode:0o600});fs.copyFileSync(path.join(dir,kind+'-production-package.json'),path.join(snapshot.destination,'package.json'));
 // The mobile-only domain export is unnecessary for these two self-contained
 // API files. Retain the exact production shared entry; do not ship unrelated
 // local workspace edits just because the generic preparer copied them.
 const shared='packages/domain/src/index.ts',sharedUid=deploymentSourceFiles(tree).get(shared);
 assert.ok(sharedUid);const sharedReply=await api('/v8/deployments/'+d.id+'/files/'+sharedUid),sharedBytes=Buffer.from(sharedReply.data,'base64');
 assert.equal(createHash('sha1').update(sharedBytes).digest('hex'),sharedUid);fs.writeFileSync(path.join(snapshot.destination,shared),sharedBytes);
 const mobileOnly='packages/domain/src/surprise-animation.ts';assert.ok(!deploymentSourceFiles(tree).has(mobileOnly));fs.rmSync(path.join(snapshot.destination,mobileOnly));
 const now=localFiles(snapshot.destination);compare(now,deploymentSourceFiles(tree));save('snapshot',{...snapshot,files:[...now]});console.log(JSON.stringify({kind,destination:snapshot.destination,files:now.size,changed:allowed,baseline:d.id}));
}else if(mode==='candidate'){
 assert.match(host??'',/^[\w-]+\.vercel\.app$/);const d=await api('/v13/deployments/'+host);assert.equal(d.projectId,project);assert.equal(d.readyState,'READY');
 const now=deploymentSourceFiles(await api('/v6/deployments/'+d.id+'/files'));compare(now,deploymentSourceFiles(read('before-files')));assert.deepEqual([...now].sort(),read('snapshot').files.sort());
 assert.equal((await api('/v9/projects/'+project)).targets.production.id,read('before').id,'Premature promotion');save('candidate',{id:d.id,url:d.url,verifiedFiles:now.size,changed:allowed});console.log(JSON.stringify(read('candidate')));
}else if(mode==='live'){
 const c=read('candidate'),p=await api('/v9/projects/'+project);assert.equal(p.targets.production.id,c.id);const domain=kind==='api'?'api.soulsayit.com':'novame-monorepo-admin.vercel.app';
 const a=await api('/v4/aliases/'+domain);assert.equal(a.deploymentId??a.deployment?.id,c.id);const checks=[];
 if(kind==='api'){
  const cadence=rows=>rows.map(({path,schedule})=>({path,schedule})).sort((a,b)=>a.path.localeCompare(b.path));
  assert.equal(p.crons.disabledAt,null);assert.equal(p.crons.deploymentId,c.id);assert.deepEqual(cadence(p.crons.definitions),cadence(read('before').crons.definitions));for(const j of p.crons.definitions)assert.equal(j.host,c.url);
  for(const[endpoint,method]of[['/api/vnext/bootstrap','GET'],['/api/vnext/command','POST'],['/api/update-profile','POST'],['/api/vnext/surprise','GET'],['/api/cron/surprise-cleanup','GET']]){const r=await fetch('https://'+domain+endpoint,{method,headers:method==='POST'?{'Content-Type':'application/json'}:{},body:method==='POST'?JSON.stringify({userId:'00000000-0000-4000-8000-000000000000',displayName:'Alex',action:'room_care'}):undefined,signal:AbortSignal.timeout(30000)});assert.equal(r.status,401,endpoint);checks.push({endpoint,status:r.status});}
 }else{
  const status=execFileSync('curl',['--silent','--show-error','--location','--connect-timeout','10','--max-time','30','--output','/dev/null','--write-out','%{http_code}','https://'+domain+'/admin/login'],{encoding:'utf8',timeout:35000}).trim();assert.equal(status,'200');checks.push({endpoint:'/admin/login',status:200});
 }
 const r={...c,domain:'https://'+domain,checks,unchangedCronCount:kind==='api'?p.crons.definitions.length:undefined,verifiedAt:new Date().toISOString()};save('live',r);console.log(JSON.stringify(r));
}else throw Error('Use prepare/candidate/live');
