import { useSyncExternalStore } from 'react';
import type { DoodleHistoryItem, DoodleWork } from '@novame/domain';
import { kDoodleArchiveIndex, kDoodleArchiveWork } from '@/shared/storage';
import { sessionUserId, subscribeSessionIdentity } from './session-lifecycle';
import { storage } from './storage';

export type DoodleArchiveItem = DoodleHistoryItem & {
  pair: string;
  partner: string;
  partnerName?: string;
  private?: boolean;
  delivery?: 'sending'|'saved';
  sendPrice?: number;
  editorDraftId?: string;
  backedUpGeneration?: string;
  downloadPending?: boolean;
  seenPending?: boolean;
};
const empty: readonly DoodleArchiveItem[] = [];
const listeners = new Set<() => void>();
let snapshot: { owner: string; items: readonly DoodleArchiveItem[] } | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function notify() {
  listeners.forEach(listener => listener());
}
subscribeSessionIdentity(() => { snapshot = undefined; notify(); });

function decode<T>(key: string): T | null {
  try { return JSON.parse(storage.getString(key) ?? 'null'); }
  catch { return null; }
}

export function doodleArchive(owner: string | null | undefined) {
  if (!owner || owner !== sessionUserId()) return empty;
  if (snapshot?.owner !== owner) {
    snapshot = { owner, items: decode<DoodleArchiveItem[]>(kDoodleArchiveIndex.keyFor(owner)) ?? empty };
  }
  return snapshot.items;
}

export function useDoodleArchive(owner: string | null | undefined) {
  return useSyncExternalStore(subscribe, () => doodleArchive(owner), () => empty);
}

const workKey = (owner: string, id: string) => kDoodleArchiveWork.keyFor(`${owner}:${id}`);

export function archivedDoodle(owner: string | null | undefined, id: string) {
  if (!owner || !doodleArchive(owner).some(item => item.id === id)) return null;
  return decode<DoodleWork>(workKey(owner, id));
}

function writeIndex(owner: string, items: readonly DoodleArchiveItem[]) {
  if (owner !== sessionUserId()) throw Error('session_changed');
  storage.set(kDoodleArchiveIndex.keyFor(owner), JSON.stringify(items));
  snapshot = { owner, items };
  notify();
}

export function archiveDoodle(owner: string, item: DoodleArchiveItem, work: DoodleWork) {
  if (owner !== sessionUserId()) throw Error('session_changed');
  const previous = doodleArchive(owner);
  if (previous.some(existing => existing.id === item.id) && archivedDoodle(owner, item.id)) return;
  // Both encrypted writes must succeed before the server may delete its copy.
  storage.set(workKey(owner, item.id), JSON.stringify(work));
  writeIndex(owner, [...previous.filter(existing => existing.id !== item.id), item]
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt) || b.id.localeCompare(a.id)));
}

export function updateArchivedDoodle(owner: string, id: string, update: Partial<DoodleArchiveItem>) {
  if (owner !== sessionUserId()) return;
  const previous = doodleArchive(owner);
  if (!previous.some(item => item.id === id)) return;
  writeIndex(owner, previous.map(item => item.id === id ? { ...item, ...update } : item));
}

export function removeArchivedDoodle(owner: string, id: string) {
  if (owner !== sessionUserId()) throw Error('session_changed');
  writeIndex(owner, doodleArchive(owner).filter(item => item.id !== id));
  storage.remove(workKey(owner, id));
}
