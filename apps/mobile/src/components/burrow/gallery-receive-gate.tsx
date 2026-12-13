import {useEffect} from 'react';
import {AppState} from 'react-native';
import {useGalleryScope} from '@/lib/gallery-scope';
import {sessionEpoch,sessionUserId} from '@/lib/session-lifecycle';

/** Capture a paired account's available relays even before its first Gallery visit. */
export function GalleryReceiveGate(){
 const generation=useGalleryScope();
 useEffect(()=>{
  if(!generation)return;
  let live=true,timer:ReturnType<typeof setTimeout>;
  let idle:ReturnType<typeof setTimeout>,unsub:(()=>void)|undefined;
  const warm=()=>{
   clearTimeout(idle);
   idle=setTimeout(()=>{
    const owner=sessionUserId(),epoch=sessionEpoch();
    if(!live||!owner||AppState.currentState!=='active')return;
    void import('@/lib/gallery-warm').then(m=>live?m.warmGallery(owner,epoch):undefined).catch(()=>{});
   },400);
  };
  const run=()=>{
   warm();
   clearTimeout(timer);
   timer=setTimeout(async()=>{
    const owner=sessionUserId();
    if(!live||!owner||AppState.currentState!=='active')return;
    const scope={owner,generation,epoch:sessionEpoch()};
    try{
     const gallery=await import('@/lib/gallery');
     if(!live)return;
     unsub??=gallery.subscribeGalleryArchive(owner,warm);
     await gallery.syncGallery(scope);
     if(live&&gallery.readArchive(owner).jobs.some(job=>job.generation===generation))
      await gallery.deliverBatch(scope);
    }catch{/* The next foreground or Gallery visit retries the same local intents. */}
   },3500);
  };
  run();
  const sub=AppState.addEventListener('change',state=>{if(state==='active')run();});
  return()=>{live=false;clearTimeout(timer);clearTimeout(idle);unsub?.();sub.remove();};
 },[generation]);
 return null;
}
