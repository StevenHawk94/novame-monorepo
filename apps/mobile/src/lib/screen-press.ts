// Expo Router 6 queues imperative stack actions until its root effect dispatches
// them. Read that actual queue; an ignored action or a cancelled transition
// cannot leave a timer/lock behind. Preloads and parameter edits are unrelated.
import {routingQueue} from 'expo-router/build/global-state/routing';

const screenChanges = new Set(['PUSH', 'NAVIGATE', 'REPLACE', 'POP_TO', 'POP_TO_TOP', 'GO_BACK', 'POP', 'JUMP_TO']);
export function canStartScreenPress(source: {isFocused(): boolean} | undefined) {
  return (!source || source.isFocused()) && !routingQueue.snapshot().some(action => screenChanges.has(action.type));
}
