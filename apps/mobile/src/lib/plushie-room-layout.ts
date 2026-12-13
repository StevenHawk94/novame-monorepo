import type { BurrowArtAsset } from './burrow-art-assets';

/** Extra portrait canvas is headroom, not a reason to shrink the costume.
 * Frame the original square around its centre seat; include enlarged headwear
 * above that frame when needed. Retired/legacy artwork keeps its old fit. */
export function plushieArtStyle(asset:Pick<BurrowArtAsset,'width'|'height'|'bounds'|'surfaceAnchor'>,width:number,height=width,bottomAligned=false){
  const frameTop=plushieDisplayBounds(asset)[1];
  const frameBottom=asset.height,frameHeight=frameBottom-frameTop;
  const scale=Math.min(width/asset.width,height/frameHeight);
  return {position:'absolute' as const,left:(width-asset.width*scale)/2,
    top:(bottomAligned?height-frameHeight*scale:(height-frameHeight*scale)/2)-frameTop*scale,
    width:asset.width*scale,height:asset.height*scale};
}

/** Opt-in source window for photo editing; other photo decorations keep their full canvas. */
export function plushieDisplayBounds(asset:Pick<BurrowArtAsset,'width'|'height'|'bounds'|'surfaceAnchor'>):readonly [number,number,number,number]{
 const portrait=asset.width===512&&asset.height===768&&asset.surfaceAnchor?.[1]===672;
 return [0,portrait?Math.min(256,asset.bounds[1]):0,asset.width,asset.height];
}
