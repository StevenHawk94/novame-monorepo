import {decodeSurpriseHead} from './burrow-surprise.mjs'
import {photoUUID} from './burrow-photo.mjs'
import catalog from './surprise-studio-ids.json' with {type:'json'}

import templates from '@novame/domain/src/studio-templates.json' with {type:'json'}

export function studioPayload(body){
  const {frame,background,motion,caption,photo}=body
  const template=templates.some(row=>row.id===background)
  if(template&&(motion!=='default'||caption!==''))throw Error('invalid_request')
  if(!catalog.frames.includes(frame)||(!template&&!catalog.backgrounds.includes(background))||!catalog.motions.includes(motion)
    ||typeof caption!=='string'||Array.from(caption).length>120||body.audio!=null||body.version!==1)throw Error('invalid_request')
  if(body.starter&&(!['F-08','F-15','F-26'].includes(frame)||background!=='BG-002'||motion!=='default'))throw Error('invalid_request')
  decodeSurpriseHead(photo)
  return JSON.stringify({version:1,frame,background,motion,caption,photo})
}
export async function studioCleanup(db,id=null){
  const {data,error}=await db.rpc('studio_collect_gifts',{p_only:id})
  if(error||!Array.isArray(data)||data.length>200)throw Error('cleanup_unavailable')
  for(const path of data){
    const parts=String(path).split('/')
    if(parts.length!==2||!photoUUID(parts[0])||!parts[1].endsWith('.json')||!photoUUID(parts[1].slice(0,-5)))throw Error('invalid_cleanup')
  }
  if(data.length){
    const removed=await db.storage.from('surprise-studio').remove(data)
    if(removed.error)throw removed.error
    const finished=await db.rpc('studio_finish_cleanup',{p_paths:data})
    if(finished.error)throw finished.error
  }
}
