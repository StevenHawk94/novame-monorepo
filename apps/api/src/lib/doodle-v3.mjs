import { createHash } from 'node:crypto'
import { isDoodle, isDoodleV2, isDoodleV3 } from '@novame/domain'
import { photoUUID } from '@/lib/burrow-photo.mjs'

export const DOODLE_WORK_BUCKET = 'burrow-doodle-works'
const works = db => db.storage.from(DOODLE_WORK_BUCKET)
const hash = value => createHash('sha256').update(value).digest('hex')
const storedStroke = ({ brush, color, width, seed, points, erase, glow, motif, highlight, noEffect }) =>
  ({ brush, color, width, seed, points, ...(noEffect ? { noEffect: true } : {}), ...(motif ? { motif } : {}), ...(erase ? { erase: true } : {}), ...(glow ? { glow: true } : {}), ...(highlight ? { highlight: true } : {}) })

async function storeWork(db, user, id, digest, bytes) {
  const staged = await db.rpc('stage_burrow_doodle_v3', { p_user: user, p_id: id, p_digest: digest })
  if (staged.error || staged.data?.error) return staged
  if (!staged.data?.path) throw new Error('doodle_stage_failed')
  const uploaded = await works(db).upload(staged.data.path, bytes, {
    contentType: 'application/json', cacheControl: '0', upsert: false,
  })
  // Only this immutable digest can use the staged path. A retry may find
  // that the first upload reached Storage before its response was lost.
  if (uploaded.error && Number(uploaded.error.statusCode ?? uploaded.error.status) !== 409)
    throw uploaded.error
  return staged
}

export async function readDoodleV3(db, user, pair, id, before, beforeId) {
  if (!id) return db.rpc('burrow_doodle_sync_v3', { p_user: user, p_pair: pair, p_before: before, p_before_id: beforeId })
  const result = await db.rpc('read_burrow_doodle_delivery_v3', { p_user: user, p_pair: pair, p_id: id, p_action: 'read' })
  if (result.error || result.data?.error) return result
  const { path, ...item } = result.data
  const signed = await works(db).createSignedUrl(path, 60)
  if (signed.error || !signed.data?.signedUrl) throw new Error('doodle_link_failed')
  return { data: { ...item, url: signed.data.signedUrl } }
}

export async function writeDoodleV3(db, user, body, normalizePhoto) {
  const args = { p_user: user, p_pair: body.pair, p_id: body.id }
  if (body.action === 'seen' || body.action === 'downloaded') {
    return db.rpc('read_burrow_doodle_delivery_v3', { ...args, p_action: body.action })
  }
  if (body.action !== 'send' || !isDoodleV3(body.drawing) || body.drawing.mode === 'live') {
    return { data: { error: 'invalid_request' } }
  }
  const { mode, aspect, background, staticPrefix } = body.drawing
  const strokes = body.drawing.strokes.map(storedStroke)
  const drawing = { version: 3, mode, aspect, background, ...(staticPrefix === undefined ? {} : { staticPrefix }), strokes }
  const digest = createHash('sha256').update(JSON.stringify([body.partner, body.pair, drawing, body.photo])).digest('hex')
  const sendArgs = {
    ...args, p_partner: body.partner, p_digest: digest, p_mode: mode,
    p_duration: strokes.at(-1).points.at(-1)[2] - (strokes[staticPrefix ?? 0]?.points[0][2] ?? 0), p_has_plus_brush: strokes.some(stroke => stroke.brush > 0), p_has_photo: body.photo !== null,
  }
  const admitted = await db.rpc('send_burrow_doodle_v3', { ...sendArgs, p_commit: false })
  if (!admitted.data?.allowed || admitted.error) return admitted
  let photo
  try { photo = await normalizePhoto(body.photo) } catch { return { data: { error: 'invalid_photo' } } }
  const bytes = Buffer.from(JSON.stringify({ drawing, photo }))
  const staged = await storeWork(db, user, body.id, digest, bytes)
  if (staged.error || staged.data?.error) return staged
  return db.rpc('send_burrow_doodle_v3', sendArgs)
}

export async function collectDoodleObjects(db) {
  const { data: paths, error } = await db.rpc('collect_doodle_objects_v3')
  if (error) throw error
  if (!paths?.length) return 0
  const removed = await works(db).remove(paths)
  if (removed.error) throw removed.error
  const finished = await db.rpc('finish_doodle_objects_v3', { p_paths: paths })
  if (finished.error) throw finished.error
  return finished.data
}

