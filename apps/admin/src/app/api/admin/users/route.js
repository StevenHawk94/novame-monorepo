import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'edge'
export const dynamic = 'force-dynamic'

export async function GET() {
  const auth = await requireAdmin()
  if (auth.error) return auth.error
  try {
    const { data, error } = await createAdminClient().rpc('admin_real_users_v1')
    if (error || !Array.isArray(data)) throw Error('users_unavailable')
    return Response.json({ success: true, users: data }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return Response.json({ error: 'Users unavailable' }, { status: 503 })
  }
}
