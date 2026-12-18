/**
 * In-memory visual hand-off for cold launch, long resume and external entry.
 * Cached native/local visuals paint underneath the cover immediately; only
 * data that can have changed while the app was away is revalidated.
 */
export const HOME_ENTRY_ASSETS = [
  'scene', 'companion', 'menu', 'outfits', 'scenes',
  'tab:index', 'tab:court', 'tab:friends', 'tab:status', 'tab:bags',
  'home-layout', 'home-data', 'tabs-layout',
  'home-copy', 'tabs-input',
  'burrow-notifications',
  'friends-background', 'friends-data', 'entry-copy',
  'tab:burrow', 'tab:quests', 'tab:shop', 'tab:love', 'tab:collection', 'burrow-layout', 'burrow-data', 'burrow-art',
] as const;

export type HomeEntryAsset = typeof HOME_ENTRY_ASSETS[number];
export type HomeEntryTarget = 'home' | 'friends' | 'current';
type FollowUp = 'notification-settings' | null;
type EntryState = {
  pending: boolean;
  returning?: boolean;
  personalReady?: boolean;
  resumeRequired: boolean;
  forceData: boolean;
  target: HomeEntryTarget;
  attempt: number;
  ready: readonly HomeEntryAsset[];
  failed: boolean;
  after: FollowUp;
  startedAt: number;
};

const SHARED_ASSETS: readonly HomeEntryAsset[] = [
  'tab:index', 'tab:court', 'tab:friends', 'tab:status', 'tab:bags',
  'tabs-layout', 'entry-copy',
];
const HOME_ASSETS: readonly HomeEntryAsset[] = [
  ...SHARED_ASSETS,
  'scene', 'companion', 'menu', 'outfits', 'scenes', 'home-layout', 'home-data', 'home-copy',
];
const FRIENDS_ASSETS: readonly HomeEntryAsset[] = [
  ...SHARED_ASSETS, 'friends-background', 'friends-data',
];
let experience: 'legacy' | 'burrow' = 'legacy';
export function setHomeEntryExperience(value: 'legacy' | 'burrow'): void {
  if (experience === value) return;
  experience = value;
  publish({ ...state });
}

let state: EntryState = {
  pending: false,
  resumeRequired: false,
  forceData: false,
  target: 'home',
  attempt: 0,
  ready: [],
  failed: false,
  after: null,
  startedAt: 0,
};
// Fixed vocabulary, last attempt only. No account or route parameters.
type LaunchMilestone=HomeEntryAsset|'personal'|'notices'|'fonts'|'released'|'timeout'|'auth';
let milestones:Partial<Record<LaunchMilestone,number>>={};
export function recordLaunchPoint(stage:LaunchMilestone){
  const start=state.pending?state.startedAt:coldLaunchBudget?.startedAt??homeBudget?.startedAt;
  if(start!==undefined) milestones[stage]??=Math.max(0,Date.now()-start);
}
export function launchSamples(){return {...milestones};}
const listeners = new Set<() => void>();
export const HOME_RESUME_AFTER_MS = 30 * 60_000;
export const HOME_ENTRY_TIMEOUT_MS = 5_000;
export const ANNOUNCEMENT_ENTRY_TIMEOUT_MS = 10_000;
export type LaunchVisualBudget = { startedAt: number; deadlineAt: number; settled: boolean; cold?:true };
let coldLaunchBudget: LaunchVisualBudget | null = null;
let homeBudget: LaunchVisualBudget | null = null;
export function createLaunchVisualBudget(): LaunchVisualBudget {
  const startedAt = Date.now();
  return { startedAt, deadlineAt: startedAt + HOME_ENTRY_TIMEOUT_MS, settled: false };
}
/** Reserved at JS root evaluation, before fonts/auth/notices start. */
export function beginColdLaunchBudget(): LaunchVisualBudget {
  return coldLaunchBudget ??= {...createLaunchVisualBudget(),cold:true};
}
export function releaseColdLaunchBudget(): void { coldLaunchBudget = null; }
export const coldLaunchRemainingMs = ():number => coldLaunchBudget ? launchBudgetRemainingMs(coldLaunchBudget)
  : homeBudget?.cold ? launchBudgetRemainingMs(homeBudget) : HOME_ENTRY_TIMEOUT_MS;
