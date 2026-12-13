import { NextResponse } from 'next/server'
import { appMajorUpdateServiceClient } from '@/lib/app-major-update'
export async function GET(request) {
  if (!process.env.CRON_SECRET || request.headers.get('authorization') !== 'Bearer '+process.env.CRON_SECRET)
    return NextResponse.json({error:'unauthorized'},{status:401})
  try {
    const db = appMajorUpdateServiceClient()
    const due = await db.rpc('gallery_cleanup')
    if (due.error) throw due.error
    if (due.data.length) {
      const removal = await db.storage.from('burrow-gallery').remove(due.data)
      if (removal.error) throw removal.error
      const ack = await db.from('gallery_exhibits').update({path:null}).eq('purging',true).in('path',due.data)
      if (ack.error) throw ack.error
      const orphanAck = await db.from('gallery_object_garbage').delete().in('path',due.data)
      if (orphanAck.error) throw orphanAck.error
    }
    return NextResponse.json({removed:due.data.length})
  } catch { return NextResponse.json({error:'cleanup_failed'},{status:503}) }
}
