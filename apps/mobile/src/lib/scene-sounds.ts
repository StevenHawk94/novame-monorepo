import { AppState } from 'react-native';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { createSceneSoundBank } from './scene-sound-bank';
import { FOREGROUND_AUDIO_MODE } from './foreground-audio-mode';
import { getInteractionPreferences } from './interaction-preferences';
import { privateAudioFocused } from './burrow-audio-focus';

const sources = {
  heartbeat: require('../../assets/sound-effect/03_Double_Heartbeat.mp3'),
  clink: require('../../assets/sound-effect/03_Magic_Sparkle.mp3'),
  sparkle: require('../../assets/sound-effect/03_Magic_Sparkle.mp3'),
  woodland: require('../../assets/sound-effect/04_Woodland_Treasure.mp3'),
  digging: require('../../assets/sound-effect/digging.MP3'),
};
export const sceneSounds = createSceneSoundBank({
  mode: () => setAudioModeAsync(FOREGROUND_AUDIO_MODE),
  create: key => createAudioPlayer(sources[key], { updateInterval: 1000, keepAudioSessionActive: false }),
  allowed: () => AppState.currentState === 'active' && getInteractionPreferences().sound && !privateAudioFocused(),
});
