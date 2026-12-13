import { NextResponse } from 'next/server'
import { appMajorUpdateServiceClient, authenticatedUserId, majorUpdateEnabled } from '@/lib/app-major-update'

export async function POST(request) {
  try {
    const user = await authenticatedUserId(request)
    if (!user) return NextResponse.json({error:'unauthorized'},{status:401})
    const db = appMajorUpdateServiceClient()
    if (!await majorUpdateEnabled(db)) return NextResponse.json({error:'feature_disabled'},{status:403})
    const body = await request.json()
    let result
    if (body.action === 'starter' && typeof body.toyId === 'string') {
      result = await db.rpc('claim_burrow_starter_plushie',{p_user:user,p_toy:body.toyId})
    } else if (body.action === 'anniversary' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
      result = await db.rpc('set_burrow_anniversary',{p_user:user,p_partner:body.partnerId,p_version:body.pairVersion,p_date:body.date})
    } else return NextResponse.json({error:'invalid_request'},{status:400})
    if (result.error) throw result.error
    return NextResponse.json(result.data,{status:result.data.error?409:200})
  } catch {
    return NextResponse.json({error:'unavailable'},{status:503})
  }
}
