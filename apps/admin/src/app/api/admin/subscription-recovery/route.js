import {requireAdmin} from '@/lib/auth/require-admin'
import {createAdminClient} from '@/lib/supabase/admin'
export const dynamic='force-dynamic'
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
export async function GET(request){
 const auth=await requireAdmin()
 if(auth.error)return auth.error
 const db=createAdminClient()
 const id=new URL(request.url).searchParams.get('id')
 let query=db.from('subscription_recovery_cases').select('id,state,reason,store,environment,created_at,updated_at,requester,prior_owner,signed_owner,reviewer,evidence,valid_until,attempts')
 if(id)query=query.eq('id',id)
 else query=query.not('state','in','(completed,rejected)')
 const [cases,alerts]=await Promise.all([query.order('created_at',{ascending:true}).limit(100),
  db.from('subscription_recovery_alerts').select('store,environment,failures,last_seen,reason,digest').gte('failures',2).order('last_seen',{ascending:false}).limit(100)])
 if(cases.error||alerts.error)return reply({error:'Unavailable'},503)
 return reply({cases:cases.data.map(({reviewer,...row})=>({...row,self:reviewer===auth.user.id})),
  alerts:alerts.data.map(({digest,...row})=>({...row,reference:digest.slice(0,12)}))})
}
export async function POST(request){
 const auth=await requireAdmin()
 if(auth.error)return auth.error
 if(request.headers.get('origin')!==new URL(request.url).origin||!request.headers.get('content-type')?.startsWith('application/json'))return reply({},403)
 const body=await request.json().catch(()=>null)
 if(body?.confirmed!==true||!['approve','endorse','reject'].includes(body.action)||typeof body.id!=='string'||!/^[-a-f0-9]{36}$/.test(body.id))return reply({},400)
 const {error,data}=await createAdminClient().rpc('review_subscription_case_v1',{p_case:body.id,p_admin:auth.user.id,p_action:body.action,p_evidence:body.evidence||null})
 if(error)return reply({error:'Review declined. Verify recent sign-in, eligibility, evidence, reviewer and case status.'},409)
 return reply({state:data})
}
