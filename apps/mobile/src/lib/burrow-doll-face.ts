import { BURROW_ART, type BurrowArtAsset } from './burrow-art-assets';
import { FRAME_PHOTO_BOUNDS } from './room-photo-crop';
import { plushieFacePaintBounds } from './plushie-face-paint-bounds';

// These per-costume boxes position/crop the photo, not its visible silhouette.
// Some boxes also overlap exterior gaps beside the hair/neck. Every photo or
// placeholder underlay must use plushie-face-mask as well as the costume alpha.
const windows = [
  [208, 141, 405, 347],
  [205, 135, 402, 350],
  [210, 166, 405, 344],
  [195, 165, 403, 350],
  [202, 134, 407, 345],
  [204, 141, 405, 349],
] as const;

export function dollFaceRect(asset: BurrowArtAsset) {
  const [left, top, right, bottom] = dollFaceBounds(asset);
  return { left: `${left / asset.width * 100}%`, top: `${top / asset.height * 100}%`,
    width: `${(right-left) / asset.width * 100}%`, height: `${(bottom-top) / asset.height * 100}%` } as const;
}

export function dollFaceBounds(asset: BurrowArtAsset): readonly [number,number,number,number] {
  const paintBounds = plushieFacePaintBounds(asset);
  if (paintBounds) return paintBounds;
  const index = BURROW_ART.couple_dolls.indexOf(asset);
  return windows[Math.max(0,index)] ?? windows[0];
}

/** Regular frames share a 201×290 opening. Limited art can supply its inset. */
export function framePhotoRect(asset: BurrowArtAsset, horizontalBleed = 0) {
  const bounds=asset.photoBounds??FRAME_PHOTO_BOUNDS;
  const bleed=bounds.every((value,index)=>value===FRAME_PHOTO_BOUNDS[index])?horizontalBleed:0;
  const [left, top, right, bottom] = bounds;
  return { left: `${(left - bleed) / asset.width * 100}%`, top: `${top / asset.height * 100}%`,
    width: `${(right - left + 2 * bleed) / asset.width * 100}%`, height: `${(bottom - top) / asset.height * 100}%` } as const;
}
