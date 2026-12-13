import {useEffect,useState,useSyncExternalStore} from 'react';
import {plusHandoff,subscribePlusHandoff,finishPlusHandoff} from '@/lib/plus-welcome-flow';
import {burrowClock,useBurrowSelector} from '@/lib/burrow-store';
import {burrowEconomicDay} from '@/lib/burrow-local-day';
import {dailyPlusBonusAvailable} from '@/lib/daily-plus-bonus';
import {DailyPlusBonus} from '../burrow/daily-plus-bonus';

// Mounted outside the navigation stack so a Menu, Gallery or game purchase
// returns to its own screen. The normal Home flow owns all other claims.
export function PlusBonusHandoff(){
  const handoff=useSyncExternalStore(subscribePlusHandoff,plusHandoff,plusHandoff);
  return handoff?<AfterWelcome handoff={handoff}/>:null;
}

function AfterWelcome({handoff}:{handoff:NonNullable<ReturnType<typeof plusHandoff>>}){
  const [returned,setReturned]=useState(false);
  const [expired,setExpired]=useState(false);
  const snapshot=useBurrowSelector(s=>{
    const data=s.data;
    if(!data?.hasPlus||data.profile.id!==handoff.owner||!data.dailyPlusBonus)return null;
    const now=Date.parse(data.serverNow)+Math.max(0,burrowClock()-s.receivedAt);
    try{
      if(burrowEconomicDay(data,now)!==data.localDate)return null;
    }catch{return null;}
    return data.dailyPlusBonus.localDate===data.localDate?data.dailyPlusBonus:null;
  });
  const [offered,setOffered]=useState<typeof snapshot>(null);
  useEffect(()=>{
    // Allow the native card to finish popping. A slow/offline bootstrap never
    // traps the user here. Home will offer the bonus on a later valid read.
    const transition=setTimeout(()=>setReturned(true),350);
    const timeout=setTimeout(()=>setExpired(true),8000);
    return ()=>{clearTimeout(transition);clearTimeout(timeout);};
  },[]);
  useEffect(()=>{
    if(!returned||offered)return;
    if(snapshot&&dailyPlusBonusAvailable(snapshot,snapshot.localDate))setOffered(snapshot);
    else if(snapshot||expired)finishPlusHandoff(handoff);
  },[snapshot,expired,offered,returned,handoff]);
  if(!offered)return null;
  return <DailyPlusBonus userId={handoff.owner} localDate={offered.localDate}
    bonus={snapshot?.key===offered.key?snapshot:undefined} anchor={null} enabled
    onPostPurchaseEnd={()=>finishPlusHandoff(handoff)}/>;
}
