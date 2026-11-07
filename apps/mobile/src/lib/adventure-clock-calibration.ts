import { useSyncExternalStore } from 'react';
import { subscribeSessionIdentity } from './session-lifecycle';
import type { MajorUpdateBootstrap } from './app-major-update-api';

/** Explicit foreground/final-window samples, never ordinary Start receipts.
 * Session memory only: Bootstrap and the durable journal own recovery. */
export type AdventureClockCalibration = { revision: number; serverNow: number; endsAt: number; receivedAt: number };
const samples = new Map<string, AdventureClockCalibration>(), listeners = new Set<() => void>();
let revision = 0;
const keyFor = (data: MajorUpdateBootstrap) => `${data.profile.id}:${data.partner?.id ?? 'solo'}:${data.pairVersion ?? ''}:${data.activeAdventure?.id ?? ''}`;
export function calibrateAdventureClock(data: MajorUpdateBootstrap, receivedAt: number) {
  const a = data.activeAdventure, serverNow = Date.parse(data.serverNow), endsAt = Date.parse(a?.ends_at ?? '');
  if (!a || a.status !== 'in_progress' || a.localStartPending || a.id.startsWith('pending:')
    || !Number.isFinite(serverNow) || !Number.isFinite(endsAt) || !Number.isFinite(receivedAt)) return;
  samples.set(keyFor(data), { revision: ++revision, serverNow, endsAt, receivedAt });
  if (samples.size > 8) samples.delete(samples.keys().next().value!);
  listeners.forEach(fn => fn());
}
export function useAdventureClockCalibration(data: MajorUpdateBootstrap) {
  const key = keyFor(data);
  return useSyncExternalStore(fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => samples.get(key), () => undefined);
}
subscribeSessionIdentity(() => { samples.clear(); listeners.forEach(fn => fn()); });

/** Persisted local start time avoids clock skew and remount/restart resets.
 * This estimate is display-only; it never authorizes arrival or a reward. */
export function adventureIntentRemaining(job: { localStartedAt?: number; startedAt?: string; previewEndsAt?: string } | null | undefined, localNow = Date.now()) {
  const span = Date.parse(job?.previewEndsAt ?? '') - Date.parse(job?.startedAt ?? '');
  return typeof job?.localStartedAt==='number' && Number.isFinite(job.localStartedAt) && job.localStartedAt>=0 && Number.isFinite(span) && span > 0
    ? Math.max(0, span - Math.max(0, localNow - job.localStartedAt)) : undefined;
}
