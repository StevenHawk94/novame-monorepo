import { AppState } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { Asset } from 'expo-asset';
import { randomUUID } from 'expo-crypto';
import { setAudioModeAsync } from 'expo-audio';
import { FOREGROUND_AUDIO_MODE } from './foreground-audio-mode';
import { getInteractionPreferences } from './interaction-preferences';
import { privateAudioFocused } from './burrow-audio-focus';
import { createMonsterSound, type MonsterAudioNative } from './monster-sound-controller';

export const monsterSlaps = createMonsterSound({
  native: requireOptionalNativeModule<MonsterAudioNative>('MonsterAudio'),
  allowed: () => AppState.currentState === 'active' && getInteractionPreferences().sound && !privateAudioFocused(),
  mode: () => setAudioModeAsync(FOREGROUND_AUDIO_MODE),
  token: randomUUID,
  source: async () => {
    const asset = Asset.fromModule(require('../../assets/sound-effect/02_Cartoon_Slap_Attack.wav'));
    await asset.downloadAsync();
    if (!asset.localUri) throw new Error('Monster impact is not local');
    return asset.localUri;
  },
});
