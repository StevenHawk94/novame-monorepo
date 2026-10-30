import { apiClient } from './api';
import { supabase } from './supabase';
import {deviceTimezone} from './burrow-local-day';

let lastTouch:{owner:string;timezone:string;at:number}|null=null;
export async function touchActivity(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user?.id) return;
  const owner=data.session.user.id,timezone=deviceTimezone(),now=Date.now();
  if(!timezone)return;
  const elapsed=lastTouch?now-lastTouch.at:Infinity;
  if(lastTouch?.owner===owner&&lastTouch.timezone===timezone&&elapsed>=0&&elapsed<15*60*1000)return;
  lastTouch={owner,timezone,at:now};
  try {
    await apiClient.post('/api/activity', {
      timezone,
    });
  } catch {
    // Presence is an optimization signal; never interrupt the app for it.
  }
}