export function launchBudgetRemainingMs(budget: LaunchVisualBudget): number {
  return Math.max(0, budget.deadlineAt - Date.now());
}
/** Only a current, eligible unread announcement received before the ordinary
 * deadline can extend the SAME budget. Never add another ten seconds. */
export function extendLaunchBudgetForAnnouncement(budget: LaunchVisualBudget): boolean {
  if (budget.settled || Date.now() >= budget.startedAt + HOME_ENTRY_TIMEOUT_MS) return false;
  budget.deadlineAt = budget.startedAt + ANNOUNCEMENT_ENTRY_TIMEOUT_MS;
  if (state.pending && homeBudget === budget) publish({ ...state });
  return true;
}
export function currentHomeVisualBudget(): LaunchVisualBudget {
  return homeBudget ?? coldLaunchBudget ?? createLaunchVisualBudget();
}
/** One visual budget across onboarding, auth Splash and mounted Home.
 * This does not abort the independent, longer-lived network/setup requests. */
export const homeEntryTimeoutMs = (): number => HOME_ENTRY_TIMEOUT_MS;
export const homeEntryRemainingMs = (): number => state.pending
  ? Math.max(0, (homeBudget?.deadlineAt ?? state.startedAt + HOME_ENTRY_TIMEOUT_MS) - Date.now())
  : HOME_ENTRY_TIMEOUT_MS;
let backgroundAt: number | null = null;

export function isHomeEntryRoute(segments: readonly string[]): boolean {
  return segments[0] === '(main)' && segments[1] === '(tabs)'
    && (segments.length === 2 || (segments.length === 3 && segments[2] === 'index'));
}

export function isFriendsEntryRoute(segments: readonly string[]): boolean {
  return segments[0] === '(main)' && segments[1] === '(tabs)' && segments[2] === 'friends';
}

/** Inactive (StoreKit, Face ID, notification shade) is not a long background. */
export function observeHomeEntryAppState(value: string, now = Date.now()): void {
  if (value === 'background' && backgroundAt === null) backgroundAt = now;
  if (value !== 'active') return;
  const elapsed = backgroundAt === null ? 0 : now - backgroundAt;
  backgroundAt = null;
  if (elapsed < HOME_RESUME_AFTER_MS) return;
  // Queue while another screen is open; the mounted main route chooses the
  // correct target and never dismisses an unfinished activity.
  publish({
    ...state,
    pending: false,
    resumeRequired: true,
    forceData: false,
    ready: [],
    failed: false,
  });
}

