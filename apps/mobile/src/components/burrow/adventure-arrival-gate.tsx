import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useMajorUpdateEnabled } from '@/lib/use-major-update';
import { burrowClock, cacheAdventureDisplay, getBurrowSnapshot, projectBurrowAdventureArrival, refreshBurrowAfterCurrent, useBurrowSnapshot } from '@/lib/burrow-store';
import { fetchAdventureDisplay, settleAdventure } from '@/lib/app-major-update-api';
import { pauseAdventureJournalJobs, readAdventureJournalJob, resumeAdventureJournalJobs, restoreAdventureJournalProjection } from '@/lib/adventure-journal-jobs';
import { adventureIntentRemaining, calibrateAdventureClock } from '@/lib/adventure-clock-calibration';
import { pauseAdventureDelivery, resumeAdventureDelivery } from '@/lib/adventure-delivery';
import { warmAdventureCompletion } from '@/lib/adventure-prefetch';
import { sessionEpoch } from '@/lib/session-lifecycle';

/** A fresh read is shared by plan preparation and the final-window clock. */
const displayFlights = new Map<string, ReturnType<typeof fetchAdventureDisplay>>();
function readDisplay(id: string) {
  const key=`${sessionEpoch()}:${id}`;
  const old=displayFlights.get(key);if(old)return old;
  const flight=fetchAdventureDisplay(id);displayFlights.set(key,flight);
  void flight.finally(()=>{if(displayFlights.get(key)===flight)displayFlights.delete(key);}).catch(()=>{});
  return flight;
}

