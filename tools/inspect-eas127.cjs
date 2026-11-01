// Read-only status for the exact requested builds and their bound submissions.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const dir=process.argv[2];assert.ok(dir?.startsWith('/private/tmp/burrow-release127.'));
const cli=path.join(execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim(),'eas-cli/build');
const SessionManager=require(cli+'/user/SessionManager').default;
const {createGraphqlClient}=require(cli+'/commandUtils/context/contextUtils/createGraphqlClient');
const {BuildQuery}=require(cli+'/graphql/queries/BuildQuery');
const session=new SessionManager({setActor(){}}),client=createGraphqlClient({accessToken:session.getAccessToken(),sessionSecret:session.getSessionSecret()});
(async()=>{
 for(const kind of ['ios','android']){
  const request=path.join(dir,kind+'-build-request.json');if(!fs.existsSync(request))continue;
  const rows=JSON.parse(fs.readFileSync(request)),id=(Array.isArray(rows)?rows[0]:rows).id;assert.match(id,/^[a-f0-9-]{36}$/);
  const r=await BuildQuery.withSubmissionsByIdAsync(client,id,{useCache:false});
  assert.equal(r.appVersion,'1.0.27');assert.equal(r.platform,kind.toUpperCase());assert.equal(r.distribution,'STORE');assert.equal(r.buildProfile,'production');assert.equal(r.project.id,'734e8969-2007-4fba-ad80-e3e04beaaa68');
  if(kind==='android')assert.equal(r.submissions.length,0,'Android must not be uploaded to Google Play');
  if(kind==='ios')for(const s of r.submissions)assert.equal(s.iosConfig.ascAppIdentifier,'6763723281');
  fs.writeFileSync(path.join(dir,kind+'-build-current.json'),JSON.stringify(r,null,2),{mode:0o600});
  let lastPhase;
  if(process.argv.includes('--phase')&&r.logFiles.length){
   const response=await fetch(r.logFiles.at(-1),{signal:AbortSignal.timeout(30000)});assert.equal(response.status,200);
   const body=await response.text();fs.writeFileSync(path.join(dir,kind+'-cloud-current.log'),body,{mode:0o600});
   for(const line of body.split('\n'))try{const event=JSON.parse(line);if(/^[A-Z_]+$/.test(event.phase))lastPhase=event.phase;}catch{}
  }
  console.log(JSON.stringify({kind,id:r.id,status:r.status,lastPhase,version:r.appVersion,build:r.appBuildVersion,error:r.error,submission:r.submissions.map(s=>({id:s.id,status:s.status,error:s.error})),artifact:r.status==='FINISHED'?r.artifacts.buildUrl:undefined}));
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
