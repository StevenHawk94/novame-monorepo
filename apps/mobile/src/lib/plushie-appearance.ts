import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Platform, TurboModuleRegistry } from 'react-native';
import type { BurrowArtAsset } from './burrow-art-assets';
import skinTones from './plushie-skin-tones.json';
import {PLUSHIE_SKIN_MASKS} from './generated/plushie-skin-masks';
import { storage } from './storage';
import { sessionUserId } from './session-lifecycle';
import { kPlushieOwnerSkinTone, kGymBroSkinTone, kPlushieSkinTone, kPlushieSkinTones } from '@/shared/storage/keys';

export const PLUSHIE_SKIN_TONES: readonly string[] = skinTones;
const paletteVersion = 2;
// Closest of the seven reference swatches for each saved Monk shade.
const migratedTones = [0, 0, 0, 0, 1, 4, 5, 6, 6, 6];

function skinMask(id: string | undefined) {
  if (!id) return undefined;
  if (!id.startsWith('limited:')) return PLUSHIE_SKIN_MASKS[id];
  const { holidayPlushieMask } = require('./limited-shop-bundles/holiday-plushie-art') as typeof import('./limited-shop-bundles/holiday-plushie-art');
  return holidayPlushieMask(id);
}

export function plushieSkinEnabled(ownerId: string | undefined, stableId: string | undefined) {
  return !!ownerId && !!skinMask(stableId) && Platform.OS !== 'web'
    && !!((globalThis as {SkiaApi?:unknown}).SkiaApi || TurboModuleRegistry.get('RNSkiaModule'));
}

export function plushieHasExposedSkin(stableId: string | undefined) {
  return skinMask(stableId)?.exposed === true;
}

function validTone(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < PLUSHIE_SKIN_TONES.length;
}

// Mounted list cards share one background runner. A hidden/unmounted card can
// drop queued work, and interactive previews never wait behind that list.
let previewQueue: Promise<unknown> = Promise.resolve();
export function usePlushieAppearance<T extends BurrowArtAsset | null | undefined>(asset: T, ownerId: string | undefined, toyId: string | undefined, tone: number | null, preview = false, active = true): T {
  const mask = useMemo(() => skinMask(toyId), [toyId]);
  const scope = ownerId && mask ? `${ownerId}:${toyId}` : undefined;
  const [prepared, setPrepared] = useState<{ scope: string; uri: string; revision: string }>();
  const cached = useMemo(() => {
    if ((active || preview) && scope && asset && mask?.exposed && tone !== null) {
      const { cachedPlushieCostume } = require('./plushie-costume') as typeof import('./plushie-costume');
      return cachedPlushieCostume(mask, tone);
    }
  }, [active, asset, mask, preview, scope, tone]);
  useEffect(() => {
    if (!scope || !asset || !mask?.exposed || tone === null) { setPrepared(undefined); return; }
    const revision = mask.revision + ':' + tone;
    if (cached) {
      setPrepared(previous => previous?.scope === scope && previous.uri === cached ? previous : { scope, uri: cached, revision });
      return;
    }
    let current = true;
    if (!active) return;
    const prepare = async () => {
      if (!current) return;
      const { preparePlushieCostume } = await import('./plushie-costume');
      if (!current) return;
      const uri = await preparePlushieCostume(asset, mask, tone);
      if (current) setPrepared(previous => previous?.scope === scope && previous.uri === uri ? previous : { scope, uri, revision });
    };
    const work = (preview ? previewQueue.then(prepare) : prepare()).catch(() => {
      // Keep the previously drawn costume and the saved intent. A later
      // entry can retry a temporary storage or renderer failure.
    });
    if (preview) previewQueue = work;
    return () => { current = false; };
  }, [active, asset, cached, mask, preview, scope, tone]);
  const uri = tone === null || !mask?.exposed ? undefined :
    cached ?? (scope && prepared?.scope === scope ? prepared.uri : undefined);
  // Home already prepares the base artwork. Warm the selected shade in the
  // same native cache for the next page, never the full collection or a face.
  useEffect(() => {
    if (!active || preview || !uri) return;
    const {prepareBurrowImage} = require('./prepared-burrow-images') as typeof import('./prepared-burrow-images');
    void prepareBurrowImage({uri}, 1024).catch(() => {});
  }, [active, preview, uri]);
  // Identify the pixels actually resolved, including the previous shade while
  // a new one is pending. The live editor and its saved PNG share a revision.
  const costumeRevision = uri ? (cached ? mask!.revision + ':' + tone : prepared?.revision) : undefined;
  return useMemo(() => asset && scope ? { ...asset, source: uri ? { uri } : asset.source, softFaceEdge: true, costumeRevision } : asset, [asset, uri, scope, costumeRevision]);
}