/** Refresh arrivals in the background; the Home badge is the only entry intent. */
export function AdventureArrivalGate() {
  const enabled=useMajorUpdateEnabled();
  const {data,receivedAt}=useBurrowSnapshot();
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  useEffect(()=>{
    if(!enabled)return;
    let backgrounded=AppState.currentState!=='active';
    const refresh=async(after?:number)=>{
      const before=getBurrowSnapshot(),id=before.data?.activeAdventure?.id,epoch=sessionEpoch(),openedAt=Date.now();
      try{
        await refreshBurrowAfterCurrent(after===undefined?undefined:{after});
        const next=getBurrowSnapshot();
        // A new Start submitted while this older read was in flight is NOT a
        // foreground recovery sample for that new trip.
        const trip=next.data?.activeAdventure,job=readAdventureJournalJob();
        if(epoch===sessionEpoch()&&next.data&&trip&&(!id||trip.id===id)
          &&!(job?.localStartedAt&&job.localStartedAt>openedAt)&&next.receivedAt>before.receivedAt)
          calibrateAdventureClock(next.data,next.receivedAt);
      }catch{/* Existing cached countdown remains usable offline. */}
    };
    if(!backgrounded)void refresh();
    const app=AppState.addEventListener('change',state=>{
      setForeground(state==='active');
      if(state==='background'){backgrounded=true;pauseAdventureDelivery();pauseAdventureJournalJobs();}
      else if(state==='active'&&backgrounded){backgrounded=false;void refresh(burrowClock());}
    });
    return()=>app.remove();
  },[enabled]);
  useEffect(() => {
    if (enabled && foreground && data) { void warmAdventureCompletion(data).catch(()=>{}); void resumeAdventureDelivery();
      restoreAdventureJournalProjection(); void resumeAdventureJournalJobs(); }
  }, [enabled, foreground, data?.profile.id, data?.partner?.id, data?.pairVersion, data?.localDate, data?.activeAdventure?.id, data?.adventureResult?.id,
    data?.adventureResult?.metadata?.encounterV2, data?.adventureResult?.metadata?.treasureSnapshot?.stable_id, data?.adventureResult?.metadata?.treasureCoins, data?.adventurePlan?.version]);
  useEffect(()=>{
    if(!enabled||!foreground||!data?.profile.id)return;
    // Run after Home is shown. A private invalidation or foreground refresh also retries pending work.
    const timer=setTimeout(()=>{void import('@/lib/journal-photos').then(m=>m.syncJournalPhotos()).catch(()=>{});},800);
    return ()=>clearTimeout(timer);
  },[enabled,foreground,data?.profile.id,data?.pairVersion,data?.hasPlus,receivedAt]);
  useEffect(() => {
    const a = data?.activeAdventure;
    if (!enabled || !foreground || a?.status !== 'in_progress' || a.id.startsWith('pending:')
      || data?.adventurePlan?.adventureId === a.id || data?.adventureResult?.metadata?.encounterV2) return;
    let live = true, timer: ReturnType<typeof setTimeout>, attempt = 0;
    const epoch = sessionEpoch();
    const prepare = async () => {
      try {
        const display = await readDisplay(a.id);
        if (live && epoch === sessionEpoch()) cacheAdventureDisplay(display);
      } catch { /* Retry only this small personal plan, not the whole catalogue. */ }
      if (live && epoch === sessionEpoch()) timer = setTimeout(() => { void prepare(); }, Math.min(15_000, 1_000 * 2 ** Math.min(attempt++, 4)));
    };
    void prepare();
    return () => { live = false; clearTimeout(timer); };
  }, [enabled, foreground, data?.profile.id, data?.partner?.id, data?.pairVersion,
    data?.activeAdventure?.id, data?.activeAdventure?.status, data?.adventurePlan?.adventureId, data?.adventureResult?.metadata?.encounterV2]);
  useEffect(()=>{
    const a=data?.activeAdventure;
    if(!enabled||!foreground||!data||a?.status!=='in_progress'||a.localStartPending||a.id.startsWith('pending:'))return;
    const epoch=sessionEpoch(),owner=data.profile.id,partner=data.partner?.id,pair=data.pairVersion;
    const serverLeft=Date.parse(a.ends_at)-Date.parse(data.serverNow)-Math.max(0,burrowClock()-receivedAt);
    const intentLeft=adventureIntentRemaining(readAdventureJournalJob());
    const left=Math.min(serverLeft,intentLeft??serverLeft);
    if(!Number.isFinite(left))return;
    let live=true,timer:ReturnType<typeof setTimeout>,attempt=0;
    const current=()=>{
      const snap=getBurrowSnapshot(),d=snap.data;
      return live&&sessionEpoch()===epoch&&d?.profile.id===owner&&d.partner?.id===partner&&d.pairVersion===pair
        &&d.activeAdventure?.id===a.id&&d.activeAdventure.status==='in_progress'?snap:null;
    };
    const align=async()=>{
      const known=current();if(!known)return;
      // First align with the SAME trusted anchor that already owns arrival.
      // A slow final read must never let the optimistic display hit zero
      // before the prepared treasure is eligible to appear.
      if(attempt===0&&known.data)calibrateAdventureClock(known.data,known.receivedAt);
      try{
        const display=await readDisplay(a.id);
        if(!current())return;
        cacheAdventureDisplay(display);
        const next=current();
        if(next?.data)calibrateAdventureClock(next.data,next.receivedAt);
      }catch{
        // Use the last trusted deadline rather than fabricate an arrival.
        const snap=current();if(snap?.data)calibrateAdventureClock(snap.data,snap.receivedAt);
        if(current()&&attempt<3)timer=setTimeout(()=>{void align();},2000*2**attempt++);
      }
    };
    timer=setTimeout(()=>{void align();},Math.max(0,left-5*60_000));
    return()=>{live=false;clearTimeout(timer);};
    // Ordinary Bootstrap refreshes must not restart this once-per-segment
    // timer/read. A speed change supplies a new actual deadline.
  },[enabled,foreground,data?.profile.id,data?.partner?.id,data?.pairVersion,
    data?.activeAdventure?.id,data?.activeAdventure?.status,data?.activeAdventure?.ends_at,data?.activeAdventure?.localStartPending]);
  useEffect(()=>{
    const adventure=data?.activeAdventure;
    if(!enabled||!foreground||adventure?.status!=='in_progress'||adventure.localStartPending||adventure.id.startsWith('pending:'))return;
    const serverNow=Date.parse(data!.serverNow)+Math.max(0,burrowClock()-receivedAt);
    const delay=Date.parse(adventure.ends_at)-serverNow;
    if(!Number.isFinite(delay))return;
    let live=true, timer:ReturnType<typeof setTimeout>;
    const arrive=async()=>{
      if(!live)return;
      const epoch=sessionEpoch();
      projectBurrowAdventureArrival(adventure.id);
      try { await settleAdventure(adventure.id); } catch { /* Bootstrap also settles; retry silently if offline. */ }
      if(epoch!==sessionEpoch())return;
      await refreshBurrowAfterCurrent({silent:true,after:burrowClock()});
      if(live)timer=setTimeout(()=>{void arrive();},2000);
    };
    timer=setTimeout(()=>{void arrive();},Math.max(0,Math.min(delay,2_147_483_647)));
    return()=>{live=false;clearTimeout(timer);};
  },[enabled,foreground,data?.activeAdventure?.id,data?.activeAdventure?.status,data?.activeAdventure?.ends_at,data?.activeAdventure?.localStartPending,receivedAt]);
  return null;
}
