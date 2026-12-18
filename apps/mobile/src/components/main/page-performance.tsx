import {useLayoutEffect} from 'react';
import {useGlobalSearchParams,useSegments} from 'expo-router';
import {pageLabel} from '@/lib/page-cache-policy';
import {startPageSample} from '@/lib/interaction-timing';

// Sibling, so observing route changes never re-renders the root navigator.
export function PagePerformance(){
  const segments=useSegments();
  const {section}=useGlobalSearchParams();
  const label=pageLabel(segments,section);
  useLayoutEffect(()=>{
    const finish=startPageSample(label);
    let frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(finish);});
    return ()=>cancelAnimationFrame(frame);
  },[label]);
  return null;
}
