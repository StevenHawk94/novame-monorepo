import { createClient } from '@supabase/supabase-js'
import { verifyToken } from '@/lib/auth-guard'
import { effectiveHasPlus } from '@/lib/store-entitlement'
import { readUnreadAnnouncement, requiresLaunchUpdate } from '@/lib/launch-notice-contract.mjs'

export const runtime = 'edge'
const reply = value => Response.json(value, { headers: { 'Cache-Control': 'private, no-store' } })

/** One bounded read-only request. Version is public; private targeting is only
 * derived from the verified bearer. Never mutate reads or fetch media here. */
export async function POST(request) {
  let forceUpdate = null
  try {
    if (Number(request.headers.get('content-length') || 0) > 32768) return Response.json({ error: 'Request too large' }, { status: 413 })
    const input = await request.json()
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { autoRefreshToken: false, persistSession: false } })
    const result = await supabase.from('force_updates').select('min_version,platform,message')
      .eq('is_active', true).order('created_at', { ascending: false }).limit(1)
    if (result.error) throw result.error
    forceUpdate = result.data?.[0] || null
    if (requiresLaunchUpdate(forceUpdate, input.version, input.platform)) {
      return reply({ success: true, forceUpdate, announcementStatus: 'blocked', announcement: null })
    }
    if (input.announcements !== true) return reply({ success: true, forceUpdate, announcementStatus: 'not-requested', announcement: null })
    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
    const user = token ? await verifyToken(token) : null
    if (!user) return reply({ success: true, forceUpdate, announcementStatus: 'unknown', announcement: null })
    const closed = Array.isArray(input.closedIds) ? input.closedIds.filter(id => typeof id === 'string' && id.length <= 100).slice(-500) : []
    const announcement = await readUnreadAnnouncement(supabase, user.id, effectiveHasPlus, {
      closedIds: closed, platform: input.platform, version: input.version,
    })
    // Return only fields the launch card needs, not an admin row or media bytes.
    const fields = ['id', 'title', 'content', 'button_text', 'action_url', 'image_url', 'type', 'target_users', 'priority', 'start_at', 'end_at', 'created_at']
    return reply({ success: true, forceUpdate, userId: user.id, announcementStatus: 'checked',
      announcement: announcement ? Object.fromEntries(fields.map(key => [key, announcement[key]])) : null })
  } catch {
    // An announcement lookup failure must not discard an already known version
    // requirement. Unknown is distinct from confirmed absence on both paths.
    return reply({ success: true, forceUpdate, announcementStatus: 'unknown', announcement: null })
  }
}
