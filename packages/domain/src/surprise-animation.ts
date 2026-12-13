import {SURPRISE_COLLECTION} from './surprise-collection';
export {SURPRISE_COLLECTION, SURPRISE_LOVE_FIRST_ID, SURPRISE_SEASONAL_FIRST_ID} from './surprise-collection';
/** Permanent wire IDs. Never infer identity from the selector's position. */
export const SURPRISE_ANIMATIONS = [
  { id: 0, key: 'rainstorm', name: 'Rainstorm', count: 20 },
  { id: 1, key: 'peekaboo', name: 'Peekaboo', count: 8 },
  { id: 2, key: 'squadRush', name: 'Squad Rush', count: 20 },
  { id: 3, key: 'orbitMode', name: 'Orbit Mode', count: 10 },
  { id: 4, key: 'jellyBounce', name: 'Jelly Bounce', count: 4 },
  { id: 5, key: 'fullyUnhinged', name: 'Fully Unhinged', count: 7 },
  { id: 6, key: 'snekTrain', name: 'Snek Train', count: 28 },
  { id: 7, key: 'vibeWave', name: 'Vibe Wave', count: 35 },
  { id: 8, key: 'infiniteMe', name: 'Infinite Me', count: 9 },
  { id: 9, key: 'heartParade', name: 'Heart Parade', count: 23 },
  ...SURPRISE_COLLECTION.map(row=>({...row,count:1})),
] as const;
export type SurpriseAnimationId = typeof SURPRISE_ANIMATIONS[number]['id'];
/** Retired IDs remain readable and replayable; never renumber stored messages. */
export const SURPRISE_ANIMATION_OPTIONS = SURPRISE_ANIMATIONS.filter(option => option.id >= 10);
export function isSurpriseAnimationId(value: unknown): value is SurpriseAnimationId {
  'worklet';
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 62;
}
/** Tolerant reading only. New sends must use strict validation. */
export function surpriseAnimationId(value: unknown): SurpriseAnimationId {
  return isSurpriseAnimationId(value) ? value : 0;
}
/** Only editable drafts adopt the current selection. Paid intents stay frozen. */
export function selectableSurpriseAnimationId(value: unknown): SurpriseAnimationId {
  const id = surpriseAnimationId(value);
  return SURPRISE_ANIMATION_OPTIONS.some(option => option.id === id) ? id : 10;
}
/** Absence preserves the exact legacy digest, including old paid outboxes. */
export function surpriseDigestInput(frame: string, duration: number, photo: string, audio: string, animationId?: number) {
  return JSON.stringify(animationId === undefined ? [frame, duration, photo, audio]
    : [animationId>=10?'surprise-head-v2':'surprise-animation-v1', frame, duration, photo, audio, animationId]);
}
export const headSurpriseAnimation=(frame:string)=>SURPRISE_COLLECTION.find(row=>row.frame===frame);
