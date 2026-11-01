import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { sceneSounds } from './scene-sounds';
import { SHORT_SCENE_SOUNDS, type SceneSound } from './scene-sound-bank';
import { getInteractionPreferences, subscribeInteractionPreferences } from './interaction-preferences';
import { privateAudioFocused, subscribePrivateAudioFocus } from './burrow-audio-focus';
import { sessionEpoch, subscribeSessionIdentity } from './session-lifecycle';
import { stageSpeculativeJobs } from './speculative-preload';

/** Mounted once in MainLayout; four tiny effects warm one per idle turn. No
 * audio dependency participates in Home/route readiness or business state. */
export function useSceneSoundPreparation(enabled: boolean) {
  useEffect(() => {
    let cancel = () => {};
    function update() {
      cancel();
      const allowed = enabled && AppState.currentState === 'active' && getInteractionPreferences().sound && !privateAudioFocused();
      sceneSounds.enable(allowed);
      if (allowed) cancel = stageSpeculativeJobs(SHORT_SCENE_SOUNDS.map((key, index) => ({ delayMs: 80 + index * 40, run: () => sceneSounds.prepare(key) })));
    }
    update();
    const app = AppState.addEventListener('change', update);
    const preference = subscribeInteractionPreferences(update);
    const focus = subscribePrivateAudioFocus(update);
    const identity = subscribeSessionIdentity(() => { cancel(); sceneSounds.reset(); update(); });
    return () => { cancel(); app.remove(); preference(); focus(); identity(); sceneSounds.enable(false); sceneSounds.reset(); };
  }, [enabled]);
}

/** A page lifetime owns playback, not the short-lived chest/dialogue child. */
export function useSceneSounds(looping = false) {
  const owner = useRef<object>({}), focused = useRef(false), epoch = useRef(sessionEpoch());
  useFocusEffect(useCallback(() => {
    focused.current = true;
    epoch.current = sessionEpoch();
    if (looping) sceneSounds.loop(owner.current);
    return () => { focused.current = false; sceneSounds.stop(owner.current); };
  }, [looping]));
  const play = useCallback((key: SceneSound) => focused.current && epoch.current === sessionEpoch() && sceneSounds.play(key, owner.current), []);
  const stop = useCallback(() => sceneSounds.stop(owner.current), []);
  const loop = useCallback(() => { if (focused.current && epoch.current === sessionEpoch()) sceneSounds.loop(owner.current); }, []);
  return { play, stop, loop };
}
