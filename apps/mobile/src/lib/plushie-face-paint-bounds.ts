import type { BurrowArtAsset } from './burrow-art-assets';

/** Rendering-only bleed beneath Love Bunny's semi-transparent inner outline.
 * Keep the catalog's product/crop identity and the original artwork unchanged. */
export function plushieFacePaintBounds(asset: Pick<BurrowArtAsset, 'name' | 'width' | 'height' | 'photoBounds'>) {
  const bounds = asset.photoBounds;
  if (asset.name === 'Love Bunny' && asset.width === 512 && asset.height === 512
    && bounds?.every((v, i) => v === [155, 136, 357, 319][i])) {
    return [153, 134, 359, 321] as const;
  }
  return bounds;
}
