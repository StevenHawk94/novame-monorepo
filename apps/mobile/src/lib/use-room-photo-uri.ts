import {useCallback,useEffect,useRef,useState} from 'react';
import {AppState} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {cachedRoomPhotoUri,invalidateRoomPhotoCache,loadRoomPhoto,roomPhotoFileIsValid} from './burrow-room-photo-cache';
import {sessionEpoch,subscribeSessionIdentity} from './session-lifecycle';
import {displayedRoomPhoto,forgetDisplayedRoomPhoto,markRoomPhotoDisplayed,reconcileRoomPhotoFailure,
 roomPhotoDisplayKey,subscribeRoomPhotoDisplay,type DisplayPhoto} from './room-photo-display';

/** One private file resolver. Only live room surfaces opt into last-good
 * replacement; immutable history/Touch Note photos never borrow a room face. */
export function useRoomPhotoResource(photo?:DisplayPhoto,resolveUrl?:()=>Promise<string>,currentResource?:()=>boolean,
 {room=false,passive=false}:{room?:boolean;passive?:boolean}={}){
 const key=photo?`${photo.id}:${photo.updatedAt}`:'';
 const scope=room?roomPhotoDisplayKey(photo):'';
 const [,update]=useState(0);
 const [resolved,setResolved]=useState<{key:string;scope:string;uri:string}|null>(()=>{
  const uri=photo?cachedRoomPhotoUri(photo):null;return uri?{key,scope,uri}:null;
 });
 const [retry,setRetry]=useState(0),failures=useRef(0),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const visible=room?displayedRoomPhoto(photo):null;
 const candidate=(resolved?.key===key&&resolved.scope===scope?resolved.uri:null)??(!room&&photo?cachedRoomPhotoUri(photo):null);
 const uri=room?visible?.uri??null:candidate;
 const pendingUri=room&&scope&&candidate!==uri?candidate:null;
 const currentView=useRef({key,scope});currentView.current={key,scope};
 const mounted=useRef(true),epoch=sessionEpoch();
 const focused=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>room?subscribeRoomPhotoDisplay(()=>update(n=>n+1)):undefined,[room]);
 useEffect(()=>{failures.current=0;return()=>{if(timer.current)clearTimeout(timer.current);};},[key,scope]);
 useFocusEffect(useCallback(()=>{
  focused.current=true;
  return()=>{focused.current=false;};
 },[]));
 useFocusEffect(useCallback(()=>{
  if(!photo||room&&!scope||passive)return;
  let live=true,request=0;const epoch=sessionEpoch();
  const current=(own:number)=>live&&own===request&&epoch===sessionEpoch()
   &&(!room||scope===roomPhotoDisplayKey(photo))&&(currentResource?.()??true);
  const read=()=>{
   const own=++request;if(!photo||AppState.currentState!=='active')return;
   // A shared download may warm the cache after THIS view leaves. Only true
   // identity/room revocation cancels its file publication, not one subscriber.
   void loadRoomPhoto(photo,resolveUrl,()=>epoch===sessionEpoch()&&(!room||scope===roomPhotoDisplayKey(photo))&&(currentResource?.()??true)).then(next=>{if(current(own))setResolved({key,scope,uri:next});}).catch(error=>{
    if(!current(own))return;
    setResolved(null);if(room)reconcileRoomPhotoFailure(error);
    if(failures.current++<2)timer.current=setTimeout(()=>{timer.current=null;if(current(own))read();},1000*failures.current);
   });
  };
  read();const identity=subscribeSessionIdentity(()=>{request++;setResolved(null);});
  const app=AppState.addEventListener('change',state=>{if(state==='active')read();else request++;});
  return()=>{live=false;request++;identity();app.remove();if(timer.current)clearTimeout(timer.current);timer.current=null;};
 },[key,scope,retry,room,passive,resolveUrl,currentResource]));
 const onLoad=(loaded:string)=>{
  if(!mounted.current||epoch!==sessionEpoch()||!room||!photo||loaded!==pendingUri||currentView.current.key!==key||currentView.current.scope!==scope||scope!==roomPhotoDisplayKey(photo))return;
  markRoomPhotoDisplayed(photo,loaded);
 };
 const onError=(event?:unknown)=>{
  const failed=typeof event==='string'?event:undefined;
  if(!mounted.current||epoch!==sessionEpoch()||currentView.current.key!==key||currentView.current.scope!==scope||room&&scope!==roomPhotoDisplayKey(photo))return;
  if(!focused.current||AppState.currentState!=='active')return;
  const broken=failed&&visible?.uri===failed?visible.photo:photo;
  const current=()=>mounted.current&&focused.current&&AppState.currentState==='active'&&epoch===sessionEpoch()
   &&currentView.current.key===key&&currentView.current.scope===scope&&(!room||scope===roomPhotoDisplayKey(photo));
  void (async()=>{
   const healthy=broken&&failed?await roomPhotoFileIsValid(broken,failed):false;
   if(!current()||broken&&failed&&cachedRoomPhotoUri(broken)!==failed)return;
   if(!healthy){if(broken){forgetDisplayedRoomPhoto(broken,failed);invalidateRoomPhotoCache(broken);}setResolved(null);}
   if(failures.current++<2){if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>setRetry(n=>n+1),1000*failures.current);}
  })();
 };
 // A committed upload adopts the exact already-painted crop file. It needs
 // no second native load event (the native image source has not changed).
 useEffect(()=>{
  if(room&&photo&&candidate&&candidate===visible?.uri)markRoomPhotoDisplayed(photo,candidate);
 },[room,key,scope,candidate,visible?.uri]);
 // SVG has success but no portable decode-error event. Recover a candidate
 // that never acknowledges without dropping the good visible underlay.
 useEffect(()=>{
  if(!pendingUri||passive)return;
  // Missing paint acknowledgement is not proof of corrupt bytes. Hidden
  // retained pages cannot acknowledge SVG display; never delete their cache.
  const wait=setTimeout(()=>{
   if(focused.current&&AppState.currentState==='active'&&failures.current++<2)setRetry(n=>n+1);
  },8000);return()=>clearTimeout(wait);
 },[pendingUri,key,scope,passive]);
 return {uri,pendingUri,onLoad,onError,generation:retry};
}
export function useRoomPhotoUri(photo?:DisplayPhoto){return useRoomPhotoResource(photo).uri;}
