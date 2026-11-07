// UI callbacks only, scoped to native route keys. The route's existing exit
// controller still owns discard, nested steps and protected-flow checks.
const buttons=new Map<string,Map<object,()=>void>>(),guards=new Map<string,Map<object,boolean>>();
const listeners=new Set<()=>void>(),emit=()=>listeners.forEach(fn=>{try{fn();}catch{/* optional edge presentation never blocks a route action */}});
export function subscribeAndroidPageBack(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
export function registerAndroidPageBack(route:string,callback:()=>void){
 const token={},items=buttons.get(route)??new Map();items.set(token,callback);buttons.set(route,items);emit();
 return()=>{items.delete(token);if(!items.size)buttons.delete(route);emit();};
}
export function registerAndroidPageBackGuard(route:string,enabled:boolean){
 const token={},items=guards.get(route)??new Map();items.set(token,enabled);guards.set(route,items);emit();
 return()=>{items.delete(token);if(!items.size)guards.delete(route);emit();};
}
export function androidPageBackAction(route:string){
 if([...guards.get(route)?.values()??[]].includes(false))return undefined;
 return [...buttons.get(route)?.values()??[]].at(-1);
}
