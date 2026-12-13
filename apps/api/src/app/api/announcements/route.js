import { createClient } from '@supabase/supabase-js'
import { verifyToken } from '@/lib/auth-guard'
import {effectiveHasPlus} from '@/lib/store-entitlement'
import {readUnreadAnnouncement} from '@/lib/launch-notice-contract.mjs'

export const runtime = 'edge'

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

/**
 * GET: 获取当前用户未读的公告
 * 参数: userId，以及可选的 platform、version。
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const userId = searchParams.get('userId')

    const supabase = getSupabase()

    // ============================================================
    // SECURITY (Module 6 #6 Step 2): require Bearer token matching
    // ?userId. announcements returns content potentially scoped by
    // user tier (free vs paid announcements); previously ?userTier
    // was trusted from the query string, letting any anon caller
    // see paid-tier marketing content.
    //
    // We also no longer trust query userTier -- we look up the
    // user's tier from the profiles row using the verified user.id
    // so attackers cannot promote themselves to see paid-only
    // content.
    // ============================================================
    if (!userId) {
      return Response.json({ error: 'Missing userId' }, { status: 400 })
    }
    const authHeader = request.headers.get('authorization') || ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!token) {
      console.warn('[announcements] GET rejected: no bearer token')
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const authUser = await verifyToken(token); const authErr = authUser ? null : new Error('invalid token')
    if (authErr || !authUser) {
      console.warn('[announcements] GET rejected: token verify failed', authErr && authErr.message)
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (authUser.id !== userId) {
      console.warn('[announcements] GET rejected: token user', authUser.id, '!= query userId', userId)
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const announcement = await readUnreadAnnouncement(supabase, userId, effectiveHasPlus, {
      platform: searchParams.get('platform'), version: searchParams.get('version'),
    })
    return Response.json({ success: true, announcement }, { headers: { 'Cache-Control': 'private, no-store' } })

  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}

/**
 * POST: 标记公告为已读
 * Body: { userId, announcementId }
 */
export async function POST(request) {
  try {
    const body = await request.json()
    const { userId, announcementId } = body

    if (!userId || !announcementId) {
      return Response.json({ error: '缺少参数' }, { status: 400 })
    }

    const supabase = getSupabase()

    // SECURITY (audit follow-up): require a Bearer token matching body.userId,
    // same gate as the GET handler. Without this, an anonymous caller could
    // mark announcements read for an arbitrary user (mild griefing -- suppress
    // someone's announcements). The mobile caller (announcements-api.ts) sends
    // the token automatically via apiClient.
    const authHeader = request.headers.get('authorization') || ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!token) {
      console.warn('[announcements] POST rejected: no bearer token')
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const authUser = await verifyToken(token); const authErr = authUser ? null : new Error('invalid token')
    if (authErr || !authUser) {
      console.warn('[announcements] POST rejected: token verify failed', authErr && authErr.message)
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (authUser.id !== userId) {
      console.warn('[announcements] POST rejected: token user', authUser.id, '!= body userId', userId)
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 使用 upsert 避免重复
    const { error } = await supabase
      .from('user_read_announcements')
      .upsert({
        user_id: userId,
        announcement_id: announcementId,
        read_at: new Date().toISOString(),
      }, {
        onConflict: 'user_id,announcement_id'
      })

    if (error) return Response.json({ error: error.message }, { status: 500 })
    return Response.json({ success: true })
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 })
  }
}
