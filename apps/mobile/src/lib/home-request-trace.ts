// One in-memory sample, carried on the next normal Home read. No telemetry
// request, persistence, account identifier, raw exception or URL.
type Phase='auth'|'fetch'|'body'|'decode';
let pending:string|undefined;
export function clearHomeTrace(){pending=undefined;}
export function homeTrace(kind:'read'|'action',uuid:()=>string){
  const started=Date.now();
  let phase:Phase='auth',id='';
  try{id=uuid().replace(/-/g,'').slice(0,16);}catch{/* Diagnostics must never block work. */}
  const headers:Record<string,string>={};
  if(/^[0-9a-f]{16}$/.test(id))headers['X-Burrow-Trace']=id;
  const previous=kind==='read'?pending:undefined;
  if(previous)headers['X-Burrow-Previous']=previous;
  const ms=()=>Math.min(99999,Math.max(0,Date.now()-started));
  let auth=0,first=0;
  return {
    options:{headers,onStage(next:Phase){
      phase=next;
      if(next==='fetch')auth=ms();
      if(next==='body')first=ms();
    }},
    finish(error?:unknown){
      if(!headers['X-Burrow-Trace'])return;
      if(!error&&previous===pending)pending=undefined;
      const total=ms();
      if(!error&&total<2000)return;
      const code=(error as {message?:string}|undefined)?.message;
      const outcome=!error?'slow':code==='Operation timed out'?'timeout':
        (error as {kind?:string}).kind==='http'?'http':'failed';
      // Do not replace a useful failure with a slow success.
      if(error||!pending)pending=[id,kind,phase,outcome,auth,first,total].join('.');
    },
  };
}
