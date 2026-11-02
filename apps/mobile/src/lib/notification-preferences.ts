import { AppState } from 'react-native';
import * as Crypto from 'expo-crypto';
import { defaultNotificationPreferences, validNotificationPreferences, type NotificationPreferences } from '@novame/domain';
import { apiClient } from './api';
import { storage } from './storage';
import { kNotificationPreferences } from '@/shared/storage/keys';
import { sessionEpoch, sessionUserId, subscribeSessionIdentity } from './session-lifecycle';

type Intent = { id: string; revision: number; preferences: NotificationPreferences; afterDefaults?:boolean };
type State = { owner: string; revision: number; preferences: NotificationPreferences; configured: boolean;
  promptSeen: boolean; pendingPrompt: boolean; pending: Intent[]; conflict: boolean; initializeKey?:string };
type Receipt = { revision: number; preferences: NotificationPreferences | null; promptSeen: boolean; conflict?: boolean };
function validateReceipt(value:Receipt) {
  if(!value||!Number.isSafeInteger(value.revision)||value.revision<0||typeof value.promptSeen!=='boolean'
    ||(value.preferences!==null&&!validNotificationPreferences(value.preferences)))throw Error('invalid_preference_receipt');
  return value;
}
let state: State | null = null, flight: Promise<boolean> | null = null, retry: ReturnType<typeof setTimeout> | null = null;
let retries = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(fn => {try{fn();}catch{console.warn('[notifications] observer_failed');}});
export const subscribeNotificationPreferences = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
function current(): State | null {
  const owner = sessionUserId();
  if (!owner) return null;
  if (state?.owner === owner) return state;
  try {
    const saved = JSON.parse(storage.getString(kNotificationPreferences.name) || 'null') as State | null;
    if (saved?.owner === owner && validNotificationPreferences(saved.preferences) && Array.isArray(saved.pending)) {
      state = saved; return state;
    }
  } catch {}
  state = { owner, revision: 0, preferences: defaultNotificationPreferences(), configured: false,
    promptSeen: false, pendingPrompt: false, pending: [], conflict: false };
  return state;
}
export function getNotificationPreferences() { return current(); }
function persist(next: State) {
  // Write before publishing: a disk failure must not report a successful save.
  storage.set(kNotificationPreferences.name, JSON.stringify(next)); state = next; emit();
}
export function saveNotificationPreferences(preferences: NotificationPreferences) {
  const s = current(); if (!s || !validNotificationPreferences(preferences)) throw Error('invalid_notification_preferences');
  if(s.conflict)throw Error('notification_preferences_conflict');
  const frozen = JSON.parse(JSON.stringify(preferences)) as NotificationPreferences;
  const revision = s.revision + s.pending.length;
  // Never mutate/re-key a submitted intent, including one with an uncertain response.
  persist({ ...s, preferences: frozen, configured: true,
    pending: [...s.pending, { id: Crypto.randomUUID(), revision, preferences: frozen,...(s.initializeKey?{afterDefaults:true}:{}) }] });
  void syncNotificationPreferences();
}
/** Called only after OS permission is granted. Persist the one-time intent
 * before opening preferences; Back discards edits, not this initial opt-in. */