/** An open editor can hand Skia its image directly. Other surfaces retain the
 * file-backed resolver for native image views and future app launches. */
export function useLivePlushieCostume(asset: BurrowArtAsset, toyId: string | undefined, tone: number | null, enabled: boolean, editing = true) {
  type Renderer = Awaited<ReturnType<typeof import('./plushie-costume').plushieCostumeRenderer>>;
  const mask = useMemo(() => skinMask(toyId), [toyId]);
  const [ready, setReady] = useState<{revision:string; render:Renderer}>();
  useEffect(() => {
    // Normal play uses the same predecoded outfit as Home. Only start a
    // renderer for editing, then keep it through the asynchronous file save.
    // Limited outfits can resolve to a new asset object on every render.
    // Their revision identifies the actual body and mask bytes.
    if (!enabled || !editing || !mask?.exposed || ready?.revision === mask.revision) return;
    let current = true;
    void import('./plushie-costume').then(module => module.plushieCostumeRenderer(asset, mask))
      .then(render => { if (current) setReady({ revision:mask.revision, render }); }).catch(() => {});
    return () => { current = false; };
  }, [asset, enabled, editing, mask, ready]);
  return useMemo(() => {
    if (!enabled || tone === null || !mask || !ready || ready.revision !== mask.revision) return;
    try { return { revision:mask.revision + ':' + tone, image:ready.render(PLUSHIE_SKIN_TONES[tone]) }; }
    catch { return undefined; }
  }, [enabled, mask, ready, tone]);
}
export type LivePlushieCostume = NonNullable<ReturnType<typeof useLivePlushieCostume>>;

function readTone(ownerId?: string): number | null {
  if (!ownerId) return null;
  try {
    const stored = storage.getString(kPlushieOwnerSkinTone.keyFor(ownerId));
    if (stored !== undefined) {
      const value = JSON.parse(stored);
      return validTone(value) ? value : null;
    }
    const preference = JSON.parse(storage.getString(kPlushieSkinTone.name) ?? 'null');
    if (preference?.ownerId === ownerId && (preference.tone === null || validTone(preference.tone))) return preference.tone;
    const costumes = JSON.parse(storage.getString(kPlushieSkinTones.name) ?? 'null');
    if (costumes?.ownerId === ownerId && costumes.tones && typeof costumes.tones === 'object') {
      // The old record has no timestamps. Prefer the most recently added
      // costume entry and respect an explicit Reset there.
      const previous = Object.values(costumes.tones).filter((tone): tone is number | null => tone === null || validTone(tone)).at(-1);
      if (previous !== undefined) return previous;
    }
    const saved = JSON.parse(storage.getString(kGymBroSkinTone.name) ?? 'null');
    if (saved?.ownerId !== ownerId) return null;
    if (saved.palette === undefined) return Number.isInteger(saved.tone) ? migratedTones[saved.tone] ?? null : null;
    return saved.palette === paletteVersion && validTone(saved.tone) ? saved.tone : null;
  } catch {
    return null;
  }
}

export function setPlushieSkinTone(ownerId: string, tone: number | null) {
  if (!ownerId || sessionUserId() !== ownerId || (tone !== null && !validTone(tone))) return;
  storage.set(kPlushieOwnerSkinTone.keyFor(ownerId), JSON.stringify(tone));
}

export function usePlushieSkinTone(ownerId?: string) {
  const subscribe = useCallback((notify: () => void) => {
    if (!ownerId) return () => {};
    const listener = storage.addOnValueChangedListener(key => {
      if (key === kPlushieOwnerSkinTone.keyFor(ownerId) || key === kPlushieSkinTone.name || key === kPlushieSkinTones.name || key === kGymBroSkinTone.name) notify();
    });
    return () => listener.remove();
  }, [ownerId]);
  const snapshot = useCallback(() => readTone(ownerId), [ownerId]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function useOwnerPlushieAppearance<T extends BurrowArtAsset | null | undefined>(asset: T, ownerId: string | undefined, toyId?: string, preview = false, active = true): T {
  const owner = plushieSkinEnabled(ownerId, toyId) ? ownerId : undefined;
  const tone = usePlushieSkinTone(owner);
  return usePlushieAppearance(asset, owner, toyId, tone, preview, active);
}