export const getHomeEntryState = (): EntryState => state;
export function subscribeHomeEntry(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function publish(next: EntryState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

export function beginHomeEntry(options?: {
  returning?: boolean;
  forceHomeData?: boolean;
  target?: HomeEntryTarget;
}): void {
  const forceData = options?.forceHomeData === true;
  const target = options?.target ?? (state.pending ? state.target : 'home');
  if (state.pending) {
    // A push/deep link must not inherit an ordinary launch's visual shortcut.
    if (state.returning && options?.returning !== true) {
      publish({...state, returning:false, personalReady:false});
    }
    // A cold launch may already own the cover when an external event arrives.
    // A different explicit target starts a clean attempt; the same target is
    // simply upgraded to a forced server revalidation.
    if (options?.target && target !== state.target) {
      publish({
        ...state,
        target,
        forceData,
        attempt: state.attempt + 1,
        ready: [],
        failed: false,
        // External routing changes the destination, not the launch deadline.
        startedAt: state.startedAt,
      });
    } else if (forceData && !state.forceData) {
      publish({ ...state, forceData: true });
    }
    return;
  }
  if(!coldLaunchBudget)milestones={};
  homeBudget = coldLaunchBudget ?? createLaunchVisualBudget();
  // Deep-link starts can bypass app/index. Adoption itself consumes the
  // reservation so future independent entries cannot inherit an old deadline.
  coldLaunchBudget = null;
  publish({
    ...state,
    pending: true,
    returning: !!homeBudget.cold && target==='home' && options?.returning===true,
    personalReady:false,
    resumeRequired: false,
    forceData,
    target,
    attempt: state.attempt + 1,
    ready: [],
    failed: false,
    startedAt: homeBudget.startedAt,
  });
}

export function deferHomeEntryNotification(): void {
  if (state.pending) publish({ ...state, after: 'notification-settings' });
}

function requiredAssets(target: HomeEntryTarget): readonly HomeEntryAsset[] {
  if (experience === 'burrow' && target !== 'current') return [
    'tab:index', 'tab:burrow', 'tab:quests', 'tab:shop', 'tab:friends',
    'tabs-layout', 'tabs-input', 'burrow-layout', 'burrow-data', 'burrow-art', 'burrow-notifications',
  ];
  if (target === 'home') return HOME_ASSETS;
  if (target === 'friends') return FRIENDS_ASSETS;
  return ['entry-copy'];
}

/** Visual handoff only. This never publishes a notification, grants access
 * or changes the notification readiness controller. */
export function setPersonalHomeReady(ready:boolean, attempt:number) {
  if(ready && state.pending && state.returning && state.attempt===attempt)recordLaunchPoint('personal');
  if(state.pending && state.returning && state.attempt===attempt && state.personalReady!==ready)
    publish({...state,personalReady:ready});
}
function personalHomeReady(){
  return state.returning && state.personalReady && state.target==='home' && !state.after;
}
export function homeEntryIsReady(): boolean {
  return state.pending && requiredAssets(state.target).every(asset => state.ready.includes(asset)
    || asset==='burrow-notifications' && !!personalHomeReady());
}

/** Android waits for JS data/layout, never for an image decoder callback. */
export function homeEntryDataIsReady(): boolean {
  if (experience === 'burrow' && state.target !== 'current') {
    return state.ready.includes('burrow-data') && state.ready.includes('burrow-layout') && state.ready.includes('burrow-art') && state.ready.includes('tabs-input') && (state.ready.includes('burrow-notifications') || !!personalHomeReady());
  }
  return state.target !== 'home' || (state.ready.includes('home-data') && state.ready.includes('home-copy'));
}

export function markHomeEntryAsset(asset: HomeEntryAsset, attempt: number): void {
  if (!state.pending || attempt !== state.attempt || state.ready.includes(asset)) return;
  recordLaunchPoint(asset);
  publish({ ...state, ready: [...state.ready, asset] });
}

/** A layout may already have painted while its native navigator loses focus. */
export function revokeHomeEntryInput(attempt: number): void {
  if (!state.pending || attempt !== state.attempt || !state.ready.includes('tabs-input')) return;
  publish({ ...state, ready: state.ready.filter(asset => asset !== 'tabs-input') });
}
export function revokeHomeEntryNotifications(attempt:number):void{
  if(!state.pending||attempt!==state.attempt||!state.ready.includes('burrow-notifications'))return;
  publish({...state,ready:state.ready.filter(asset=>asset!=='burrow-notifications')});
}

export function failHomeEntry(attempt: number): void {
  if (!state.pending || attempt !== state.attempt || homeEntryIsReady() || state.failed) return;
  publish({ ...state, failed: true });
}

export function retryHomeEntry(): void {
  if (!state.pending) return;
  publish({ ...state, attempt: state.attempt + 1, ready: [], personalReady:false, failed: false });
}

export function finishHomeEntry(attempt: number, allowUnready = false): FollowUp {
  if (attempt !== state.attempt || (!allowUnready && !homeEntryIsReady())) return null;
  recordLaunchPoint('released');
  const after = state.after;
  publish({ ...state, pending: false, after: null });
  return after;
}

/** Defensive fail-open. Late callbacks are ignored after release. */
export function timeoutHomeEntry(attempt: number): FollowUp {
  if (!state.pending || attempt !== state.attempt) return null;
  recordLaunchPoint('timeout');
  // Home already paints cached or bundled starter visuals without inventing
  // wallet/ownership/Plus facts. Failed network readiness cannot trap entry.
  const after = state.after;
  publish({ ...state, pending: false, failed: true, after: null });
  return after;
}
