import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import sharp from 'sharp'
import { isDoodle, isDoodleV2, DOODLE_PAID_COINS } from '@novame/domain'
import { appMajorUpdateServiceClient, authenticatedUserId, majorUpdateEnabled } from '@/lib/app-major-update'
import { photoUUID } from '@/lib/burrow-photo.mjs'
import { readDoodleBackup, readDoodleV3, writeDoodleBackup, writeDoodleLive, writeDoodleTogether, writeDoodleV3 } from '@/lib/doodle-v3.mjs'
import { securityRateLimit, securityFailure } from '@/lib/security-boundary'

export const runtime = 'nodejs'

const maxPhoto = 400_000
const maxBody = 600_000
const validPair = (pair) => typeof pair === 'string' && /^[a-f0-9]{32}$/.test(pair)
const reply = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
const checked = ({ data, error }) => {
  if (error?.message === 'doodle_legacy_price_changed') return reply({ error: 'price_changed', price: 0 }, 409)
  if (error?.message === 'doodle_limit_reached') return reply({ error: 'doodle_limit_reached' }, 409)
  if (error?.message === 'doodle_live_reserved') return reply({ error: 'doodle_live_reserved' }, 409)
  if (data?.error === 'staging_busy') return reply(data, 503)
  if (error || !data) throw new Error('doodle_storage_failed')
  if (!data.error) return reply(data)
  const status = { invalid_request: 400, invalid_photo: 400, not_found: 404, plus_required: 403, economy_not_available: 403 }[data.error] ?? 409
  return reply(data, status)
}

async function readBody(request) {
  const reader = request.body?.getReader()
  if (!reader) throw new Error('empty_body')
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBody) {
      await reader.cancel()
      throw new Error('body_too_large')
    }
    chunks.push(value)
  }
  return JSON.parse(Buffer.concat(chunks, size).toString('utf8'))
}

function readDoodle(db, user, pair, id, open, v2) {
  const args = { p_user: user, p_pair: pair, p_id: id, p_open: open }
  return v2 ? db.rpc('read_burrow_doodle_v2', { ...args, p_v2: true }) : db.rpc('read_burrow_doodle_v1', args)
}

async function normalizedDoodlePhoto(photo) {
  if (photo === null) return null
  if (typeof photo !== 'string' || photo.length > maxPhoto || !/^[A-Za-z0-9+/]+={0,2}$/.test(photo))
    throw new Error('invalid_photo')
  const image = sharp(Buffer.from(photo, 'base64'), { limitInputPixels: 1_000_000 })
  if ((await image.metadata()).format !== 'jpeg') throw new Error('invalid_photo')
  const result = (await image.rotate().resize({ width: 720, height: 720, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 }).toBuffer()).toString('base64')
  if (result.length > maxPhoto) throw new Error('invalid_photo')
  return result
}

export async function GET(request) {
  try {
    const user = await authenticatedUserId(request)
    if (!user) return reply({ error: 'Unauthorized' }, 401)
    const query = new URL(request.url).searchParams
    const pair = query.get('pair')
    const id = query.get('id')
    const backup = query.get('backup') === '1'
    if ((!backup && !validPair(pair)) || (id !== null && !photoUUID(id))) return reply({ error: 'invalid_request' }, 400)
    const db = appMajorUpdateServiceClient()
    if (!await majorUpdateEnabled(db)) return reply({ error: 'feature_disabled' }, 403)
    if (backup || query.get('v') === '3' || query.get('cap') === '3')
      await securityRateLimit(db, request, user, 'doodle-v3-read', 100, 60)
    if (query.get('invite') === '1' && query.get('v') === '3')
      return checked(await db.rpc('doodle_invitation_v1', {p_user:user,p_pair:pair}))
    if (backup) {
      const before = query.get('before'), beforeId = query.get('beforeId')
      if ((before !== null || beforeId !== null) && (!before || !Number.isFinite(Date.parse(before)) || !photoUUID(beforeId)))
        return reply({ error: 'invalid_request' }, 400)
      return checked(await readDoodleBackup(db, user, id, before, beforeId))
    }
    if (query.get('v') === '3') {
      const before = query.get('before'), beforeId = query.get('beforeId')
      if ((before !== null || beforeId !== null) && (!before || !Number.isFinite(Date.parse(before)) || !photoUUID(beforeId)))
        return reply({ error: 'invalid_request' }, 400)
      return checked(await readDoodleV3(db, user, pair, id, before, beforeId))
    }
    if (query.get('cap') === '3' && query.get('v') === '2' && id === null) {
      const receiptId = query.get('receipt')
      if (receiptId !== null && !photoUUID(receiptId)) return reply({ error: 'invalid_request' }, 400)
      let delivery = query.get('budget') === '1'
        ? await db.rpc('burrow_doodle_sync_budget', { p_user: user, p_pair: pair })
        : await readDoodleV3(db, user, pair, null, null, null)
      if (query.get('budget') === '1' && delivery.error?.code === 'PGRST202')
        delivery = await readDoodleV3(db, user, pair, null, null, null)
      const legacy = await readDoodle(db, user, pair, null, false, true)
      if (delivery.error?.code === 'PGRST202') return checked(legacy)
      if (delivery.error || delivery.data?.error) return checked(delivery)
      if (legacy.error || legacy.data?.error) return checked(legacy)
      const receipt = receiptId ? await db.rpc('read_burrow_doodle_delivery_v3', {
        p_user: user, p_pair: pair, p_id: receiptId, p_action: 'receipt',
      }) : null
      if (receipt?.error || receipt?.data?.error) return checked(receipt)
      return reply({ quote: legacy.data.quote, v3: { ...delivery.data.quote, canDrawTogether: true, canReplayStaticPrefix: true },
        ...(receiptId ? { receipt: receipt?.data?.receipt ?? null } : {}),
        items: [...delivery.data.items.map(item => ({ ...item, protocol: 3 })), ...legacy.data.items] })
    }
    return checked(await readDoodle(db, user, pair, id, false, query.get('v') === '2'))
  } catch (error) {
    if (error?.status === 429) return securityFailure(error)
    console.warn('[doodle/read]', error?.code ?? error?.message)
    return reply({ error: 'doodle_unavailable' }, 503)
  }
}

