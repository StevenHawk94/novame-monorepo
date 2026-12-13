import type { MajorUpdateCatalogItem } from './app-major-update-api';
import { burrowArtForItem } from './burrow-art-assets';
import { prepareBurrowImage, preparedBurrowImage } from './prepared-burrow-images';
import { PixelRatio, Platform } from 'react-native';
import { FRAME_ART_REFERENCE_BOUNDS } from './room-photo-crop';
import { afterUiSettles } from './ui-idle';

type Owner = { cancelled: boolean };
export type ArtWarmup = {source: Parameters<typeof prepareBurrowImage>[0];size:number;thumbnail?:boolean};
type Job = ArtWarmup & { owner: Owner };
let queue: Job[] = [], active = 0;
function drain() {
  while (active < 2 && queue.length) {
    const job = queue.shift()!;
    if (job.owner.cancelled || preparedBurrowImage(job.source,job.thumbnail?job.size:undefined)) continue;
    active++;
    void prepareBurrowImage(job.source, job.size,job.thumbnail).catch(() => {
      // A failed speculative decode must never block scrolling or selection.
    }).finally(() => {
      active--;
      if(Platform.OS==='android'&&queue.length)afterUiSettles(drain);else drain();
    });
  }
}

/** Warm only the current viewport and its neighbours, at original resolution.
 * Shares the bounded image cache with Home; never substitutes a low-res image
 * for the same source later used by the room preview. New flings replace the
 * waiting queue rather than decoding a backlog of categories. */
export function createShopArtWarmer() {
  const owner: Owner = { cancelled: false };
  let cancelIdle:(()=>void)|undefined;
  return {
    warm(images:readonly ArtWarmup[]) {
      owner.cancelled = false;
      queue = [...images.map(image=>({...image,owner})), ...queue.filter(job => job.owner !== owner)];
      cancelIdle?.();
      if(Platform.OS==='android')cancelIdle=afterUiSettles(drain);else drain();
    },
    cancel() { owner.cancelled = true;cancelIdle?.(); queue = queue.filter(job => job.owner !== owner); },
  };
}
/** Same canvas crop as Artwork; bound decoded pixels, never displayed geometry.
 * Thumbnail refs have their own size class inside the SAME shared cache. */
export function shopThumbnailSize(item:MajorUpdateCatalogItem,displaySize:number){
 const art=burrowArtForItem(item);if(!art)return 128;
 const whole=['dresser_plants','couple_dolls','wallpapers'].includes(item.category)||item.tags.includes('adventure_v2_gift');
 const bounds=item.category==='frames'?FRAME_ART_REFERENCE_BOUNDS:art.bounds;
 const span=whole?Math.max(art.width,art.height):Math.min(displaySize/(bounds[2]-bounds[0]),displaySize/(bounds[3]-bounds[1]))*Math.max(art.width,art.height);
 return Math.max(128,Math.min(Math.max(art.width,art.height),Math.ceil((whole?displaySize:span)*PixelRatio.get())));
}
export function createShopThumbnailWarmer(thumbnail=Platform.OS==='android') {
  const worker=createShopArtWarmer();
  return {
    warm(items:readonly MajorUpdateCatalogItem[],displaySize:number | ((item:MajorUpdateCatalogItem)=>number)=74) {
      worker.warm(items.flatMap(item => {
        const art = burrowArtForItem(item);
        return art ? [{ source: item.category === 'wallpapers' ? art.thumbnail ?? art.source : art.source,
          size: thumbnail?shopThumbnailSize(item,typeof displaySize==='function'?displaySize(item):displaySize):Math.max(art.width,art.height),thumbnail }] : [];
      }));
    },
    cancel:worker.cancel,
  };
}
