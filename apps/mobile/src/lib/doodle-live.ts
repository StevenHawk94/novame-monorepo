import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { applyDoodleFrame, type DoodleDelta, type DoodleFrame, type DoodleStream } from '@novame/domain';
import type { DoodleStroke } from '@novame/domain';
import { apiClient } from './api';
import { supabase } from './supabase';
import { sessionEpoch, sessionUserId } from './session-lifecycle';
import { doodleError, type DoodleScope } from './doodle-room';
import { createDoodleLiveBatcher } from './doodle-live-batch';
import { type DoodleBackground } from '@/components/burrow/doodle-backgrounds';
import { decodeNativeImage } from './native-image-decoder';

const path='/api/vnext/doodle';
const emptyStream=():DoodleStream=>({seq:0,strokes:[]});
export type DoodleLiveBoard={aspect:number;background:string;template:DoodleBackground|null;photo:string|null};
export type DoodleLiveInk={strokes:DoodleStroke[];snapshot:DoodleStream|null};
const emptyInk:DoodleLiveInk={strokes:[],snapshot:null};
export type DoodleLiveSession={
  id:string;role:'sender'|'viewer';phase:'invited'|'joined'|'ready'|'first'|'active'|'closed';
  expiresAt:string;startedAt:string|null;peerReady:boolean;first:DoodleStroke|null;board?:DoodleLiveBoard;
};
type RoomStatus={session:DoodleLiveSession|null};