export async function POST(request) {
  try {
    const user = await authenticatedUserId(request)
    if (!user) return reply({ error: 'Unauthorized' }, 401)
    let body
    try { body = await readBody(request) } catch { return reply({ error: 'invalid_request' }, 400) }
    const backup = body?.protocol === 3 && ['backup_write','backup_delete','backup_restored'].includes(body.action)
    if (!body || (!backup && !validPair(body.pair)) || !photoUUID(body.id)) return reply({ error: 'invalid_request' }, 400)
    const db = appMajorUpdateServiceClient()
    if (!await majorUpdateEnabled(db)) return reply({ error: 'feature_disabled' }, 403)
    if (body.protocol === 3) {
      const ping = body.action === 'live_ping' || body.action === 'together_ping'
      if (body.action === 'together_batch') await securityRateLimit(db, request, user, 'doodle-ink-batches', 90, 60)
      else await securityRateLimit(db, request, user, ping ? 'doodle-v3-ping' : 'doodle-v3-write', ping ? 65 : 60, 60)
    }
    if (backup) return checked(await writeDoodleBackup(db, user, body, normalizedDoodlePhoto))
    if (body.protocol === 3) {
      if (typeof body.action === 'string' && body.action.startsWith('together_')) {
        const result = await writeDoodleTogether(db, user, body)
        if (result.error?.code === 'PGRST202') return reply({ error: 'doodle_together_unavailable' }, 409)
        return checked(result)
      }
      if (typeof body.action === 'string' && body.action.startsWith('live_'))
        return checked(await writeDoodleLive(db, user, body, normalizedDoodlePhoto))
      if (body.action === 'send' && !photoUUID(body.partner)) return reply({ error: 'invalid_request' }, 400)
      return checked(await writeDoodleV3(db, user, body, normalizedDoodlePhoto))
    }
    const v2 = body.protocol === 2
    if (body.action === 'seen') return checked(await readDoodle(db, user, body.pair, body.id, true, v2))
    if (body.action !== 'send' || !photoUUID(body.partner) || ![0, DOODLE_PAID_COINS].includes(body.price)
      || !(v2 ? isDoodleV2(body.drawing) : isDoodle(body.drawing))) return reply({ error: 'invalid_request' }, 400)

    const strokes = body.drawing.strokes.map(({ brush, color, width, seed, points, erase, glow, motif, highlight, noEffect }) =>
      ({ brush, color, width, seed, points, ...(noEffect ? { noEffect: true } : {}), ...(motif ? { motif } : {}), ...(v2 && erase ? { erase: true } : {}), ...(v2 && glow ? { glow: true } : {}), ...(v2 && highlight ? { highlight: true } : {}) }))
    const { staticPrefix } = body.drawing
    const drawing = v2
      ? { version: 2, mode: body.drawing.mode, aspect: body.drawing.aspect, background: body.drawing.background,
          ...(staticPrefix === undefined ? {} : { staticPrefix }), strokes }
      : { version: 1, strokes }
    let photo
    try { photo = await normalizedDoodlePhoto(body.photo) } catch { return reply({ error: 'invalid_photo' }, 400) }
    const digest = createHash('sha256').update(JSON.stringify([body.partner, body.pair, body.price, drawing, body.photo])).digest('hex')
    return checked(await db.rpc(v2 ? 'send_burrow_doodle_v2' : 'send_burrow_doodle_v1', {
      p_user: user, p_partner: body.partner, p_pair: body.pair, p_id: body.id,
      p_price: body.price, p_digest: digest, p_drawing: drawing, p_photo: photo,
    }))
  } catch (error) {
    if (error?.status === 429) return securityFailure(error)
    console.warn('[doodle/send]', error?.code ?? error?.message)
    return reply({ error: 'doodle_unavailable' }, 503)
  }
}
