import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { authenticatedUserId, appMajorUpdateServiceClient, majorUpdateEnabled } from '@/lib/app-major-update'
import { photoUUID } from '@/lib/burrow-photo.mjs'
import { cleanJournalPhotos, journalBucket } from '@/lib/journal-photo-storage.mjs'

export const runtime = 'nodejs'
const reply = (value,status=200) => NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}})

export async function POST(request) {
  try {
    const user = await authenticatedUserId(request)
    if (!user) return reply({error:'unauthorized'},401)
    const db = appMajorUpdateServiceClient()
    if (!await majorUpdateEnabled(db)) return reply({error:'feature_disabled'},403)
    const body = await request.json()
    if (body.owner !== user) return reply({error:'account_changed'},403)
    if (body.action==='sync') {
      const {data,error}=await db.rpc('journal_photo_work',{p_user:user})
      if(error) throw error
      return reply(data)
    }
    if (!photoUUID(body.id)) return reply({error:'invalid_request'},400)
    if(['ack','read'].includes(body.action)&&!photoUUID(body.device))return reply({error:'invalid_device'},400)
    const run = async (action,digest=null) => {
      const {data,error}=await db.rpc('adventure_photo_action',{p_user:user,p_photo:body.id,p_action:action,p_digest:digest,p_device:body.device??null,p_archived:body.received===true})
      if(error) throw error
      return data
    }
    const bucket=db.storage.from(journalBucket)
    if(body.action==='upload'){
      if(typeof body.photo!=='string'||body.photo.length>350000||!/^[a-z0-9+/]+=*$/i.test(body.photo))return reply({error:'invalid_photo'},400)
      const raw=Buffer.from(body.photo,'base64')
      const input=sharp(raw,{limitInputPixels:1_100_000})
      if((await input.metadata()).format!=='jpeg')return reply({error:'invalid_photo'},400)
      const bytes=body.received===true ? raw : await input.rotate().resize({width:960,height:960,fit:'inside',withoutEnlargement:true}).jpeg({quality:68}).toBuffer()
      const digest=createHash('sha256').update(bytes.toString('base64')).digest('hex')
      const stage=await run('stage',digest)
      if(!stage.path)return reply(stage,stage.error?409:200)
      const result=await bucket.upload(stage.path,bytes,{upsert:false,contentType:'image/jpeg',cacheControl:'0'})
      if(result.error&&Number(result.error.statusCode??result.error.status)!==409)throw result.error
      const committed=await run('commit',digest)
      return reply(committed,committed.error?409:200)
    }
    if(body.action==='read'){
      const item=await run('read')
      if(!item.path)return reply({available:false})
      const file=await bucket.download(item.path)
      if(file.error)throw file.error
      return reply({available:true,photo:Buffer.from(await file.data.arrayBuffer()).toString('base64'),digest:item.digest})
    }
    if(body.action==='ack'){
      const receipt=await run('ack')
      if(receipt.done)await cleanJournalPhotos(db,body.id)
      return reply(receipt,receipt.error?404:200)
    }
    return reply({error:'invalid_request'},400)
  } catch {return reply({error:'journal_photo_unavailable'},503)}
}
