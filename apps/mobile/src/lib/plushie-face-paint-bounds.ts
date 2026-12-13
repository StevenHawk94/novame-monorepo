import type { BurrowArtAsset } from './burrow-art-assets';
import masks from './generated/plushie-face-masks.json';

/** Source-bound, offline geometry; never changes artwork/crop identity. */
export function plushieFacePaintBounds(asset: Pick<BurrowArtAsset, 'name' | 'width' | 'height' | 'photoBounds' | 'faceMask'>) {
  if(asset.faceMask)return asset.faceMask.paintBounds;
  const mask=masks[asset.name as keyof typeof masks];
  if(mask&&asset.width===mask.canvas[0]&&asset.height===mask.canvas[1]
    &&asset.photoBounds?.every((value,index)=>value===mask.bounds[index]))
    return ('paintBounds' in mask?mask.paintBounds:asset.photoBounds) as readonly [number,number,number,number];
  return asset.photoBounds;
}
