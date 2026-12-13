import {prepareBurrowImage} from './prepared-burrow-images';
import {compareExhibits,occasion} from './gallery-model';
import {galleryPresentation,localPhoto,readArchive} from '@/lib/gallery';
import {back,add,title,lamp,crest,post,swag,bench} from './gallery-art';
import {sessionUserId,sessionEpoch} from '@/lib/session-lifecycle';

// Only the first two columns, never the whole album. Use thumbnail keys so an
// enlarged preview always reads the full private JPEG.
export async function warmGallery(owner:string,epoch:number){
 const active=()=>sessionUserId()===owner&&sessionEpoch()===epoch;
 if(!active())return;
 const archive=readArchive(owner);
 const first=[...Object.values(archive.items),...Object.values(archive.personalRecaps??{})]
  .filter(p=>p.local&&!p.hidden).map(p=>galleryPresentation(archive,p)).filter(p=>!p.hidden)
  .sort((a,b)=>a.taken===b.taken?
    Number(!!occasion(b.taken,archive.dates[b.generation]))-Number(!!occasion(a.taken,archive.dates[a.generation]))||compareExhibits(a,b):compareExhibits(a,b))
  .slice(0,4);
 await Promise.all([
  (async()=>{for(const p of first){
    if(!active())return;
    await prepareBurrowImage({uri:localPhoto(owner,p)},768,true).catch(()=>{});
  }})(),
  (async()=>{for(const art of [lamp,title,back,add,crest,post,swag,bench]){
    if(!active())return;
    await prepareBurrowImage(art,512).catch(()=>{});
  }})()
 ]);
}
