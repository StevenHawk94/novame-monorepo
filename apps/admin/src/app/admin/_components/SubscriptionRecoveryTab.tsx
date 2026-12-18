'use client'
import {useEffect,useState} from 'react'
type Review={id:string;state:string;reason:string;store:string;environment:string;requester:string;prior_owner:string|null;signed_owner:string|null;self:boolean;evidence:string|null;valid_until:string|null;attempts:number}
type Alert={reference:string;reason:string;store:string;environment:string;failures:number;last_seen:string}
const url='/api/admin/subscription-recovery'
export default function SubscriptionRecoveryTab(){
 const [id,setId]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 const [rows,setRows]=useState<{cases:Review[],alerts:Alert[]}>()
 async function refresh(search=''){
  setMessage('Loading…')
  try{
   const r=await fetch(url+'?id='+encodeURIComponent(search.trim()),{cache:'no-store'})
   if(!r.ok) throw Error()
   setRows(await r.json());setMessage('')
  }catch{setMessage('Could not load recovery cases.')}
 }
 useEffect(()=>{void refresh()},[])
 async function decision(c:Review,action:string){
  if(busy)return
  const evidence=action==='reject'?'':window.prompt('Enter the verified support ticket reference. Do not paste payment or identity details.')
  if(action!=='reject'&&!evidence)return
  if(!window.confirm(action==='reject'?'Close this request without a transfer?':
    'I verified control of the store purchase and the affected accounts, the destination, current partners and possible loss of shared Plus. I confirm the user has agreed to this transfer.'))return
  setBusy(true)
  try{
   const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:c.id,action,evidence,confirmed:true})})
   if(!r.ok)setMessage('Not saved. Check eligibility, recent sign-in, ticket reference, and reviewer separation.')
   else await refresh(id)
  }catch{setMessage('Confirmation unavailable. Refresh before retrying.')}finally{setBusy(false)}
 }
 const button='rounded border px-3 py-2 disabled:opacity-40'
 return <section className="space-y-4 text-sm">
  <h2 className="text-xl font-bold">Subscription recovery</h2>
  <p>Only verified Apple transfers within the same environment are eligible. Two different admins must verify the same support ticket. A screenshot alone is insufficient. Escalate blocked cases for signed reconciliation.</p>
  <input className="border rounded p-2 w-80" value={id} placeholder="Case ID or blank for oldest 100 open cases" onChange={e=>setId(e.target.value)}/>
  <button className={button} onClick={()=>refresh(id)}>Refresh</button>
  <p role="status">{message}</p>
  {rows?.cases.map(c=><article key={c.id} className="border bg-white rounded p-4 space-y-2 break-all">
   <strong>{c.store} · {c.environment} · {c.reason} · {c.state}</strong>
   <p>Case {c.id} · Checks {c.attempts} {c.valid_until&&'· Approval expires '+new Date(c.valid_until).toLocaleString()}</p>
   <p>Current binding {c.prior_owner||'none'}<br/>Store account reference {c.signed_owner||'none'}<br/>Requested destination {c.requester}</p>
   {c.store==='apple'&&c.reason==='ownership'&&['review','endorsed'].includes(c.state)&&
    <button className={button} disabled={busy||c.self} onClick={()=>decision(c,c.state==='review'?'endorse':'approve')}>{c.state==='review'?'Verify evidence':'Confirm as second reviewer'}</button>}
   {['review','endorsed','approved'].includes(c.state)&&<button className={button} disabled={busy} onClick={()=>decision(c,'reject')}>Reject</button>}
  </article>)}
  <h3 className="font-bold">Repeated verification failures</h3>
  {rows?.alerts.map(a=><p key={a.environment+a.reference}>{a.store} · {a.environment} · {a.reference} · {a.reason} × {a.failures} · {a.last_seen}</p>)}
 </section>
}
