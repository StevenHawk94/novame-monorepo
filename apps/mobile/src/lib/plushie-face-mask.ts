import masks from './generated/plushie-face-masks.json';
import type {BurrowArtAsset} from './burrow-art-assets';

/** Tint-free interior edge falloff in source pixels, shared by both surfaces. */
export const PLUSHIE_FACE_FEATHER = [
 {width:3.2,opacity:.07},
 {width:1.4,opacity:.08},
] as const;
export const PLUSHIE_FACE_EDGE_COLOR = '#38241d';

/** Precomputed once from each costume's enclosed face opening. No per-frame
 * image inspection and no colour-based deletion of white clothes/highlights. */
export function plushieFaceMask(asset:BurrowArtAsset){
 if(asset.faceMask)return asset.faceMask;
 const mask=masks[asset.name as keyof typeof masks];
 if(!mask||asset.width!==mask.canvas[0]||asset.height!==mask.canvas[1]
  ||!asset.photoBounds?.every((value,index)=>value===mask.bounds[index]))return null;
 return mask;
}
