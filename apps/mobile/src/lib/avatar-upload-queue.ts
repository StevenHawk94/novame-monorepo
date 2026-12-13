import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';

import { ONBOARDING_AVATAR_PATH, PROFILE_AVATAR_DIRECTORY, waitForProfileAvatarCleanup, deleteOnboardingAvatar } from '../shared/storage/artifacts';
import { kAvatarPickerOwner, kOnboardingAvatarUpload } from '../shared/storage/keys';
import { completeProfileAvatarUpload, prepareProfileAvatarUpload } from './account-api';
import { storage } from './storage';
import { supabase } from './supabase';

export function avatarPickerPending(owner: string) {
  return storage.getString(kAvatarPickerOwner.keyFor(owner)) === '1';
}
export function markAvatarPicker(owner: string, pending: boolean) {
  const key = kAvatarPickerOwner.keyFor(owner);
  if (pending) storage.set(key, '1');
  else storage.remove(key);
}

interface AvatarUploadJob {
  localUri: string;
  requestKey?: string;
  userId?: string;
  afterPairing?: boolean;
  remotePath?: string;
  uploadToken?: string;
  attempts?: number;
  nextRetryAtMs?: number;
}

const inFlight = new Map<string, Promise<boolean>>();
const previewListeners=new Set<()=>void>();
type CompletedAvatar={userId:string;localUri:string;avatarUrl:string};
const completedListeners=new Set<(avatar:CompletedAvatar)=>Promise<void>>();
export const retainOnboardingAvatar=(fn:(avatar:CompletedAvatar)=>Promise<void>)=>{completedListeners.add(fn);return()=>{completedListeners.delete(fn);};};
const previewChanged=()=>previewListeners.forEach(fn=>{try{fn();}catch{/* Optional avatar presentation. */}});
export const subscribeOnboardingAvatar=(fn:()=>void)=>{previewListeners.add(fn);return()=>{previewListeners.delete(fn);};};
/** Only a job already bound to this account may supply a passive local preview. */
export function pendingOnboardingAvatarUri(userId:string){
  const job=readJob();
  if(job?.userId!==userId)return null;
  return ownedFile(job) ?? (job.localUri===ONBOARDING_AVATAR_PATH?job.localUri:null);
}
function ownedFile(job:AvatarUploadJob){
  return PROFILE_AVATAR_DIRECTORY&&job.userId&&job.requestKey&&/^[a-f0-9-]{36}$/.test(job.requestKey)
    ? PROFILE_AVATAR_DIRECTORY+'intro-'+job.userId+'-'+job.requestKey+'.jpg' : null;
}
async function retire(job:AvatarUploadJob){
  const path=ownedFile(job);
  if(path)await FileSystem.deleteAsync(path,{idempotent:true}).catch(()=>{});
  else await deleteOnboardingAvatar();
}
let cancelledGeneration = 0;
/** A later Menu crop supersedes an unfinished onboarding crop. Network work
 * may finish, but must never publish it or recreate the retired local job. */
export function supersedeOnboardingAvatar(userId:string):Promise<unknown>{
  const pending=readJob();
  if(pending&&(!pending.userId||pending.userId===userId)){
    cancelledGeneration++;
    storage.remove(kOnboardingAvatarUpload.name);
    previewChanged();
    void retire(pending);
  }
  return inFlight.get(userId)??Promise.resolve();
}
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000, 5 * 60_000] as const;

function readJob(): AvatarUploadJob | null {
  const raw = storage.getString(kOnboardingAvatarUpload.name);
  if (!raw) return null;
  try {
    const job=JSON.parse(raw) as AvatarUploadJob;
    return {...job,localUri:ownedFile(job)??job.localUri};
  } catch {
    return null;
  }
}

function writeJob(job: AvatarUploadJob): void {
  storage.set(kOnboardingAvatarUpload.name, JSON.stringify(job));
  previewChanged();
}

/** Copy the processed JPEG out of Expo's cache so an OS cleanup cannot lose it. */
export async function queueProfileAvatar(localUri: string, owner?: string): Promise<string> {
  const generation=++cancelledGeneration;
  if(owner&&PROFILE_AVATAR_DIRECTORY){
    const {randomUUID}=require('expo-crypto') as typeof import('expo-crypto');
    const {sessionUserId}=require('./session-lifecycle') as typeof import('./session-lifecycle');
    const job:AvatarUploadJob={userId:owner,afterPairing:true,requestKey:randomUUID(),localUri:''};
    const path=ownedFile(job)!;
    await waitForProfileAvatarCleanup();
    await FileSystem.makeDirectoryAsync(PROFILE_AVATAR_DIRECTORY,{intermediates:true});
    await FileSystem.copyAsync({from:localUri,to:path});
    if(generation!==cancelledGeneration||sessionUserId()!==owner){await retire(job);throw Error('session_changed');}
    const previous=readJob();
    writeJob({...job,localUri:path});
    if(previous)void retire(previous);
    return path;
  }
  const binding = owner ? {userId:owner, afterPairing:true} : {};
  if (!ONBOARDING_AVATAR_PATH) {
    writeJob({ ...binding, localUri });
    return localUri;
  }
  await FileSystem.deleteAsync(ONBOARDING_AVATAR_PATH, { idempotent: true });
  await FileSystem.copyAsync({ from: localUri, to: ONBOARDING_AVATAR_PATH });
  writeJob({ ...binding, localUri: ONBOARDING_AVATAR_PATH });
  return ONBOARDING_AVATAR_PATH;
}

