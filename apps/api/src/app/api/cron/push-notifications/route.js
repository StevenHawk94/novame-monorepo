import { NextResponse } from 'next/server'
import { serviceClient } from '@/lib/reflect-draft'
import { runPushNotificationMaintenance } from '@/lib/push-notifications'

export const runtime = 'edge'

export async function GET(request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const db=serviceClient()
    const result=await runPushNotificationMaintenance(db)
    return NextResponse.json({ ok: result.preparedFailures.length===0, ...result })
  } catch (error) {
    console.error('[cron/push-notifications] unexpected:', error?.message || error)
    return NextResponse.json({ error: 'delivery_failed' }, { status: 500 })
  }
}
