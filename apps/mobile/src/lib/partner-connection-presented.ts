import {storage} from './storage';
import {kPartnerConnectionPresented} from '../shared/storage/keys';
import {sessionUserId,subscribeSessionIdentity} from './session-lifecycle';

/** Presentation receipts only. Never a source of pair access or membership. */
export function createPartnerConnectionJournal(deps:{owner:()=>string|null|undefined;read:()=>string|undefined;write:(value:string)=>void}) {
  let cached:{owner:string;seen:string[]}|null=null;
  const current=(owner:string)=>{
    if(!owner||deps.owner()!==owner)return null;
    if(cached?.owner===owner)return cached;
    try {const saved=JSON.parse(deps.read()??'null');
      if(saved?.owner===owner&&Array.isArray(saved.seen)&&saved.seen.length<=32&&saved.seen.every((s:unknown)=>typeof s==='string'&&s.length<300))cached=saved;
    }catch{}
    return cached?.owner===owner?cached:(cached={owner,seen:[]});
  };
  const persist=(row:{owner:string;seen:string[]})=>{
    cached=row;
    try{deps.write(JSON.stringify(row));}catch{/* Keep session suppression; cold restoration never announces an old pair. */}
  };
  const mark=(owner:string,partner:string,version?:string)=>{
    const row=current(owner);if(!row||!partner)return false;
    const key=`${partner}:${version||'pending'}`;
    if(!row.seen.includes(key)||(version&&row.seen.includes(`${partner}:pending`)))persist({owner,seen:[...row.seen.filter(k=>k!==`${partner}:pending`&&k!==key),key].slice(-32)});
    return true;
  };
  const has=(owner:string,partner:string,version:string)=>{
    const row=current(owner);if(!row)return false;
    if(row.seen.includes(`${partner}:${version}`)){if(version!=='pending'&&row.seen.includes(`${partner}:pending`))mark(owner,partner,version);return true;}
    // Onboarding can show its confirmed success before the first room DTO.
    // Bind that one handoff to the first authoritative version, not a new event.
    if(row.seen.includes(`${partner}:pending`)){mark(owner,partner,version);return true;}
    return false;
  };
  return {mark,has,claim(owner:string,partner:string,version:string){if(has(owner,partner,version))return false;return mark(owner,partner,version);},reset(){cached=null;}};
}
export const partnerConnectionPresented=createPartnerConnectionJournal({owner:sessionUserId,
  read:()=>storage.getString(kPartnerConnectionPresented.name),write:value=>storage.set(kPartnerConnectionPresented.name,value)});
subscribeSessionIdentity(()=>partnerConnectionPresented.reset());
