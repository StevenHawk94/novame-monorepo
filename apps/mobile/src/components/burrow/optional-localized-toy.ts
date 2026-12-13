import { Platform, TurboModuleRegistry } from 'react-native';

// Older dev binaries can still show the native fallback without loading Skia.
export function localizedToyModule(): typeof import('./localized-toy') | undefined {
  if (Platform.OS === 'web' || (globalThis as {SkiaApi?:unknown}).SkiaApi || TurboModuleRegistry.get('RNSkiaModule')) {
    try { return require('./localized-toy'); } catch { return undefined; }
  }
}
