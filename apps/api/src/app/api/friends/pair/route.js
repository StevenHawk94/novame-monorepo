import { NextResponse } from 'next/server'
import { autoGrantDuoBothWays, revokeDuoOnUnpair } from '@/lib/duo-auto'
import { verifyToken } from '@/lib/auth-guard'
import { createClient } from '@supabase/supabase-js'

export const runtime = 'edge'

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

async function requireUser(request) {
  const authHeader = request.headers.get('authorization') || ''
  const token = authHeader.replace(/^Bearer\s+/i, '').trim()
  return verifyToken(token)
}

function dateInTimeZone(timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date())
    const part = (type) => parts.find((value) => value.type === type)?.value
    return `${part('year')}-${part('month')}-${part('day')}`
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

function daysBetweenDateKeys(from, to) {
  const utc = (value) => {
    const [year, month, day] = value.split('-').map(Number)
    return Date.UTC(year, month - 1, day)
  }
  return Math.max(0, Math.floor((utc(to) - utc(from)) / 86400000))
}

/**
 * The 1:1 pairing (2026-07-23 需求: 那个愿意共享生活点滴、不在身边的人).
 * Built on friendships — you can only pair with an accepted friend; each user
 * holds at most one pairing (enforced by the pairings PK, both directions
 * written atomically by the set_pairing RPC).
 *
 * GET    ?userId=            → { paired, partner: { userId, displayName } | null }
 * POST   { userId, friendUserId } → pair with that accepted friend
 * DELETE { userId }          → unpair (either member can end it)
 */
export async function GET(request) {
  try {
    const verified = await requireUser(request)
    if (!verified) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { searchParams } = new URL(request.url)
    const userId = searchParams.get('userId')
    if (verified.id !== userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const supabase = serviceClient()
    if (searchParams.get('view') === 'receipt') {
      const expected = request.headers.get('x-burrow-pair-code')
      if (expected !== null && !/^[A-Z0-9]{6}$/.test(expected))
        return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
      const { data, error } = await supabase.rpc('read_pairing_receipt_v1', {
        p_user_id: userId, p_expected_code: expected,
      })
      if (error?.code === 'PGRST202') return NextResponse.json({ error: 'unsupported' }, { status: 404 })
      if (error) throw error
      return NextResponse.json({ success: true, receipt: data }, { headers: { 'Cache-Control': 'private, no-store' } })
    }
    const [{ data: row, error: pairError }, { data: viewer, error: viewerError }] = await Promise.all([
      supabase.from('pairings')
        .select('partner_user_id, relationship, relationship_since, created_at')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase.from('profiles').select('timezone_name').eq('id', userId).maybeSingle(),
    ])
    if (pairError || viewerError) throw pairError || viewerError
    if (!row) return NextResponse.json({ success: true, paired: false, partner: null })

    const { data: prof, error: profileError } = await supabase
      .from('profiles')
      .select('id, display_name, avatar_url, is_default_avatar')
      .eq('id', row.partner_user_id)
      .maybeSingle()
    if (profileError) throw profileError
    // Duration: since the relationship's stated start when given, else since
    // the pairing itself.
    const sinceIso = row.relationship_since || (row.created_at ? row.created_at.slice(0, 10) : null)
    const days = sinceIso ? daysBetweenDateKeys(sinceIso, dateInTimeZone(viewer?.timezone_name)) : 0
    const initiator=await supabase.from('friendships').select('requested_by').eq('user_a',[userId,row.partner_user_id].sort()[0])
      .eq('user_b',[userId,row.partner_user_id].sort()[1]).eq('status','accepted').maybeSingle()
    return NextResponse.json({
      success: true,
      paired: true,
      initiatorId:initiator.data?.requested_by??null,
      partner: {
        userId: row.partner_user_id,
        displayName: prof?.display_name || 'Partner',
        avatarUrl: prof?.avatar_url || '',
        isDefaultAvatar: prof?.is_default_avatar !== false,
      },
      relationship: row.relationship || null,
      relationshipSince: row.relationship_since || null,
      pairedAt: row.created_at || null,
      pairedDays: days,
    })
  } catch (err) {
    console.error('[friends/pair] unexpected:', err && err.message)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

export async function POST(request) {
  try {
    const verified = await requireUser(request)
    if (!verified) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { userId, friendUserId } = await request.json()
    if (verified.id !== userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!friendUserId || typeof friendUserId !== 'string') {
      return NextResponse.json({ error: 'Missing friendUserId' }, { status: 400 })
    }

    const supabase = serviceClient()
    // Carry the invitation's relationship into the pairing (same as the
    // accept path in /friends/respond) — without it Connection falls back
    // to the generic 'Paired' label.
    const { data: fr } = await supabase
      .from('friendships')
      .select('relationship, relationship_since')
      .eq('user_a', userId < friendUserId ? userId : friendUserId)
      .eq('user_b', userId < friendUserId ? friendUserId : userId)
      .maybeSingle()
    const { data: result, error } = await supabase.rpc('set_pairing', {
      p_user_id: userId,
      p_partner_id: friendUserId,
      p_relationship: fr?.relationship ?? null,
      p_since: fr?.relationship_since ?? null,
    })
    if (error) {
      console.error('[friends/pair] rpc error:', error.message)
      return NextResponse.json({ error: 'Failed' }, { status: 500 })
    }
    if (result?.error) {
      return NextResponse.json({ error: result.error }, { status: 409 })
    }
    // 2026-08-11: whichever side owns Plus auto-seats the other.
    await autoGrantDuoBothWays(supabase, userId, friendUserId)
    return NextResponse.json({ success: true, pairedWith: friendUserId })
  } catch (err) {
    console.error('[friends/pair] unexpected:', err && err.message)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

export async function DELETE(request) {
  try {
    const verified = await requireUser(request)
    if (!verified) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { userId } = await request.json()
    if (verified.id !== userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const supabase = serviceClient()
    // Capture the partner BEFORE the unset so the duo seat can be released.
    const { data: pairRow } = await supabase
      .from('pairings').select('partner_user_id').eq('user_id', userId).maybeSingle()
    const { data: result, error } = await supabase.rpc('unset_pairing', { p_user_id: userId })
    if (error) {
      console.error('[friends/pair] rpc error:', error.message)
      return NextResponse.json({ error: 'Failed' }, { status: 500 })
    }
    if (result?.error) {
      return NextResponse.json({ error: result.error }, { status: 409 })
    }
    // 2026-08-11: unpair revokes the granted seat (member keeps Plus only
    // with an active subscription of their own).
    if (pairRow?.partner_user_id) {
      const [ua, ub] = userId < pairRow.partner_user_id
        ? [userId, pairRow.partner_user_id]
        : [pairRow.partner_user_id, userId]
      await Promise.all([
        supabase.from('connection_insights').delete().eq('user_a', ua).eq('user_b', ub),
        supabase.from('connection_card_history').delete().eq('user_a', ua).eq('user_b', ub),
      ])
      await revokeDuoOnUnpair(supabase, userId, pairRow.partner_user_id)
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[friends/pair] unexpected:', err && err.message)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
