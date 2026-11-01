import {getStorefront} from 'expo-iap';
import {withDeadline} from './async-lifecycle';

export type StorefrontStamp={id:string;revision:number};
/** Display context only, not payment authority. No polling or Home barrier. */
export function createStorefrontState(fetch:()=>Promise<string>,now=Date.now){
 let stamp:StorefrontStamp|null=null,at=0,revision=0,flight:Promise<StorefrontStamp>|null=null;
 const listeners=new Set<()=>void>(),emit=()=>listeners.forEach(fn=>{try{fn();}catch{}});
 const read=()=>stamp&&now()-at<5*60_000?stamp:null;
 return {read,subscribe:(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};},
  reset(){revision++;stamp=null;at=0;flight=null;emit();},
  load(force=false):Promise<StorefrontStamp>{
   if(flight)return flight;
   if(force){revision++;stamp=null;at=0;emit();}
   const cached=read();if(cached)return Promise.resolve(cached);
   stamp=null;emit();const token=revision;
   const request=Promise.resolve().then(fetch).then(id=>{
    if(token!==revision)throw Error('Store region changed. Please retry.');
    if(typeof id!=='string'||!id.trim())throw Error('Store region is temporarily unavailable.');
    stamp={id:id.trim(),revision};at=now();emit();return stamp;
   }).finally(()=>{if(flight===request)flight=null;});
   flight=request;return request;
  }};
}
export const storeFront=createStorefrontState(()=>withDeadline(getStorefront(),10_000));
