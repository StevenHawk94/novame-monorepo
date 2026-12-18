import {requireAdmin} from '@/lib/auth/require-admin'
import {createAdminClient} from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
const reply = (body, status = 200) => Response.json(body, {status, headers:{'Cache-Control':'private, no-store'}})

export async function GET(request) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error
  const days = new URL(request.url).searchParams.get('days') ?? '7'
  if (!['1','3','7','15','30'].includes(days)) return reply({error:'Invalid period'}, 400)
  const {data,error} = await createAdminClient().rpc('admin_growth_v1', {p_days:Number(days)})
  if (error || !data) return reply({error:'Unavailable'}, 503)
  return reply(data)
}
