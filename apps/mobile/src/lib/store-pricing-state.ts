/** Display readiness only. This cache cannot authorize a purchase or Plus. */
import type {StorefrontStamp} from './storefront-state';
type Scope={read():StorefrontStamp|null;load(force?:boolean):Promise<StorefrontStamp>;subscribe(fn:()=>void):()=>void};
export function createStorePricingState<T>(fetch:(scope?:StorefrontStamp,force?:boolean)=>Promise<T>,now=Date.now,maxAge=5*60_000,scope?:Scope,canReuse:(pricing:T)=>boolean=()=>true) {
  type Snapshot={pricing:T|null;status:'idle'|'loading'|'ready'|'error'};
  let snapshot:Snapshot={pricing:null,status:'idle'},generation=0,at=0;
  let flight:Promise<T|null>|null=null;
  let quoteScope:StorefrontStamp|null=null,requestScope:StorefrontStamp|null=null,hidden:Snapshot|null=null,hiddenFrom:Snapshot|null=null;
  const listeners=new Set<()=>void>();
  const publish=(next:Snapshot)=>{snapshot=next;listeners.forEach(fn=>{try{fn();}catch{/* One display observer cannot invalidate the store result. */}});};
  const reset=()=>{generation++;flight=null;at=0;quoteScope=null;requestScope=null;publish({pricing:null,status:'idle'});};
  const valid=()=>!scope||quoteScope!==null&&quoteScope===scope.read();
  scope?.subscribe(()=>{
    if(requestScope&&requestScope!==scope.read())reset();
    else listeners.forEach(fn=>{try{fn();}catch{}});
  });
  return {
    read:()=>{
      if(!snapshot.pricing||valid())return snapshot;
      if(hiddenFrom!==snapshot){hiddenFrom=snapshot;hidden={pricing:null,status:snapshot.status==='error'?'error':snapshot.status==='loading'?'loading':'idle'};}
      return hidden!;
    },
    subscribe:(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};},
    reset,
    load(force=false):Promise<T|null>{
      if(flight)return flight;
      if(!force&&snapshot.pricing&&valid()&&canReuse(snapshot.pricing)&&now()-at<maxAge)return Promise.resolve(snapshot.pricing);
      const token=generation;
      publish({pricing:force?null:snapshot.pricing,status:'loading'});
      const request=Promise.resolve().then(async()=>{
        const context=scope?await scope.load(force):undefined;
        if(token!==generation)throw Error('Store price request was superseded.');
        requestScope=context??null;
        const result=await fetch(context,force);
        if(scope&&context!==scope.read())throw Error('Store region changed. Please retry.');
        return {result,context};
      }).then(({result:pricing,context})=>{
        if(token!==generation)return null;
        quoteScope=context??null;at=now();publish({pricing,status:'ready'});return pricing;
      }).catch(()=>{if(token===generation)publish({pricing:null,status:'error'});return null;})
        .finally(()=>{if(flight===request){flight=null;requestScope=null;}});
      flight=request;return request;
    },
  };
}
