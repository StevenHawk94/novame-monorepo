import { NextResponse } from 'next/server'
import { appMajorUpdateServiceClient } from '@/lib/app-major-update'
import { cleanJournalPhotos } from '@/lib/journal-photo-storage.mjs'
import { collectDoodleObjects } from '@/lib/doodle-v3.mjs'

export const runtime = 'nodejs'

export async function GET(request) {
  if (!process.env.CRON_SECRET || request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const headers = { 'Cache-Control': 'no-store' }
  try {
    const db = appMajorUpdateServiceClient()
    const { data, error } = await db.rpc('cleanup_burrow_doodle_v2')
    if (error) throw error
    const removedObjects = await collectDoodleObjects(db)
    const live = await db.rpc('cleanup_doodle_live_v3')
    if (live.error && live.error.code !== 'PGRST202') throw live.error
    const together = await db.rpc('cleanup_doodle_together_v1')
    if (together.error && together.error.code !== 'PGRST202') throw together.error
    await cleanJournalPhotos(db)
    return NextResponse.json({ removed: data, removedObjects }, { headers })
  } catch {
    return NextResponse.json({ error: 'cleanup_unavailable' }, { status: 503, headers })
  }
}
