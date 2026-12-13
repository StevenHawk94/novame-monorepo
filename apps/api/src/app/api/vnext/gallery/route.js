import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { authenticatedUserId, appMajorUpdateServiceClient, majorUpdateEnabled } from '@/lib/app-major-update'
import { readPhotoRequest } from '@/lib/burrow-photo.mjs'
import { validGalleryInput } from '@/lib/gallery-input.mjs'
export const runtime = 'nodejs'
const reply = (value, status = 200) => NextResponse.json(value, {status,headers:{'Cache-Control':'private, no-store'}})
export async function POST(request) {
  try {
    const actor = await authenticatedUserId(request)
    if (!actor) return reply({error:'unauthorized'},401)
    const input = await readPhotoRequest(request)
    if (!validGalleryInput(input) || input.owner !== actor) return reply({error:'invalid_request'},400)
    const db = appMajorUpdateServiceClient()
    if (!await majorUpdateEnabled(db)) return reply({error:'feature_disabled'},403)
    const run = async action => {
      const response = await db.rpc('gallery_action',{actor,input:{...input,action}})
      if (response.error) throw response.error
      return response.data
    }
    const bucket = db.storage.from('burrow-gallery')
    if (input.action === 'commit') {
      const item = await run('inspect')
      if (!item.path) return reply(item)
      const file = await bucket.download(item.path)
      if (file.error) throw file.error
      const bytes = Buffer.from(await file.data.arrayBuffer())
      if (bytes.length > 524288 || createHash('sha256').update(bytes.toString('base64')).digest('hex') !== item.fingerprint)
        return reply({error:'invalid_photo'})
      const img = sharp(bytes,{limitInputPixels:1600*1600})
      const info = await img.metadata()
      if (info.format !== 'jpeg' || info.width !== item.width || info.height !== item.height) return reply({error:'invalid_photo'})
      await img.stats() // Decode before publishing even if the JPEG header is valid.
    }
    const result = await run(input.action)
    if ((input.action === 'reserve' || input.action === 'handoff') && result.path) {
      const signed = await bucket.createSignedUploadUrl(result.path,{upsert:false})
      if (signed.error) throw signed.error
      return reply({...result,token:signed.data.token})
    }
    if (input.action === 'read' && result.path) {
      const signed = await db.storage.from(result.bucket).createSignedUrl(result.path,120)
      if (signed.error) throw signed.error
      return reply({url:signed.data.signedUrl})
    }
    return reply(result)
  } catch { return reply({error:'gallery_unavailable'},503) }
}
