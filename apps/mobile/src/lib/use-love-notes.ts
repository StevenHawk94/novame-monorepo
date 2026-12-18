import {useCallback,useEffect,useRef,useState} from 'react';
import {useIsFocused} from '@react-navigation/native';
import type {MajorUpdateBootstrap} from './app-major-update-api';
import {attentionScope} from './burrow-attention';
import {fetchBurrowHistory,type HistoryCursor} from './burrow-history';
import {mergeLoveNotes,loveNoteKey,type LoveNote} from './love-note-model';
import {sessionEpoch,sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {readNotificationContent,readHistoryDisplayContent,saveNotificationContent} from './notification-content-cache';
import {notificationContentVersion} from './notification-content-version';

// Navigation shares this one model. Pending bodies may survive in the bounded
// encrypted accelerator, but cannot be restored before fresh pair verification.
type CachedNotes={scope:string;rows:LoveNote[];next:HistoryCursor;loaded:boolean};
let cache:CachedNotes|null=null;
const listeners=new Set<()=>void>(),reads=new Map<string,Promise<void>>();
const authorized=(data:MajorUpdateBootstrap)=>data.profile.id===sessionUserId()&&(!data.partner||data.pairAccessVerified===true);
const emit=()=>listeners.forEach(fn=>fn());
export function loveNotesReady(data:MajorUpdateBootstrap){
  return authorized(data)&&cache?.scope===attentionScope(data)&&cache.loaded&&(data.attention?.letters??[]).every(item=>cache!.rows.some(row=>loveNoteKey(row)===item.id));
}
subscribeSessionIdentity(()=>{cache=null;reads.clear();emit();});
/** Shared foreground prefetch. Do not paginate every diary page: stop as soon
 * as the notification's exact note revisions are available. */
export function prepareLoveNotes(data:MajorUpdateBootstrap,current:()=>boolean=()=>true,more=false):Promise<void>{
  if(!authorized(data)||!current())return Promise.resolve();
  const version=notificationContentVersion(data,'letters');
  const scope=attentionScope(data),epoch=sessionEpoch(),key=`${epoch}:${scope}:${version}:${more?'more':'head'}`;
  if(!more&&current()&&data.profile.id===sessionUserId()&&(!data.partner||data.pairAccessVerified===true)){
    if(loveNotesReady(data))return Promise.resolve();
    const saved=readNotificationContent<CachedNotes>(scope,'letters',version,true);
    if(saved?.scope===scope&&saved.loaded&&Array.isArray(saved.rows)&&saved.rows.length<=80&&saved.rows.every(row=>
      typeof row.id==='string'&&typeof row.body==='string'&&[data.profile.id,data.partner?.id].includes(row.author_id))
      &&(data.attention?.letters??[]).every(item=>saved.rows.some(row=>loveNoteKey(row)===item.id))){cache=saved;emit();return Promise.resolve();}
  }
  if(!more&&cache?.scope!==scope&&current()&&data.profile.id===sessionUserId()){
    const saved=readHistoryDisplayContent<CachedNotes>(scope,'letters',!data.partner||data.pairAccessVerified===true);
    if(saved?.scope===scope&&Array.isArray(saved.rows)&&saved.rows.length<=80&&saved.rows.every(row=>
      typeof row.id==='string'&&typeof row.body==='string'&&[data.profile.id,data.partner?.id].includes(row.author_id))){cache={...saved,loaded:false};emit();}
  }
  const existing=reads.get(key);if(existing)return existing;
  const task=(async()=>{
    const valid=()=>epoch===sessionEpoch()&&data.profile.id===sessionUserId()&&current();
    let cursor=more&&cache?.scope===scope?cache.next:null;
    let rows=mergeLoveNotes(data,cache?.scope===scope?cache.rows:[],data.memoryEntries),loaded=false;
    const required=data.attention?.letters??[];
    const cursors=new Set<string>();
    do{
      const page=await fetchBurrowHistory('memories',data.partner?.id,cursor,'');if(!valid())return;
      const entries=page.rows.filter((row):row is LoveNote&{localDate:string}=>'author_id' in row);
      rows=mergeLoveNotes(data,rows,entries);cursor=page.next;loaded=true;
      const keys=new Set(rows.map(loveNoteKey));
      if(more||required.every(item=>keys.has(item.id))||!page.hasMore||!cursor)break;
      const token=JSON.stringify(cursor);if(cursors.has(token))throw Error('history_cursor_repeated');cursors.add(token);
    }while(cursor);
    if(!valid())return;
    // Pagination may finish after a newer head refresh. Merge the latest
    // shared rows again so a late page cannot erase newly arrived notes.
    rows=mergeLoveNotes(data,cache?.scope===scope?cache.rows:[],rows);
    if(required.some(item=>!rows.some(row=>loveNoteKey(row)===item.id)))throw Error('letter_revision_not_ready');
    cache={scope,rows,next:cursor,loaded};
    if(rows.length<=80&&(!data.partner||data.pairAccessVerified===true))saveNotificationContent(scope,'letters',version,cache);
    emit();
  })().finally(()=>{if(reads.get(key)===task)reads.delete(key);});
  reads.set(key,task);return task;
}
export function useLoveNotes(data:MajorUpdateBootstrap,{enabled=true}:{enabled?:boolean}={}){
  const scope=attentionScope(data),focused=useIsFocused();
  const verified=authorized(data);
  const [history,setHistory]=useState<CachedNotes>(()=>cache?.scope===scope?cache:{scope,rows:[],next:null,loaded:false});
  const [loading,setLoading]=useState(enabled&&focused&&verified&&cache?.scope!==scope),[failed,setFailed]=useState(false);
  const active=useRef({scope,focused,data,enabled});active.current={scope,focused,data,enabled};
  const token=useRef(0),inFlight=useRef(false);
  const load=useCallback(async(more=false)=>{
    if(!authorized(active.current.data)||inFlight.current||!active.current.enabled||!active.current.focused||data.profile.id!==sessionUserId())return;
    inFlight.current=true;setLoading(true);setFailed(false);
    const operation=++token.current,epoch=sessionEpoch();
    const valid=()=>operation===token.current&&epoch===sessionEpoch()&&active.current.scope===scope&&active.current.focused&&active.current.enabled;
    try{
      await prepareLoveNotes(active.current.data,()=>active.current.scope===scope&&epoch===sessionEpoch()&&authorized(active.current.data),more);
      if(valid()&&cache?.scope===scope)setHistory(cache);
    }catch{if(valid()&&(more||cache?.scope!==scope||!cache.rows.length))setFailed(true);}
    finally{if(operation===token.current){inFlight.current=false;setLoading(false);}}
  },[scope,data.partner?.id,history.next]);
  useEffect(()=>{
    const update=()=>{if(cache?.scope===scope&&data.profile.id===sessionUserId())setHistory(cache);};
    listeners.add(update);update();return()=>{listeners.delete(update);};
  },[scope]);
  useEffect(()=>{
    token.current++;inFlight.current=false;setLoading(false);setFailed(false);
    if(verified&&enabled&&focused&&!loveNotesReady(data))void load();
    return()=>{token.current++;inFlight.current=false;};
  },[focused,scope,enabled,verified,data.attention?.letters]);
  const rows=data.profile.id===sessionUserId()?mergeLoveNotes(data,verified&&history.scope===scope?history.rows:[],verified?data.memoryEntries:data.memoryEntries.filter(row=>row.author_id===data.profile.id)):[];
  return {rows,focused,loading,failed,loaded:verified&&history.scope===scope&&history.loaded,hasMore:verified&&history.scope===scope&&!!history.next,load};
}