export async function writeDoodleLive(db, user, body, normalizePhoto) {
  const args = { p_user: user, p_pair: body.pair, p_id: body.id }
  if (body.action === 'live_finish') {
    if (!isDoodleV3(body.drawing) || body.drawing.mode !== 'live') return { data: { error: 'invalid_request' } }
    const payload = JSON.stringify({ drawing: body.drawing, photo: body.photo })
    const digest = hash(payload)
    const finishArgs = { ...args, p_digest: digest, p_has_photo: body.photo !== null }
    const admitted = await db.rpc('finish_doodle_live_v3', { ...finishArgs, p_commit: false })
    if (!admitted.data?.allowed || admitted.error) return admitted
    let photo
    try { photo = await normalizePhoto(body.photo) } catch { return { data: { error: 'invalid_photo' } } }
    const staged = await storeWork(db, user, body.id, digest, Buffer.from(JSON.stringify({ drawing: body.drawing, photo })))
    if (staged.error || staged.data?.error) return staged
    return db.rpc('finish_doodle_live_v3', finishArgs)
  }
  const action = body.action?.slice(5)
  if (action === 'join' && photoUUID(body.seat))
    return db.rpc('doodle_invitation_v1',{p_user:user,p_pair:body.pair,p_id:body.id,p_seat:body.seat})
  if (!photoUUID(body.seat) || !['ping','leave','invite','join','ready','first','ack','cancel'].includes(action))
    return { data: { error: 'invalid_request' } }
  let value = null
  if (action === 'invite') {
    const { board } = body
    if (!board || !Number.isInteger(board.aspect) || board.aspect < 250 || board.aspect > 3000
      || !/^#[0-9a-f]{6}$/i.test(board.background ?? '')
      || (board.template !== null && !['pink','violet','glow','rainbow'].includes(board.template))) {
      return { data: { error: 'invalid_request' } }
    }
    let photo
    try { photo = await normalizePhoto(board.photo) } catch { return { data: { error: 'invalid_photo' } } }
    value = { aspect: board.aspect, background: board.background, template: board.template, photo }
  }
  if (action === 'first') {
    const stroke = body.stroke
    if (!stroke || stroke.erase || stroke.points?.length !== 1
      || !isDoodleV3({ version: 3, mode: 'live', aspect: 1000, background: '#fff8ea', strokes: [stroke] })) {
      return { data: { error: 'invalid_request' } }
    }
    value = storedStroke(stroke)
  }
  return db.rpc('doodle_live_command_v3', { ...args, p_seat: body.seat, p_action: action, p_value: value })
}

export function writeDoodleTogether(db, user, body) {
  const action = body.action.slice('together_'.length)
  if (action === 'join' && photoUUID(body.seat))
    return db.rpc('doodle_invitation_v1',{p_user:user,p_pair:body.pair,p_id:body.id,p_seat:body.seat})
  if (!photoUUID(body.seat) || !['enter','ping','ready','leave','first','ack','finish','batch','wake','recover'].includes(action))
    return { data: { error: 'invalid_request' } }
  const valid = (mode, strokes) => isDoodleV3({ version: 3, mode, aspect: 1000, background: '#fff8ea', strokes })
  const cleanSetup = setup => {
    if (!Number.isInteger(setup?.revision) || setup.revision < 1 || setup.revision > 10000
      || typeof setup.clock !== 'boolean' || !Array.isArray(setup.strokes)
      || (setup.strokes.length && !valid('drawing',setup.strokes))) return null
    return {revision:setup.revision,clock:setup.clock,strokes:setup.strokes.map(storedStroke)}
  }
  if (action === 'batch') {
    const frame = body.frame
    if (!Number.isInteger(frame?.seq) || frame.seq < 1 || frame.seq > 10000) return { data: { error:'invalid_request' } }
    const safe = frame.kind === 'checkpoint'
      ? Array.isArray(frame.strokes) && (frame.strokes.length === 0 || valid('live', frame.strokes))
      : frame.kind === 'batch' && Array.isArray(frame.deltas) && frame.deltas.length > 0 && frame.deltas.length <= 128
        && frame.deltas.every(d => Number.isInteger(d?.index) && d.index >= 0 && d.index < 120
          && Number.isInteger(d.offset) && d.offset >= 0 && d.offset < 6000 && d.stroke?.points?.length <= 64 && valid('live',[d.stroke]))
    if (!safe) return {data:{error:'invalid_request'}}
    const canonical = frame.kind === 'batch'
      ? {kind:'batch',seq:frame.seq,deltas:frame.deltas.map(({index,offset,stroke})=>({index,offset,stroke:storedStroke(stroke)}))}
      : {kind:'checkpoint',seq:frame.seq,strokes:frame.strokes.map(storedStroke)}
    if (frame.kind === 'checkpoint' && frame.setup !== undefined) {
      canonical.setup=cleanSetup(frame.setup)
      if (!canonical.setup) return {data:{error:'invalid_request'}}
    }
    return db.rpc('doodle_publish_batch',{p_user:user,p_pair:body.pair,p_seat:body.seat,p_id:body.id,p_seq:frame.seq,p_frame:canonical})
  }
  let value = action === 'enter' && body.budget === true ? {budget:true} : null
  if (action === 'ready' && body.setup !== undefined) {
    const setup=cleanSetup(body.setup)
    if (!setup) return {data:{error:'invalid_request'}}
    value={setup}
  }
  if (action === 'first') {
    const stroke = body.stroke
    if (stroke?.erase || stroke?.points?.length !== 1 || !valid('live', [stroke]))
      return { data: { error: 'invalid_request' } }
    value = { seed: stroke.seed }
  } else if (action === 'ack') {
    if (!Number.isInteger(body.seed) || body.seed < 0 || body.seed > 0x7fffffff)
      return { data: { error: 'invalid_request' } }
    value = { seed: body.seed }
  } else if (action === 'finish') {
    if (!Array.isArray(body.strokes) || (body.strokes.length && !valid('drawing', body.strokes)))
      return { data: { error: 'invalid_request' } }
    value = body.strokes.map(storedStroke)
  }
  return db.rpc('doodle_together_command_v1', {
    p_user:user,p_pair:body.pair,p_seat:body.seat,p_id:body.id,p_action:action,p_value:value,
  })
}