export function useDoodleLive(scope:DoodleScope|null, enabled:boolean){
  const owner=scope?.owner,pair=scope?.pair;
  const seat=useMemo(()=>randomUUID(),[owner,pair]);
  const [session,setSession]=useState<DoodleLiveSession|null>(null);
  const [board,setBoard]=useState<DoodleLiveBoard|null>(null);
  const [ink,setInk]=useState(emptyInk);
  const [connected,setConnected]=useState(false);
  const [problem,setProblem]=useState('');
  const epoch=useRef(0);
  const state=useRef<DoodleLiveSession|null>(null);
  const channel=useRef<RealtimeChannel|null>(null);
  const transport=useRef<{batcher:ReturnType<typeof createDoodleLiveBatcher>;batchEnabled:boolean}|null>(null);
  const author=useRef<DoodleStream>(emptyStream());
  const viewer=useRef<DoodleStream>(emptyStream());
  const firstPending=useRef(false);
  const inviting=useRef<string|null>(null);
  const accepting=useRef(false);
  const announcingReady=useRef(false);
  const readyToRetry=useRef(false);
  const ignoredUntil=useRef(0);
  const joinedSeat=useRef('');
  const lastResync=useRef(0);
  const pinging=useRef<Promise<void>|null>(null);
  const changed=useRef(false);

  const send=useCallback(<T,>(action:string,id:string,value:object={})=>{
    if(!pair||owner!==sessionUserId())return Promise.reject(Error('session_changed'));
    return apiClient.post<T>(path,{protocol:3,action:`live_${action}`,pair,id,seat,...value});
  },[owner,pair,seat]);

  const update=useCallback((next:DoodleLiveSession|null)=>{
    const previous=state.current;
    const phases=['invited','joined','ready','first','active','closed'];
    if(previous&&next&&previous.id===next.id&&phases.indexOf(next.phase)<phases.indexOf(previous.phase))return;
    if(previous?.id===next?.id && previous?.phase===next?.phase&&previous?.peerReady===next?.peerReady)return;
    state.current=next;
    setSession(next);
    if(!next||next.phase==='closed'){
      setConnected(false);
      setBoard(null);setInk(emptyInk);inviting.current=null;joinedSeat.current='';readyToRetry.current=false;
    }
  },[]);

  const ping=useCallback(()=>{
    if(Date.now()<ignoredUntil.current)return Promise.resolve();
    if(pinging.current){changed.current=true;return pinging.current;}
    const own=epoch.current;
    const read=async()=>{
      do{
        changed.current=false;
        let value:RoomStatus;
        try{value=await send<RoomStatus>('ping',seat);}
        catch(error){
          if(own===epoch.current&&doodleError(error)==='pair_changed')update(null);
          throw error;
        }
        if(own!==epoch.current)return;
        // A sender keeps an active session until its immutable replay is
        // sealed, including when the 120-second transport has already expired.
        if(value.session||state.current?.role!=='sender'||state.current.phase!=='active')update(value.session);
      }while(changed.current&&own===epoch.current);
    };
    const work=read();
    pinging.current=work;
    void work.finally(()=>{if(pinging.current===work)pinging.current=null;}).catch(()=>{});
    return work;
  },[seat,send,update]);

  useEffect(()=>{
    if(!enabled||!owner||!pair)return;
    const own=++epoch.current;
    const identity=sessionEpoch();
    let alerts:RealtimeChannel|null=null;
    const refresh=()=>{if(own===epoch.current)void ping().catch(()=>{});};
    refresh();
    let ticks=0;
    const timer=setInterval(()=>{if(state.current||++ticks%5===0)refresh();},2_000);
    void supabase.auth.getSession().then(async result=>{
      if(own!==epoch.current||identity!==sessionEpoch()||result.data.session?.user.id!==owner)return;
      await supabase.realtime.setAuth(result.data.session.access_token);
      if(own!==epoch.current)return;
      alerts=supabase.channel(`doodle-invite:${owner}`,{config:{private:true}})
        .on('broadcast',{event:'doodle-live'},refresh)
        .subscribe(code=>{if(code==='SUBSCRIBED')refresh();});
    }).catch(()=>{});
    return()=>{
      ++epoch.current;
      pinging.current=null;changed.current=false;
      clearInterval(timer);
      if(alerts)void supabase.removeChannel(alerts);
      void send('leave',seat).catch(()=>{});
    };
  },[enabled,owner,pair,ping,seat,send]);

  useEffect(()=>{
    update(null);setProblem('');
    viewer.current=emptyStream();author.current=emptyStream();firstPending.current=false;ignoredUntil.current=0;
  },[owner,pair,update]);

  const streamId=session?.phase==='active'&&session.peerReady?session.id:null;
  const role=session?.role;
  const broadcast=useCallback((frame:DoodleFrame)=>{
    const topic=channel.current;
    if(topic?.state==='joined')void topic.send({type:'broadcast',event:'ink',payload:frame}).catch(()=>{});
  },[]);
  const checkpoint=useCallback((strokes:DoodleStroke[])=>{
    const frame:DoodleFrame={kind:'checkpoint',seq:author.current.seq+1,strokes};
    const next=applyDoodleFrame(author.current,frame);
    if(!next)return;
    author.current=next;
    // The snapshot already has these points, even if the batch has not fired.
    transport.current?.batcher.clear();
    broadcast(frame);
  },[broadcast]);

  useEffect(()=>{
    if(!enabled||!streamId||!role)return;
    const topic=supabase.channel(`doodle-live:${streamId}`,{config:{private:true,broadcast:{self:false,ack:false}}});
    const link={batcher:createDoodleLiveBatcher(frame=>{
      const session=state.current;
      if(channel.current===topic&&session?.id===streamId&&session.phase==='active'&&session.peerReady)broadcast(frame);
    }),batchEnabled:false};
    transport.current=link;
    channel.current=topic;
    const requestSnapshot=()=>{
      if(Date.now()-lastResync.current<240||topic.state!=='joined')return;
      lastResync.current=Date.now();
      void topic.send({type:'broadcast',event:'resync',payload:{batch:1}}).catch(()=>{});
    };
    if(role==='viewer'){
      topic.on('broadcast',{event:'ink'},({payload})=>{
        if(channel.current!==topic||state.current?.id!==streamId||Date.parse(state.current.expiresAt)<=Date.now())return;
        const next=applyDoodleFrame(viewer.current,payload);
        if(!next){requestSnapshot();return;}
        if(next===viewer.current)return;
        viewer.current=next;
        setInk(current=>({strokes:next.strokes,snapshot:payload.kind==='checkpoint'?next:current.snapshot}));
      });
    }else{
      topic.on('broadcast',{event:'resync'},({payload})=>{
        if(channel.current!==topic)return;
        // Existing viewers use the unchanged delta/checkpoint protocol.
        if(payload?.batch===1)link.batchEnabled=true;
        checkpoint(author.current.strokes);
      });
    }
    topic.subscribe(status=>{
      if(channel.current!==topic)return;
      setConnected(status==='SUBSCRIBED');
      if(status==='SUBSCRIBED'){
        if(role==='sender')checkpoint(author.current.strokes);
        else{lastResync.current=0;requestSnapshot();}
      }else link.batcher.clear();
    });
    return()=>{
      link.batcher.clear();
      if(channel.current===topic){channel.current=null;transport.current=null;setConnected(false);}
      void supabase.removeChannel(topic);
    };
  },[broadcast,checkpoint,enabled,role,streamId]);

  async function invite(nextBoard:DoodleLiveBoard){
    if(!enabled||inviting.current)return;
    const id=randomUUID(),own=epoch.current;
    inviting.current=id;
    author.current=emptyStream();firstPending.current=false;setProblem('');
    try{
      await ping();
      if(own!==epoch.current)return;
      const next=await send<DoodleLiveSession>('invite',id,{board:nextBoard});
      if(own===epoch.current){setBoard(nextBoard);update(next);}
    }catch{
      if(own===epoch.current){inviting.current=null;setProblem('Couldn’t start Live. Try again.');}
    }
  }

  async function join(){
    const S=state.current;
    if(!S||S.role!=='viewer'||accepting.current)return;
    accepting.current=true;
    const own=epoch.current;
    const prepare=async(next:DoodleLiveBoard)=>{
      if(next.photo){
        const image=await decodeNativeImage({uri:`data:image/jpeg;base64,${next.photo}`},{maxWidth:720,maxHeight:720});
        image.release();
      }
      if(own!==epoch.current)return;
      setBoard(next);
      joinedSeat.current=S.id;
      viewer.current=emptyStream();setInk(emptyInk);
    };
    try{
      const next=await send<DoodleLiveSession>('join',S.id);
      if(own===epoch.current&&next.board){update(next);await prepare(next.board);}
    }catch{if(own===epoch.current)setProblem('Couldn’t join Live. Try again.');}
    finally{accepting.current=false;}
  }
  const viewerReady=useCallback(()=>{
    const s=state.current;
    if(!s||s.role!=='viewer'||s.phase!=='joined'||announcingReady.current||joinedSeat.current!==s.id)return;
    announcingReady.current=true;
    const own=epoch.current;
    void send<DoodleLiveSession>('ready',s.id).then(next=>{
      if(own===epoch.current)update(next);
    },()=>{if(own===epoch.current)setProblem('Waiting for your partner to reconnect…');})
      .finally(()=>{announcingReady.current=false;});
  },[send,update]);
  useEffect(()=>{
    if(!enabled||!board||session?.phase!=='joined'||session.role!=='viewer')return;
    // The first handshake is driven by the actual board display. Retry a
    // temporarily unavailable peer only after that first attempt.
    const timer=setInterval(()=>{if(readyToRetry.current)viewerReady();},2_000);
    return()=>clearInterval(timer);
  },[board,enabled,session?.phase,session?.role,viewerReady]);
  const onViewerReady=useCallback(()=>{readyToRetry.current=true;viewerReady();},[viewerReady]);

  useEffect(()=>{
    if(!enabled||session?.role!=='viewer'||session.phase!=='first'||!session.first||joinedSeat.current!==session.id)return;
    let active=true,acknowledging=false;
    const progress=async()=>{
      if(!active||acknowledging)return;
      acknowledging=true;
      try{
        const accepted=await send<DoodleLiveSession>('ack',session.id);
        if(!active)return;
        setInk(current=>current.strokes.length?current:{...current,strokes:[session.first!]});
        update(accepted);
      }catch{if(active)setProblem('Waiting for your partner to reconnect…');}
      finally{acknowledging=false;}
    };
    void progress();
    const retry=setInterval(()=>void progress(),2_000);
    return()=>{active=false;clearInterval(retry);};
  },[enabled,send,session,update]);

  const firstStroke=useCallback(()=>{
    const s=state.current,stroke=author.current.strokes[0];
    if(s?.role!=='sender'||s.phase!=='ready'||!stroke||firstPending.current)return;
    firstPending.current=true;
    const own=epoch.current;
    void send<DoodleLiveSession>('first',s.id,{stroke:{...stroke,points:[stroke.points[0]]}})
      .then(result=>{if(own===epoch.current)update(result);},()=>{
        if(own===epoch.current){firstPending.current=false;setProblem('Reconnecting to Live…');}
      });
  },[send,update]);
  useEffect(()=>{
    if(!enabled||session?.phase!=='ready'||session.role!=='sender')return;
    const timer=setInterval(firstStroke,2_000);
    return()=>clearInterval(timer);
  },[enabled,firstStroke,session?.phase,session?.role]);

  const publish=useCallback((delta:DoodleDelta)=>{
    const s=state.current;
    if(!s||s.role!=='sender'||!['ready','first','active'].includes(s.phase))return;
    if(s.phase==='ready'&&delta.index===0&&delta.offset===0&&delta.stroke.erase)return;
    const frame={kind:'delta' as const,seq:author.current.seq+1,delta};
    const next=applyDoodleFrame(author.current,frame);
    if(!next)return;
    author.current=next;
    if(s.phase==='ready')firstStroke();
    if(s.phase==='active'&&s.peerReady&&channel.current?.state==='joined'){
      const link=transport.current;
      if(link?.batchEnabled)link.batcher.append(frame);
      else broadcast(frame);
    }
  },[broadcast,firstStroke]);

  function cancel(){
    const current=state.current;
    transport.current?.batcher.clear();
    if(current&&current.phase!=='active')void send('cancel',current.id).catch(()=>{});
    if(current?.phase==='active'&&current.role==='viewer'){
      ignoredUntil.current=Date.parse(current.expiresAt);
      void send('leave',seat).catch(()=>{});
    }
    readyToRetry.current=false;
    update(null);
  }

  return {session, board, ink, connected, problem, invite, join, onViewerReady, cancel, publish, checkpoint,
    flushInk:()=>transport.current?.batcher.flush(), liveStrokes:()=>author.current.strokes, complete:()=>update(null)};
}
