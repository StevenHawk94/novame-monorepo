/** Narrow adapter for identity and optional message ID on the ONE owner of the authenticated Burrow
 * transport. Feature consumers never subscribe/close that shared channel. */
const listeners=new Set<{user:string;run:()=>void;id?:string}>();
export function subscribePlushieTouchSignal(user:string,run:()=>void,id?:string){const item={user,run,id};listeners.add(item);return()=>{listeners.delete(item);};}
export function notifyPlushieTouchSignal(user:string,id?:string){for(const item of listeners)if(item.user===user&&(!id||id===item.id))try{item.run();}catch{}}