const backupRpc = (db, user, action, { id = null, before = null, beforeId = null, object = null, item = null } = {}) =>
  db.rpc('burrow_doodle_backup_v3', {
    p_user: user, p_id: id, p_action: action, p_before: before, p_before_id: beforeId, p_object: object, p_item: item,
  })

export async function readDoodleBackup(db, user, id, before, beforeId) {
  if (!id) return backupRpc(db, user, 'list', { before, beforeId })
  const result = await backupRpc(db, user, 'read', { id })
  if (result.error || result.data?.error) return result
  const { path, item } = result.data
  const signed = await works(db).createSignedUrl(path, 60)
  if (signed.error || !signed.data?.signedUrl) throw new Error('doodle_link_failed')
  return { data: { item, url: signed.data.signedUrl } }
}

export async function writeDoodleBackup(db, user, body, normalizePhoto) {
  const { id } = body
  if (body.action === 'backup_delete') return backupRpc(db, user, 'delete', { id })
  if (body.action === 'backup_restored') return backupRpc(db, user, 'restore_ack', { id })
  const { drawing, item } = body
  if (!(isDoodle(drawing) || isDoodleV2(drawing) || isDoodleV3(drawing)) || !item || !['sent','received'].includes(item.direction)
    || !Number.isFinite(Date.parse(item.sentAt)) || (item.private!==true && (!photoUUID(item.partner) || !/^[a-f0-9]{32}$/.test(item.pair)))) {
    return { data: { error: 'invalid_request' } }
  }
  const check = await backupRpc(db, user, 'check', { id })
  if (check.error || check.data?.error || check.data?.backedUp) return check
  let photo
  try { photo = await normalizePhoto(body.photo) } catch { return { data: { error: 'invalid_photo' } } }
  const mode = drawing.version === 1 ? 'replay' : drawing.mode
  const payload = JSON.stringify({ drawing, photo })
  // Identifier is deterministic across devices but distinct from the
  // original delivery object's identifier.
  const key = hash(`doodle-backup:${user}:${id}`)
  const object = `${key.slice(0,8)}-${key.slice(8,12)}-4${key.slice(13,16)}-8${key.slice(17,20)}-${key.slice(20,32)}`
  const staged = await storeWork(db, user, object, hash(payload), Buffer.from(payload))
  if (staged.error || staged.data?.error) return staged
  return backupRpc(db, user, 'write', { id, object, item: {
    sentAt: new Date(item.sentAt).toISOString(), direction: item.direction,
    pair: item.private ? '' : item.pair, partner: item.private ? '' : item.partner,
    private: item.private === true, partnerName: typeof item.partnerName === 'string' ? item.partnerName.slice(0,80) : undefined,
    hasPhoto: !!photo, mode,
  } })
}
