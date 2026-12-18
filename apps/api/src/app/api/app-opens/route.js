import {appMajorUpdateServiceClient, authenticatedUserId} from '@/lib/app-major-update'
import {securityRateLimit, securityFailure} from '@/lib/security-boundary'

export const runtime = 'edge'
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const invalid = () => Response.json({error:'invalid_request'}, {status:400})

export async function POST(request) {
  try {
    const owner = await authenticatedUserId(request)
    if (!owner) return Response.json({error:'Unauthorized'}, {status:401})
    const raw = await request.text()
    if (raw.length > 8192) return invalid()
    let body
    try { body = JSON.parse(raw) } catch { return invalid() }
    if (body?.userId !== owner || !Array.isArray(body.events) || !body.events.length || body.events.length > 64) return invalid()
    const events = []
    for (const row of body.events) {
      if (typeof row?.id !== 'string' || !uuid.test(row.id) || typeof row.at !== 'string' ||
          !Number.isFinite(Date.parse(row.at)) || new Date(row.at).toISOString() !== row.at) return invalid()
      events.push({id:row.id, at:row.at})
    }
    const db = appMajorUpdateServiceClient()
    await securityRateLimit(db, request, owner, 'app-opens', 60, 60)
    const result = await db.rpc('record_growth_opens_v1', {p_user:owner, p_events:events})
    if (result.error || !Number.isInteger(result.data)) throw Error('opens_pending')
    return Response.json({success:true}, {headers:{'Cache-Control':'no-store'}})
  } catch (error) { return securityFailure(error) }
}
