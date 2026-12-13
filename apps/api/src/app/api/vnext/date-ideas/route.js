import { after, NextResponse } from 'next/server'
import { appMajorUpdateServiceClient, authenticatedUserId, majorUpdateEnabled } from '@/lib/app-major-update'
import { drainPushNotificationOutbox } from '@/lib/push-notifications'

export const runtime = 'nodejs'

const uuid = (value) => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
const reply = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

async function readBody(request) {
  const reader = request.body?.getReader()
  if (!reader) throw Error('empty_body')
  const decoder = new TextDecoder()
  let size = 0
  let body = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return JSON.parse(body + decoder.decode())
    size += value.byteLength
    if (size > 2048) {
      await reader.cancel()
      throw Error('body_too_large')
    }
    body += decoder.decode(value, { stream: true })
  }
}

async function handle(request, getIntent) {
  try {
    const user = await authenticatedUserId(request)
    if (!user) return reply({ error: 'Unauthorized' }, 401)
    let intent
    try { intent = await getIntent() } catch { return reply({ error: 'invalid_request' }, 400) }
    if (!intent || typeof intent.pair !== 'string' || !/^[a-f0-9]{32}$/.test(intent.pair))
      return reply({ error: 'invalid_request' }, 400)
    const { pair, action, input } = intent
    const db = appMajorUpdateServiceClient()
    if (!await majorUpdateEnabled(db)) return reply({ error: 'feature_disabled' }, 403)
    const { data, error } = await db.rpc('burrow_date_ideas_v1', { p_user: user, p_pair: pair, p_action: action, p_input: input })
    if (error || !data) throw error ?? Error('missing_date_ideas_reply')
    if (data.error) {
      const status = { invalid_request: 400, economy_not_available: 403, pair_changed: 409, round_not_found: 404, idea_not_found: 404, deck_unavailable: 503, client_upgrade_required: 426 }
      return reply(data, status[data.error] ?? 409)
    }
    // Modern phones can prepare either track locally, including after reinstall or a track switch.
    if (action === 'today' && intent.plan && data.mode && data.round) {
      try {
        const { data: track } = await db.from('date_ideas_tracks').select('next_often,next_ldr')
          .eq('pair_version', pair).or(`pair_low.eq.${user},pair_high.eq.${user}`).eq('revision', data.revision).maybeSingle()
        if (track) data.nextGroups = { often: track.next_often, ldr: track.next_ldr }
      } catch { /* The assigned round remains usable when the optional cursor read fails. */ }
    }
    if (action === 'submit') after(async () => {
      try { await drainPushNotificationOutbox(db, 10, { newestFirst: true, eventTypes: ['date_ideas_invite', 'date_ideas_result'] }) }
      catch { console.warn('[date-ideas] push delivery queued') }
    })
    return reply(data)
  } catch (error) {
    console.warn('[date-ideas]', error?.code ?? error?.message)
    return reply({ error: 'date_ideas_unavailable' }, 503)
  }
}

export function GET(request) {
  return handle(request, () => {
    const query = new URL(request.url).searchParams
    const pair = query.get('pair')
    const action = query.get('action') ?? 'today'
    const deck = query.get('deckVersion') === '2' ? { deckVersion: 2 } : {}
    if (action === 'today') return { pair, action, input: deck, plan: query.get('plan') === '1' }
    if (action === 'round' && uuid(query.get('id'))) return { pair, action, input: { ...deck, id: query.get('id') } }
    const before = query.get('before')
    const done = query.get('done')
    if (action === 'list' && ['true', 'false'].includes(done) && (before === null || uuid(before)))
      return { pair, action, input: { done: done === 'true', before } }
    return null
  })
}

export function POST(request) {
  return handle(request, async () => {
    const body = await readBody(request)
    if (!body || !uuid(body.id)) return null
    const { pair, action, id, votes, key, version } = body
    if (action === 'mode' && ['often', 'ldr'].includes(body.mode) && Number.isSafeInteger(version) && version >= 0)
      return body.selectedAt === undefined || (Number.isSafeInteger(body.selectedAt) && body.selectedAt > 0 && body.selectedAt < 253402300800000)
        ? { pair, action, input: { id, version, mode: body.mode, ...(body.selectedAt === undefined ? {} : { selectedAt: body.selectedAt }) } } : null
    if (action === 'seen') return { pair, action, input: { id } }
    if (action === 'submit' && Array.isArray(votes) && [3, 5].includes(votes.length) && votes.every(value => typeof value === 'boolean'))
      return { pair, action, input: { id, votes } }
    if (['done', 'reschedule'].includes(action) && uuid(key) && Number.isSafeInteger(version) && version > 0)
      return { pair, action, input: { id, key, version } }
    return null
  })
}
