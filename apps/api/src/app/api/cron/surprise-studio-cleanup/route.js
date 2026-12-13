import {NextResponse} from 'next/server'
import {appMajorUpdateServiceClient} from '@/lib/app-major-update'
import {studioCleanup} from '@/lib/surprise-studio.mjs'

export async function GET(request){
  if(!process.env.CRON_SECRET || request.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({error:'unauthorized'},{status:401})
  try{
    await studioCleanup(appMajorUpdateServiceClient())
    return NextResponse.json({success:true},{headers:{'Cache-Control':'no-store'}})
  }catch{return NextResponse.json({error:'cleanup_failed'},{status:503})}
}
