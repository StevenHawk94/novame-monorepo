import {adventureFriendName} from './adventure-friend-identity';
import type { MajorUpdateBootstrap, MajorUpdateCatalogItem } from './app-major-update-api';
// These retired 600px canvases predate catalog bounds. Match only the original R2 revisions.
const legacyBounds=new Map<string,readonly [number,number,number,number]>([
  ['237-d7f8bc2713d63bcf.webp',[29,58,571,598]],
  ['239-8bcbdd95984b8944.webp',[30,58,570,598]],
  ['240-96b9e742dee41066.webp',[28,58,572,598]],
]);

/** Shelf artwork sits on a baseline. Center its visible pixels in collection tiles instead. */
export function giftTileArtStyle(
  asset: {width:number; height:number; bounds:readonly [number,number,number,number]},
  width:number, height:number, url?:unknown,
) {
  const legacy=typeof url==='string' && asset.width===600 && asset.height===600
    ? legacyBounds.get(url.slice(url.lastIndexOf('/')+1)) : undefined;
  const [left,top,right,bottom]=legacy??asset.bounds;
  const scale=0.68*Math.min(width/(right-left),height/(bottom-top));
  return {
    width:asset.width*scale,
    height:asset.height*scale,
    flexShrink:0,
    transform:[
      {translateX:(asset.width-left-right)*scale/2},
      {translateY:(asset.height-top-bottom)*scale/2},
    ],
  };
}

/** Display-only grouping; UUIDs/catalogue order are never acquisition dates.
 * Older caches without timestamps keep their stable order until silent sync. */
export function giftCollectionModel(data:MajorUpdateBootstrap,ownerId:string){
 const inventory=data.inventory.filter(row=>row.owner_id===ownerId).slice().sort((a,b)=>{
  const first=Date.parse(a.acquired_at??''),second=Date.parse(b.acquired_at??'');
  if(Number.isFinite(first)&&Number.isFinite(second)&&first!==second)return first-second;
  if(/^\d+$/.test(a.id)&&/^\d+$/.test(b.id))return BigInt(a.id)<BigInt(b.id)?-1:BigInt(a.id)>BigInt(b.id)?1:0;
  return 0;
 });
 const owned=new Set(inventory.map(row=>row.item_id));
 const acquired=new Map<string,number>();inventory.forEach((row,i)=>{if(!acquired.has(row.item_id))acquired.set(row.item_id,i);});
 const groups=new Map<string,MajorUpdateCatalogItem[]>();
 for(const item of data.catalog){if(item.metadata.historicalGift&&!owned.has(item.stable_id))continue;
  if(!item.tags.includes('adventure_v2_gift')||!item.metadata.giftCategory)continue;
  const list=groups.get(item.metadata.giftCategory)??[];if(!list.some(row=>row.stable_id===item.stable_id))list.push(item);groups.set(item.metadata.giftCategory,list);
 }
 const categories=[...groups].map(([name,items])=>{
  items.sort((a,b)=>{
   const first=acquired.get(a.stable_id),second=acquired.get(b.stable_id);
   if(first!==undefined||second!==undefined)return (first??Infinity)-(second??Infinity);
   return a.stable_id.localeCompare(b.stable_id,undefined,{numeric:true});
  });
  const found=items.filter(item=>owned.has(item.stable_id));
  const first=found.slice().sort((a,b)=>(acquired.get(a.stable_id)??Infinity)-(acquired.get(b.stable_id)??Infinity))[0]??null;
  const friend=data.friends?.find(friend=>friend.stable_id===items[0]?.metadata.friendId);
  return {name,items,historical:!!items[0]?.metadata.historicalGift,found:first,count:found.length,total:items.length,friendName:friend?adventureFriendName(friend):'a Burrow friend',code:items[0]?.metadata.giftCategoryCode??name};
 }).sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}));
 return {categories,owned};
}