function recordFailure(job: AvatarUploadJob): void {
  const latest = readJob();
  if (!latest || latest.localUri !== job.localUri || latest.userId !== job.userId) return;
  const attempts = (latest.attempts ?? 0) + 1;
  const delay = RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)];
  writeJob({ ...latest, attempts, nextRetryAtMs: Date.now() + delay });
}

/**
 * Resume a pending avatar upload. The file goes directly to Supabase Storage;
 * Vercel only creates the short-lived upload ticket and commits the final URL.
 */
export function syncProfileAvatar(
  userId: string,
  options?: { force?: boolean },
): Promise<boolean> {
  let job = readJob();
  if (!job) return Promise.resolve(true);
  if (job.userId && job.userId !== userId) return Promise.resolve(true);
  if (!job.userId) {
    job = { ...job, userId };
    writeJob(job);
  }
  if (!options?.force && (job.nextRetryAtMs ?? 0) > Date.now()) return Promise.resolve(false);

  const running = inFlight.get(userId);
  if (running) return running;

  const request = (async () => {
    const generation=cancelledGeneration;
    const lifecycle = job.afterPairing ? require('./session-lifecycle') as typeof import('./session-lifecycle') : null;
    const epoch = lifecycle?.sessionEpoch();
    const cancelled = () => generation !== cancelledGeneration || (lifecycle !== null &&
      (lifecycle.sessionUserId() !== userId || lifecycle.sessionEpoch() !== epoch));
    try {
      let current = readJob();
      if (!current || current.userId !== userId) return true;

      if (current.afterPairing) {
        const { readConfirmedPair } = await import('./friends-api');
        const receipt = await readConfirmedPair(userId);
        if (cancelled() || receipt === null) return false;
        if (receipt === undefined) {
          // Older deployments expose the authenticated pair view without a receipt projection.
          const { apiClient } = await import('./api');
          const pair = await apiClient.get<{success?: boolean; paired?: boolean; partner?: {userId?: string}}>(
            `/api/friends/pair?userId=${encodeURIComponent(userId)}`,
          );
          if (cancelled() || !pair.success || !pair.paired || !pair.partner?.userId) return false;
        }
      }
      if (!current.remotePath || !current.uploadToken) {
        const ticket = await prepareProfileAvatarUpload(userId,current.requestKey);
        if(cancelled())return true;
        if (ticket.kind === 'error') throw new Error(ticket.message);
        current = {
          ...current,
          remotePath: ticket.path,
          uploadToken: ticket.token,
          nextRetryAtMs: undefined,
        };
        writeJob(current);
      }

      const remotePath = current.remotePath;
      const uploadToken = current.uploadToken;
      if (!remotePath || !uploadToken) throw new Error('Avatar upload ticket is incomplete');

      const base64 = await FileSystem.readAsStringAsync(current.localUri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if(cancelled())return true;
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .uploadToSignedUrl(remotePath, uploadToken, decode(base64), {
          cacheControl: '31536000',
          contentType: 'image/jpeg',
        });
      if(cancelled())return true;
      if (uploadError && !/already exists|duplicate/i.test(uploadError.message)) {
        const latest = readJob();
        if (latest?.localUri === current.localUri && latest.userId === userId) {
          writeJob({
            ...latest,
            remotePath: undefined,
            uploadToken: undefined,
          });
        }
        throw uploadError;
      }

      const completed = await completeProfileAvatarUpload(userId, remotePath);
      if (cancelled()) return true;
      if (completed.kind === 'error') throw new Error(completed.message);

      const latest = readJob();
      if (latest?.localUri === current.localUri && latest.userId === userId) {
        // Preserve the existing account-private preview before retiring the
        // upload draft. Cache failures never reverse an accepted upload.
        if(!cancelled()&&!completed.superseded&&completed.avatarUrl)await Promise.allSettled([...completedListeners].map(fn=>Promise.resolve().then(()=>fn({userId,localUri:current.localUri,avatarUrl:completed.avatarUrl}))));
        if(readJob()?.localUri!==current.localUri||readJob()?.userId!==userId)return true;
        storage.remove(kOnboardingAvatarUpload.name);
        previewChanged();
        await retire(current);
      }
      return true;
    } catch (error) {
      recordFailure(job);
      console.warn(
        '[avatar-upload] background upload failed; queued for retry:',
        error instanceof Error ? error.message : error,
      );
      return false;
    }
  })();
  inFlight.set(userId, request);
  void request.finally(() => {
    if (inFlight.get(userId) !== request) return;
    inFlight.delete(userId);
    const latest = readJob();
    if (
      latest
      && latest.localUri !== job.localUri
      && (!latest.userId || latest.userId === userId)
    ) {
      void syncProfileAvatar(userId, { force: true });
    }
  });
  return request;
}
