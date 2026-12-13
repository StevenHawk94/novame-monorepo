import {useEffect} from 'react';
import {AppState} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {useBurrowSelector} from './burrow-store';
import {nextAdventureTeamRefreshDelay,prefetchAdventureTeam} from './adventure-team-prefetch';

/** Only the visible entry/log owns refreshes, never a retained hidden page or
 * the ongoing animation. One request on entry, then at most once per minute. */
export function useAdventureTeamPrefetch(enabled=true){
 const focused=useIsFocused();
 const scope=useBurrowSelector(({data})=>data?.partner?`${data.profile.id}:${data.partner.id}:${data.pairVersion??''}`:'');
 useEffect(()=>{
  if(!enabled||!focused||!scope)return;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const resume=()=>{
   clearTimeout(timer);
   if(AppState.currentState!=='active')return;
   void prefetchAdventureTeam();
   timer=setTimeout(resume,nextAdventureTeamRefreshDelay());
  };
  resume();const sub=AppState.addEventListener('change',resume);
  return()=>{clearTimeout(timer);sub.remove();};
 },[enabled,focused,scope]);
}
