import { NextResponse } from 'next/server'
import { authenticatedUserId, appMajorUpdateServiceClient, majorUpdateEnabled } from '@/lib/app-major-update'
import { withRewardWallet } from '@/lib/burrow-reward-wallet.mjs'
import { photoUUID } from '@/lib/burrow-photo.mjs'

export const runtime = 'edge'
const reply = (body, status = 200) => NextResponse.json(body, {status, headers: {'Cache-Control':'private, no-store'}})

async function moods(request, write) {
  try {
    const user = await authenticatedUserId(request)
    if (!user) return reply({error:'unauthorized'},401)
    const db = appMajorUpdateServiceClient()
    if (!await majorUpdateEnabled(db)) return reply({error:'feature_disabled'},403)
    let rpc = 'read_burrow_moods_v1', args = {p_user:user}
    if (write) {
      const body = await request.json().catch(()=>null)
      if (body?.owner !== user || !photoUUID(body.id)) return reply({error:'invalid_selection'},400)
      if (body.action === 'equip_jar') {
        if (![1,3,7,10].includes(body.shape) || !Number.isInteger(body.lid) || body.lid < 0 || body.lid > 10
          || ![0,100,200].includes(body.total) || !Number.isSafeInteger(body.revision) || body.revision < 0)
          return reply({error:'invalid_selection'},400)
        rpc = 'checkout_burrow_jar_v1'
        args = {...args,p_id:body.id,p_shape:body.shape,p_lid:body.lid,p_total:body.total,p_revision:body.revision}
      } else {
        if (!Number.isSafeInteger(body.at) || typeof body.name !== 'string' || body.name.length > 20
          || !(body.pairVersion === null || /^[a-f0-9]{32}$/.test(body.pairVersion))) return reply({error:'invalid_selection'},400)
        rpc = 'set_burrow_mood_v1'
        args = {...args,p_emotion:body.name,p_ms:body.at,p_id:body.id,p_pair:body.pairVersion}
      }
    }
    const {data,error} = await db.rpc(rpc,args)
    if (error) {
      if (['23514','22023'].includes(error.code)) return reply({error:'invalid_selection'},400)
      throw error
    }
    if (data?.error) return reply({error:data.error},409)
    return reply(rpc === 'checkout_burrow_jar_v1' ? await withRewardWallet(db,user,data) : data)
  } catch { return reply({error:'moods_unavailable'},503) }
}

export const GET = request => moods(request,false)
export const POST = request => moods(request,true)
