import {useEffect,useState} from 'react';
import {Image} from 'react-native';
import {Skia,type SkImage} from '@shopify/react-native-skia';
import {normalizeMetroAssetUri} from './metro-asset-uri';

// Only the selected scene is decoded; all sources are bundled.
export const seasonalSources = [
  [],
  [require('../../assets/burrow-webp/surprise-room/seasonal-scenes/merry-christmas.webp') as number],
  [require('../../assets/burrow-webp/surprise-room/seasonal-scenes/under-the-tree.webp') as number],
  [require('../../assets/burrow-webp/surprise-room/seasonal-scenes/all-i-want-for-christmas.webp') as number],
  [require('../../assets/burrow-webp/surprise-room/seasonal-scenes/most-thankful-for-you.webp') as number],
  [require('../../assets/burrow-webp/surprise-room/seasonal-scenes/all-the-thanks.webp') as number],
  [],
  [require('../../assets/burrow-webp/surprise-room/seasonal-scenes/love-box-closed.webp') as number, require('../../assets/burrow-webp/surprise-room/seasonal-scenes/love-box-open.webp') as number, require('../../assets/burrow-webp/surprise-room/seasonal-scenes/love-box-lid.webp') as number],
  [],
  [],
] as const;

const empty:readonly SkImage[]=[];
const prepared=new Map<number,readonly SkImage[]>();
const pending=new Map<number,Promise<readonly SkImage[]>>();

export function prepareSurpriseSeasonalArt(scene:number):Promise<readonly SkImage[]> {
 const sources=seasonalSources[scene];
 if(!sources?.length)return Promise.resolve(empty);
 const cached=prepared.get(scene);
 if(cached){prepared.delete(scene);prepared.set(scene,cached);return Promise.resolve(cached);}
 const existing=pending.get(scene);
 if(existing)return existing;
 const task=Promise.all(sources.map(async source=>{
  const {uri}=Image.resolveAssetSource(source);
  const bytes=await Skia.Data.fromURI(normalizeMetroAssetUri(uri));
  try {
   const image=Skia.Image.MakeImageFromEncoded(bytes);
   if(!image)throw Error('surprise_scene_unavailable');
   return image;
  } finally {bytes.dispose();}
 })).then(images=>{
  prepared.set(scene,images);
  while(prepared.size>2)prepared.delete(prepared.keys().next().value!);
  return images;
 }).finally(()=>pending.delete(scene));
 pending.set(scene,task);
 return task;
}

export function useSurpriseSeasonalArt(scene:number){
 const [result,setResult]=useState<{scene:number;images:readonly SkImage[]}>();
 const cached=seasonalSources[scene]?.length?prepared.get(scene):empty;
 useEffect(()=>{
  if(cached)return;
  let live=true;
  void prepareSurpriseSeasonalArt(scene).then(images=>{if(live)setResult({scene,images});}).catch(()=>{});
  return()=>{live=false;};
 },[scene,cached]);
 return cached??(result?.scene===scene?result.images:null);
}
