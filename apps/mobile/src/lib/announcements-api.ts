import { apiClient } from './api';
import { Image as ExpoImage } from 'expo-image';
import * as Application from 'expo-application';
import { Platform } from 'react-native';
import { enqueueR2Image, ensurePriorityR2Image } from './download-queue';
import {storage} from './storage';
import {kAnnouncementReads} from '../shared/storage/keys';
import {sessionUserId} from './session-lifecycle';

function reads(userId:string):{closed:string[];pending:string[]}{
 try{const row=JSON.parse(storage.getString(kAnnouncementReads.keyFor(userId))??'null');
  return {closed:Array.isArray(row?.closed)?row.closed.filter((id:unknown)=>typeof id==='string'):[],pending:Array.isArray(row?.pending)?row.pending.filter((id:unknown)=>typeof id==='string'):[]};
 }catch{return {closed:[],pending:[]};}
}
async function flushReads(userId:string){
 for(const id of reads(userId).pending){
  if(sessionUserId()!==userId)return;
  try{await apiClient.post('/api/announcements',{userId,announcementId:id});
   const current=reads(userId);current.pending=current.pending.filter(value=>value!==id);
   if(sessionUserId()===userId)storage.set(kAnnouncementReads.keyFor(userId),JSON.stringify(current));
  }catch{return;}
 }
}
export const closedAnnouncementIds = (userId:string):string[] => reads(userId).closed.slice(-500);
export const flushAnnouncementReads = flushReads;

export type Announcement = {
  id: string;
  title: string;
  content: string;
  button_text?: string | null;
  action_url?: string | null;
  image_url?: string | null;
  type: string;
  target_users?: string;
  priority?: number;
  start_at?: string | null;
  end_at?: string | null;
  created_at?: string;
};

const IMAGE_PRELOAD_TIMEOUT_MS = 5000;
const preparedByUser = new Map<string, Announcement>();
const prepareInFlight = new Map<string, Promise<Announcement | null>>();

type GetResponse = {
  success?: boolean;
  announcement?: Announcement | null;
};

/**
 * Fetch the single highest-priority unread, in-window, tier-targeted
 * announcement for this user. The backend (/api/announcements GET) does ALL
 * filtering (date window, tier, platform, version and already-read) and
 * returns at most one row, or null.
 *
 * Fail-silent: any network / auth / parse error returns null so a flaky
 * announcement check never disrupts Home. apiClient attaches the user's
 * Supabase Bearer token automatically; the route requires it.
 */
export async function fetchUnreadAnnouncement(
  userId: string,
): Promise<Announcement | null> {
  try {
    await flushReads(userId);
    const qs = new URLSearchParams({ userId, platform: Platform.OS });
    if (Application.nativeApplicationVersion) qs.set('version', Application.nativeApplicationVersion);
    const data = await apiClient.get<GetResponse>(
      `/api/announcements?${qs.toString()}`,
    );
    const announcement=data?.announcement??null;
    return announcement&&!reads(userId).closed.includes(announcement.id)?announcement:null;
  } catch {
    return null;
  }
}

async function prefetchImageBeforeDeadline(uri: string, timeoutMs = IMAGE_PRELOAD_TIMEOUT_MS): Promise<boolean> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      (Platform.OS === 'android'
        ? ensurePriorityR2Image(uri, -200).then(Boolean)
        : ExpoImage.prefetch(uri, 'disk').then(Boolean)
      ).catch(() => false),
      new Promise<boolean>((resolve) => {
        timeoutId = setTimeout(() => resolve(false), Math.max(0, timeoutMs));
      }),
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

/** A launch signal has already established eligibility. Do not refetch the
 * announcement or trust a different previously prepared revision. */
export async function prepareAnnouncementImage(userId:string, announcement:Announcement, timeoutMs:number):Promise<Announcement|null>{
  const imageUrl=announcement.image_url?.trim();
  if(!imageUrl||sessionUserId()!==userId||reads(userId).closed.includes(announcement.id)||timeoutMs<=0)return null;
  const prepared=preparedByUser.get(userId);
  if(prepared&&JSON.stringify(prepared)===JSON.stringify(announcement))return announcement;
  enqueueR2Image(imageUrl,-200);
  if(!await prefetchImageBeforeDeadline(imageUrl,timeoutMs))return null;
  if(sessionUserId()!==userId||reads(userId).closed.includes(announcement.id))return null;
  preparedByUser.set(userId,announcement);
  return announcement;
}

/**
 * Prepare the next announcement without ever rendering an empty image frame.
 * The image prefetch is capped at five seconds for this launch. The underlying
 * Expo image request is allowed to finish in the disk cache after the timeout,
 * so a later foreground check can show it immediately.
 */
export function prepareUnreadAnnouncement(
  userId: string,
): Promise<Announcement | null> {
  const prepared = preparedByUser.get(userId);
  if (prepared) return Promise.resolve(prepared);

  const active = prepareInFlight.get(userId);
  if (active) return active;

  const request = (async () => {
    const announcement = await fetchUnreadAnnouncement(userId);
    const imageUrl = announcement?.image_url?.trim();
    if (!announcement || !imageUrl) return null;
    // Keep retrying an R2 announcement image in the foreground even if the
    // five-second display deadline below is missed this time.
    // Announcements are the only content allowed to jump ahead of every
    // standard warm-up tier because the message is time-sensitive.
    enqueueR2Image(imageUrl, -200);
    if (!await prefetchImageBeforeDeadline(imageUrl)) return null;
    if(sessionUserId()!==userId)return null;
    preparedByUser.set(userId, announcement);
    return announcement;
  })().finally(() => {
    prepareInFlight.delete(userId);
  });

  prepareInFlight.set(userId, request);
  return request;
}

export function clearPreparedAnnouncement(
  userId: string,
  announcementId?: string,
): void {
  const prepared = preparedByUser.get(userId);
  if (!prepared || (announcementId && prepared.id !== announcementId)) return;
  preparedByUser.delete(userId);
}

/**
 * Mark an announcement read for this user. Server upserts (idempotent).
 * Fire-and-forget: errors are swallowed; worst case the same announcement
 * reappears on a later check.
 */
export async function markAnnouncementRead(
  userId: string,
  announcementId: string,
): Promise<void> {
  if(sessionUserId()!==userId)return;
  try{const current=reads(userId);
   current.closed=[...new Set([...current.closed,announcementId])].slice(-500);
   current.pending=[...new Set([...current.pending,announcementId])].slice(-500);
   storage.set(kAnnouncementReads.keyFor(userId),JSON.stringify(current));
  }catch{
   try{await apiClient.post('/api/announcements',{userId,announcementId});}catch{}
   return;
  }
  await flushReads(userId);
}
