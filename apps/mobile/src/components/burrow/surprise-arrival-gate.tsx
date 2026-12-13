import { useEffect, useLayoutEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useBurrowSelector } from '@/lib/burrow-store';
import { useSurpriseInbox, refreshSurpriseInbox, subscribeSurpriseRefresh } from '@/lib/surprise-inbox';
import { withDeadline } from '@/lib/async-lifecycle';
import { prepareSurprise, prepareSurpriseWindowOpening, setSurprisePreparationScope, SURPRISE_STARTUP_WINDOW_MS } from '@/lib/surprise-preparation';
import { setSurpriseDeliveryContext, resumeSurpriseOutbox } from '@/lib/surprise-send-queue';
import { useMajorUpdateEnabled } from '@/lib/use-major-update';
import { configureSurpriseHistory } from '@/lib/surprise-history-cache';

/** Keep the inbox and durable send queue alive without presenting over Home. */
export function SurpriseArrivalGate() {
  const enabled = useMajorUpdateEnabled();
  const { userId, partnerId, pairVersion, verified, hasPlus } = useBurrowSelector(({data,pairInvalidated}) => ({
    userId: data?.profile.id, partnerId: data?.partner?.id, pairVersion: data?.pairVersion,
    verified: !!data?.pairAccessVerified && !pairInvalidated, hasPlus: !!data?.hasPlus,
  }), (a,b) => a.userId===b.userId && a.partnerId===b.partnerId && a.pairVersion===b.pairVersion &&
    a.verified===b.verified && a.hasPlus===b.hasPlus);
  const scope = enabled && userId && partnerId && pairVersion ? `${userId}:${partnerId}:${pairVersion}` : '';
  const items = useSurpriseInbox(scope);
  const [active,setActive] = useState(AppState.currentState==='active');

  useLayoutEffect(() => { if(scope)configureSurpriseHistory(scope,hasPlus); }, [scope,hasPlus]);
  useEffect(() => {
    setSurprisePreparationScope(scope);
    setSurpriseDeliveryContext(scope && userId && partnerId && pairVersion ? {userId,partnerId,pairVersion,verified} : null);
    setActive(AppState.currentState==='active');
    if(!scope||!verified)return;
    let live=true,failures=0,retry:ReturnType<typeof setTimeout>|undefined;
    const refresh=()=>{if(live&&AppState.currentState==='active'){
      if(retry)clearTimeout(retry);
      retry=undefined;
      void resumeSurpriseOutbox();
      void refreshSurpriseInbox(scope).then(()=>{failures=0;},()=>{
        if(!live||AppState.currentState!=='active')return;
        if(retry)clearTimeout(retry);
        retry=setTimeout(refresh,Math.min(30000,2000*2**Math.min(failures++,4)));
      });
    }};
    refresh();
    const unsubscribe=subscribeSurpriseRefresh(refresh);
    const app=AppState.addEventListener('change',state=>{setActive(state==='active');if(state==='active')refresh();});
    const timer=setInterval(refresh,60000);
    return()=>{live=false;if(retry)clearTimeout(retry);app.remove();unsubscribe();clearInterval(timer);};
  },[scope,userId,partnerId,pairVersion,verified]);

  useEffect(() => {
    if(!scope||!verified||!active)return;
    let live=true;
    const warm=async()=>{
      const sorted=[...items].sort((a,b)=>Date.parse(b.sent_at)-Date.parse(a.sent_at)||b.id.localeCompare(a.id));
      const latest=sorted.find(item=>item.recipient_id===userId&&item.sender_id===partnerId);
      const candidates=sorted.filter(item=>item.id===latest?.id||item.recipient_id===userId&&!item.opened_at).slice(0,3);
      await Promise.all(candidates.map(item=>{
        const prepare=item.id===latest?.id&&!item.opened_at?prepareSurpriseWindowOpening:prepareSurprise;
        return prepare(scope,item).catch(()=>{});
      }));
      for(const item of sorted.filter(row=>!candidates.some(candidate=>candidate.id===row.id)).slice(0,2)){
        if(!live)return;
        await prepareSurprise(scope,item).catch(()=>{});
      }
    };
    // The startup budget is soft. Neither navigation nor Home awaits it.
    void withDeadline(warm(),SURPRISE_STARTUP_WINDOW_MS).catch(()=>{});
    const retry=setInterval(()=>void warm(),15000);
    return()=>{live=false;clearInterval(retry);};
  },[active,items,scope,partnerId,userId,verified]);
  return null;
}