export function ensureNotificationDefaults(){
 const s=current();if(!s)return false;
 if(s.configured||s.initializeKey||s.pending.length)return true;
 try{persist({...s,initializeKey:Crypto.randomUUID()});}
 catch{console.warn('[notifications] default preferences could not be stored');return false;}
 void syncNotificationPreferences();return true;
}
export function markNotificationPromptSeen() {
  const s = current(); if (!s || s.promptSeen) return;
  persist({ ...s, promptSeen: true, pendingPrompt: true }); void syncNotificationPreferences();
}
function scheduleRetry() {
  if (retry || AppState.currentState !== 'active') return;
  retry = setTimeout(() => { retry = null; void syncNotificationPreferences(); }, Math.min(5000 * 2 ** Math.min(retries++, 6), 300000));
}
/** Serialized, epoch guarded reconciliation. A 409 is not silently rebased. */
export function syncNotificationPreferences(): Promise<boolean> {
  if (flight) return flight;
  const s = current(); if (!s) return Promise.resolve(false);
  const owner = s.owner, epoch = sessionEpoch(), valid = () => owner === sessionUserId() && epoch === sessionEpoch();
  const work = (async () => {
    let receipt = validateReceipt(await apiClient.get<Receipt>('/api/notifications/preferences'));
    if (!valid()) return false;
    let latest = current()!;
    if(latest.initializeKey){
      if(!validNotificationPreferences(receipt.preferences)&&(!latest.pending.length||latest.pending.every(i=>i.afterDefaults))){
        receipt=validateReceipt(await apiClient.post<Receipt>('/api/notifications/preferences',{
          action:'initialize',idempotencyKey:latest.initializeKey,
        }));
        if(!valid())return false;
      }
      latest=current()!;
      if(validNotificationPreferences(receipt.preferences)){
        // These edits have NEVER been submitted: initialization resolves their
        // starting CAS revision. Retried/submitted saves keep immutable keys.
        const pending=latest.pending.map((i,index)=>i.afterDefaults?
          {id:i.id,revision:receipt.revision+index,preferences:i.preferences}:i);
        persist({...latest,initializeKey:undefined,revision:receipt.revision,pending,configured:true,
          preferences:pending.length?latest.preferences:receipt.preferences,promptSeen:latest.promptSeen||receipt.promptSeen});
      }else if(latest.pending.length)persist({...latest,initializeKey:undefined});
      latest=current()!;
    }
    if (!latest.pending.length && !latest.conflict && validNotificationPreferences(receipt.preferences)) {
      persist({ ...latest, revision: receipt.revision, preferences: receipt.preferences, configured: true,
        promptSeen: latest.promptSeen || receipt.promptSeen });
    } else if (receipt.promptSeen && !latest.promptSeen) persist({ ...latest, promptSeen: true });
    latest = current()!;
    if (latest.pendingPrompt) {
      await apiClient.post('/api/notifications/preferences', { action: 'prompt-seen' });
      if (!valid()) return false;
      persist({ ...current()!, pendingPrompt: false });
    }
    while (valid() && current()!.pending.length && !current()!.conflict) {
      const intent = current()!.pending[0];
      receipt = validateReceipt(await apiClient.post<Receipt>('/api/notifications/preferences', {
        action: 'save', idempotencyKey: intent.id, expectedRevision: intent.revision, preferences: intent.preferences,
      }));
      if (!valid()) return false;
      latest = current()!;
      if (receipt.conflict) { persist({ ...latest, conflict: true }); return false; }
      if (!validNotificationPreferences(receipt.preferences) || receipt.revision !== intent.revision + 1) throw Error('invalid_preference_receipt');
      const pending = latest.pending.filter(i => i.id !== intent.id);
      persist({ ...latest, revision: receipt.revision, pending,
        preferences: pending.length ? latest.preferences : receipt.preferences, configured: true });
    }
    return !current()?.conflict;
  })().catch(() => false);
  flight = work;
  void work.then(ok => {
    if (flight === work) flight = null;
    if (!valid()) return;
    if (ok) { retries = 0; if (retry) clearTimeout(retry); retry = null;
      if(current()?.pending.length||current()?.pendingPrompt)void syncNotificationPreferences();
    }
    else if (!current()?.conflict) scheduleRetry();
  });
  return work;
}
/** Explicit review discards only unaccepted proposals, never an ambiguous receipt. */
export async function reloadNotificationPreferences() {
  const s = current(), epoch = sessionEpoch(); if (!s?.conflict) return;
  const receipt = validateReceipt(await apiClient.get<Receipt>('/api/notifications/preferences'));
  if (epoch !== sessionEpoch() || s.owner !== sessionUserId() || !validNotificationPreferences(receipt.preferences)) return;
  persist({ ...current()!, revision: receipt.revision, preferences: receipt.preferences, pending: [], conflict: false, configured: true });
}
subscribeSessionIdentity(() => { state = null; flight = null; if (retry) clearTimeout(retry); retry = null; retries = 0; emit(); });
AppState.addEventListener('change', value => {
  if (value === 'active') void syncNotificationPreferences();
  else if (retry) { clearTimeout(retry); retry = null; }
});
