import { startTransition } from 'react';
import { AppState } from 'react-native';
import { afterUiSettles } from './ui-idle';
import { uiWorkPriority } from './ui-work-priority';
import { getHomeEntryState, subscribeHomeEntry } from './home-entry-readiness';
import { isOverlayPresent, subscribeOverlayPresence } from './overlay-presence';

type Job = { delayMs: number; run: () => void | Promise<unknown> };
type PendingJob = Job & { at: number; batch: object };

// One speculative CPU start at a time across tabs, native destinations, module
// evaluation and sound warmups. Never schedule user commands through this queue.
const pending: PendingJob[] = [];
let cancelScheduled: (() => void) | undefined;
let releaseSubscriptions: (() => void) | undefined;
let painting = false;
let frame: number | undefined;
let paintGeneration = 0;

const covered = () => AppState.currentState !== 'active'
  || getHomeEntryState().pending || isOverlayPresent();

function stopIfEmpty() {
  if (pending.length || painting) return;
  cancelScheduled?.(); cancelScheduled = undefined;
  releaseSubscriptions?.(); releaseSubscriptions = undefined;
}

function schedule() {
  cancelScheduled?.(); cancelScheduled = undefined;
  if (!pending.length) { stopIfEmpty(); return; }
  if (painting || covered()) return;
  pending.sort((a, b) => a.at - b.at);
  cancelScheduled = afterUiSettles(() => {
    cancelScheduled = undefined;
    if (covered()) return;
    const job = pending.shift();
    if (!job) { stopIfEmpty(); return; }
    painting = true;
    const generation = ++paintGeneration;
    // React may interrupt speculative renders for a real press. A synchronous
    // module/native call cannot be preempted; never start several in one turn.
    try {
      startTransition(() => { void Promise.resolve(job.run()).catch(() => {}); });
    } catch { /* An optional warmup must not starve the remaining jobs. */ }
    // Allow the resulting native layout/paint to run before another CPU start.
    // Do not await network/media promises: a hung optional read cannot hold
    // unrelated warmups, and never holds input, focus or the launch cover.
    frame = requestAnimationFrame(() => {
      if (generation !== paintGeneration) return;
      frame = requestAnimationFrame(() => {
        if (generation !== paintGeneration) return;
        frame = undefined; painting = false; schedule();
      });
    });
  }, { delayMs: Math.max(32, pending[0].at - Date.now()) });
}

/** Existing bounded warmups only. Touch/transition priority pauses pending work;
 * it never disables buttons, alters readiness or cancels an accepted action. */
export function stageSpeculativeJobs(jobs: readonly Job[]): () => void {
  if (!jobs.length) return () => {};
  const batch = {}, now = Date.now();
  pending.push(...jobs.map(job => ({ ...job, at: now + job.delayMs, batch })));
  if (!releaseSubscriptions) {
    const priority = uiWorkPriority.subscribe(schedule);
    const entry = subscribeHomeEntry(schedule);
    const overlay = subscribeOverlayPresence(schedule);
    const app = AppState.addEventListener('change', () => {
      // RAF is suspended in the background; do not retain its paint lease.
      if (AppState.currentState !== 'active' && painting) {
        paintGeneration++;
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined; painting = false;
      }
      schedule();
    });
    releaseSubscriptions = () => { priority(); entry(); overlay(); app.remove(); };
  }
  schedule();
  return () => {
    for (let i = pending.length - 1; i >= 0; i--) if (pending[i].batch === batch) pending.splice(i, 1);
    schedule();
  };
}
