import type { BurrowArtAsset } from '../burrow-art-assets';
import details from './holiday-2026-plushies.json';
import { limitedShopBundle } from './holiday-2026';

type HolidayGeometry = Pick<BurrowArtAsset, 'photoBounds' | 'surfaceAnchor' | 'faceMask'>;
const byId = details as Record<string, {
  sha256: string; photoBounds: number[]; surfaceAnchor: number[];
  faceMask: NonNullable<BurrowArtAsset['faceMask']> | typeof details[keyof typeof details]['faceMask'];
  mask: { sha256: string; origin: number[] };
} | undefined>;

export function holidayPlushieGeometry(id: string, hash: string): HolidayGeometry | undefined {
  const art = byId[id];
  if (!art || art.sha256 !== hash) return undefined;
  return {
    photoBounds: art.photoBounds as [number, number, number, number],
    surfaceAnchor: art.surfaceAnchor as [number, number],
    faceMask: art.faceMask as HolidayGeometry['faceMask'],
  };
}

export function holidayPlushieMask(id: string) {
  const art = byId[id];
  if (!art) return undefined;
  const { sha256, origin } = art.mask;
  const bundled = limitedShopBundle[sha256];
  return {
    source: typeof bundled === 'number' ? bundled : 'https://media.novameapp.com/burrow/limited-shop/' + sha256 + '.webp',
    origin: origin as [number, number],
    revision: art.sha256.slice(0, 14) + '-' + sha256.slice(0, 14),
    exposed: true,
  };
}
