import {useEffect, useState} from 'react';
import {Skia, type SkImage} from '@shopify/react-native-skia';
import {normalizeMetroAssetUri} from './metro-asset-uri';
import {sessionEpoch, subscribeSessionIdentity} from './session-lifecycle';

// Expo Image's decoded references cannot be consumed by a Skia canvas. Keep
// the actual renderer bitmap, not merely a warmed URI in a different loader.
// Four current portraits cover the picker, current draft and recent playback.
const ready = new Map<string, SkImage>();
const pending = new Map<string, Promise<SkImage>>();
export const preparedSurpriseBitmap = (uri: string) => ready.get(normalizeMetroAssetUri(uri)) ?? null;

export function prepareSurpriseBitmap(uri: string): Promise<SkImage> {
  const key = normalizeMetroAssetUri(uri), cached = ready.get(key);
  if (cached) { ready.delete(key); ready.set(key, cached); return Promise.resolve(cached); }
  const active = pending.get(key); if (active) return active;
  const epoch = sessionEpoch();
  const task = (async () => {
    const prefix='data:image/webp;base64,';
    const bytes = key.startsWith(prefix) ? Skia.Data.fromBase64(key.slice(prefix.length)) : await Skia.Data.fromURI(key);
    let image: SkImage | null;
    try { image = Skia.Image.MakeImageFromEncoded(bytes); } finally { bytes.dispose(); }
    if (!image) throw Error('surprise_bitmap_unavailable');
    if (epoch !== sessionEpoch()) { image.dispose(); throw Error('session_changed'); }
    ready.set(key, image);
    // Remove our reference only: an already mounted player may still use it.
    while (ready.size > 4) ready.delete(ready.keys().next().value!);
    return image;
  })().finally(() => { if (pending.get(key) === task) pending.delete(key); });
  pending.set(key, task);
  return task;
}

export function usePreparedSurpriseBitmap(uri: string) {
  const [result, setResult] = useState<{uri: string; image: SkImage} | null>(null);
  const cached = preparedSurpriseBitmap(uri);
  useEffect(() => {
    if (cached) return;
    let current = true;
    // A real playback request must never wait for the speculative idle queue.
    void prepareSurpriseBitmap(uri).then(image => { if (current) setResult({uri, image}); }).catch(() => {});
    return () => { current = false; };
  }, [uri, cached]);
  return cached ?? (result?.uri === uri ? result.image : null);
}

subscribeSessionIdentity(() => { ready.clear(); pending.clear(); });
