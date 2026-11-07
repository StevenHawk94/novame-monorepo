import type {MajorUpdateCatalogItem} from './app-major-update-api';
import {burrowArtForItem} from './burrow-art-assets';
import {outfitKey} from './burrow-outfit-assets';
import {BUNNY_THUMBNAILS,type BunnyVariant} from './bunny-variant-assets';
import {createShopArtWarmer,type ArtWarmup} from './burrow-shop-thumbnails';

/** Only current, public, static slot art. Never initialize Skia, fetch private
 * photos, refresh the environment, or replace the real Home retention set.
 * Missing still-selected art stays eligible; already decoded refs are reused
 * by the shared cache. This does not gate or publish any selection state. */
export function decorationPreviewArt(slots:Record<string,MajorUpdateCatalogItem>,variant:BunnyVariant):ArtWarmup[]{
  return Object.entries(slots).flatMap(([slot,item]):ArtWarmup[]=>{
    if(slot==='outfit')return [{source:BUNNY_THUMBNAILS[outfitKey(item)][variant],size:512}];
    const art=burrowArtForItem(item);
    return art?[{source:art.source,size:Math.max(art.width,art.height)}]:[];
  });
}
/** Same two workers as the visible product rail: rapid selections replace only
 * obsolete queued work. In-flight native decodes can finish into PUBLIC cache;
 * they have no callback capable of restoring A after the user selected B. */
export function createDecorationPreviewWarmer(){return createShopArtWarmer();}

/** Current choice plus at most two neighbours on either side. Prepare original
 * scene refs, not just the Android rail's separate thumbnail cache. */
export function decorationPreviewNeighbours(items:readonly MajorUpdateCatalogItem[],selected:string|undefined,variant:BunnyVariant):ArtWarmup[]{
 const index=Math.max(0,items.findIndex(item=>item.stable_id===selected));
 const indices=[index,index+1,index-1,index+2,index-2];
 return indices.flatMap(i=>{const item=items[i],slot=item?.metadata.slot;
   return item&&slot?decorationPreviewArt({[slot]:item},variant):[];});
}
