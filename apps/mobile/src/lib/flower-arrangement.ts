import type { MajorUpdateCatalogItem } from './app-major-update-api';
import { burrowArtFor, burrowArtForItem } from './burrow-art-assets';

const FLOWER_VASE_CATEGORY = 'flower_vases';
const FLOWER_VASE_SLOT = 'flower_vase';

/** Both layers were drawn on the same 500 × 500 canvas. Retain its padding
 * when compositing so the opening stays aligned with the stems. */
export function flowerArrangementFor(slots: Record<string, MajorUpdateCatalogItem>) {
  return {
    flower: burrowArtForItem(slots.vase, 'vases') ?? burrowArtFor('vases')!,
    vase: burrowArtForItem(slots[FLOWER_VASE_SLOT], FLOWER_VASE_CATEGORY) ?? burrowArtFor(FLOWER_VASE_CATEGORY)!,
  };
}

export type FlowerArrangement = ReturnType<typeof flowerArrangementFor>;
