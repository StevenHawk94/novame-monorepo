import type { MajorUpdateBootstrap } from './app-major-update-api';
import { storage } from './storage';
import { kQuestProgress } from '../shared/storage/keys';
import { createQuestProgress, questScope, type QuestIntent } from './quest-progress-model';
import { sessionUserId, subscribeSessionIdentity } from './session-lifecycle';

import { burrowEconomicDay } from './burrow-local-day';

let refresh = () => {};
let read: () => MajorUpdateBootstrap | null = () => null;
const listeners = new Set<() => void>();
export const questProgress = createQuestProgress({
  load: () => JSON.parse(storage.getString(kQuestProgress.name) ?? 'null'),
  save: value => storage.set(kQuestProgress.name,JSON.stringify(value)),
  changed: () => listeners.forEach(fn => fn()),
});
subscribeSessionIdentity(() => questProgress.reload(sessionUserId()??null));
export function configureQuestProgress(provider: typeof read, changed: () => void, refreshAfterReceipt: () => void) {
  refresh = refreshAfterReceipt; read = provider; listeners.add(changed);
}
export function subscribeQuestProgress(changed:()=>void) {
  listeners.add(changed); return()=>{listeners.delete(changed);};
}
export function currentQuestData() {
  const data = read(); return data?.profile.id === sessionUserId() ? data : null;
}
/** Schedule an authoritative milestone count after a committed room action. */
export function refreshRoomQuests() { refresh(); }
export function confirmSentRoomQuest(questId: 'send_meme' | 'send_doodle', owner: string, pair: string, id: string, sentAt?: string) {
  refresh();
  const data = currentQuestData();
  if (!data || data.profile.id !== owner || data.pairVersion !== pair || !sentAt || !id) return;
  const sent = Date.parse(sentAt);
  if (!Number.isFinite(sent) || burrowEconomicDay(data, sent) !== data.localDate) return;
  const intent = questProgress.capture(data, questId);
  if (intent.assignmentId) questProgress.fact(questId + ':' + id, intent, 'confirmed');
}
export function captureQuestFact(questId: string): QuestIntent | undefined {
  const data = currentQuestData(); return data ? questProgress.capture(data,questId) : undefined;
}
export function guardQuestClaim(intent: QuestIntent) {
  const data = currentQuestData();let verified=intent.verified;
  if(data&&intent.assignmentId){
    try{verified=verified||questProgress.captureClaim(data,intent.assignmentId).verified;}catch{}
  }
  questProgress.guard({...intent,verified},data ? questScope(data) : null);
}
