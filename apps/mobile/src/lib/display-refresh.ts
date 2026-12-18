/**
 * Same-version readers share one preparation. Only the latest revision in
 * each slot may commit. Payloads stay in the owning controller. Superseding
 * one read never cancels another user's work, or a transaction.
 */
export function createDisplayRefresh(){
  const flights=new Map<string,{version:string;promise:Promise<void>}>();
  function run<T>(slot:string,version:string,read:()=>Promise<T>,valid:()=>boolean,commit:(value:T)=>void){
    const active=flights.get(slot);
    if(active?.version===version)return active.promise;
    const entry={version,promise:Promise.resolve()};
    flights.set(slot,entry);
    entry.promise=(async()=>{
      try{
        if(!valid())return;
        const prepared=await read();
        if(flights.get(slot)===entry&&valid())commit(prepared);
      }finally{if(flights.get(slot)===entry)flights.delete(slot);}
    })();
    return entry.promise;
  }
  return {run,clear:()=>flights.clear()};
}
