type Photo={id:string;ownerId:string;kind:'frame'|'doll';toyId?:string;updatedAt:string};
/** Server filters authorization first. Stable ordering also protects clients
 * reading an older DTO with both a Solo and a current-pair frame. */
export function currentFramePhotoFor<T extends Photo>(photos:readonly T[],ownerId:string):T|undefined{
 return photos.filter(p=>p.ownerId===ownerId&&p.kind==='frame').reduce<T|undefined>((latest,p)=>{
  if(!latest)return p;
  if(p.id.startsWith('local-frame-')!==latest.id.startsWith('local-frame-'))return p.id.startsWith('local-frame-')?p:latest;
  const delta=Date.parse(p.updatedAt)-Date.parse(latest.updatedAt);
  return delta>0||delta===0&&p.id>latest.id?p:latest;
 },undefined);
}
