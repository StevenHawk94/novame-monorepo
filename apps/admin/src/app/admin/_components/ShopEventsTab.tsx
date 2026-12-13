'use client';
import { useEffect, useState } from 'react';

type Product = {stable_id:string; title:string; category:string; price:number; plus_only:boolean; tradable:boolean; shop_price_version:number; asset:{sha256:string}};
type Offer = {id:string; price:number; plus_only:boolean; version:number};
type EventRow = {slug:string; title:string; starts_local:string; ends_local:string; published:boolean; version:number; burrow_shop_event_items:{item_id:string;position:number}[]};
type Draft = Omit<EventRow,'burrow_shop_event_items'> & {items:Offer[]};
const blank = ():Draft => ({slug:'',title:'',starts_local:'',ends_local:'',published:false,version:0,items:[]});
const offer = (p:Product):Offer => ({id:p.stable_id,price:p.price,plus_only:p.plus_only,version:p.shop_price_version});
function edit(event:EventRow,products:Product[]):Draft {
  return {slug:event.slug,title:event.title,published:event.published,version:event.version,
    starts_local:event.starts_local.slice(0,16),ends_local:event.ends_local.slice(0,16),
    items:[...event.burrow_shop_event_items].sort((a,b)=>a.position-b.position).flatMap(({item_id})=>{
      const item=products.find(p=>p.stable_id===item_id);
      return item?[offer(item)]:[];
    })};
}

export default function ShopEventsTab() {
  const [events,setEvents]=useState<EventRow[]>([]),[products,setProducts]=useState<Product[]>([]);
  const [draft,setDraft]=useState<Draft>(blank),[message,setMessage]=useState(''),[busy,setBusy]=useState(true);
  async function load(slug?:string) {
    const response=await fetch('/api/admin/shop-events',{cache:'no-store'});
    if (!response.ok) throw Error('Could not load shop events.');
    const result=await response.json();
    setEvents(result.events);setProducts(result.products);
    const selected=result.events.find((e:EventRow)=>e.slug===slug)??result.events[0];
    setDraft(selected?edit(selected,result.products):blank());
  }
  useEffect(()=>{load().catch(e=>setMessage(e.message)).finally(()=>setBusy(false));},[]);
  const change=(patch:Partial<Draft>)=>setDraft(old=>({...old,...patch}));
  const updateOffer=(id:string,patch:Partial<Offer>)=>change({items:draft.items.map(i=>i.id===id?{...i,...patch}:i)});
  async function save() {
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/admin/shop-events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)});
      const result=await response.json();
      if (!response.ok) throw Error(result.error);
      await load(draft.slug);setMessage('Saved.');
    } catch(e) {setMessage(e instanceof Error?e.message:'Save failed.');}
    finally {setBusy(false);}
  }
  async function importProducts(file:File) {
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/admin/shop-events/products',{method:'POST',headers:{'Content-Type':'application/json'},body:await file.text()});
      const result=await response.json();
      if (!response.ok) throw Error(result.error);
      const refreshed=await fetch('/api/admin/shop-events',{cache:'no-store'});
      if(!refreshed.ok) throw Error('Products imported. Reload to view them.');
      setProducts((await refreshed.json()).products);
      setMessage('Imported '+result.imported+' products.');
    } catch(e) {setMessage(e instanceof Error?e.message:'Import failed.');}
    finally {setBusy(false);}
  }
  const reserved=new Set(events.filter(e=>e.slug!==draft.slug).flatMap(e=>e.burrow_shop_event_items.map(i=>i.item_id)));
  const input='border rounded px-2 py-1';
  return <section className="space-y-4">
    <h2 className="text-xl font-semibold">Limited Shop Events</h2>
    <fieldset disabled={busy} className="space-y-4">
      <div className="flex gap-3 items-center">
        <select className={input} aria-label="Theme" value={draft.version?draft.slug:''}
          onChange={e=>{const event=events.find(row=>row.slug===e.target.value);setMessage('');setDraft(event?edit(event,products):blank());}}>
          <option value="">New theme</option>{events.map(e=><option value={e.slug} key={e.slug}>{e.title}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap gap-4">
        <label>Theme ID <input className={input} disabled={!!draft.version} value={draft.slug} onChange={e=>change({slug:e.target.value})}/></label>
        <label>Shop title <input className={input} value={draft.title} onChange={e=>change({title:e.target.value})}/></label>
      </div>
      <div className="flex flex-wrap gap-4">
        <label>Local start <input type="datetime-local" className={input} value={draft.starts_local} onChange={e=>change({starts_local:e.target.value})}/></label>
        <label>Local end <input type="datetime-local" className={input} value={draft.ends_local} onChange={e=>change({ends_local:e.target.value})}/></label>
        <label><input type="checkbox" checked={draft.published} onChange={e=>change({published:e.target.checked})}/> Published</label>
      </div>
      <p className="text-sm">Times use each account’s time zone for this event. Items with the same price and access level appear in the order below.</p>
      <ol className="divide-y">{draft.items.map((item,index)=>{
        const p=products.find(p=>p.stable_id===item.id);
        if(!p)return null;
        const move=(offset:number)=>{const next=[...draft.items];next.splice(index,1);next.splice(index+offset,0,item);change({items:next});};
        return <li key={item.id} className="flex flex-wrap items-center gap-3 py-2">
          <img alt="" width={48} height={48} className="object-contain h-12" src={'https://media.novameapp.com/burrow/limited-shop/'+p.asset.sha256+'.webp'}/>
          <strong>{p.title}</strong><span>{p.category}</span>
          <label>Coins <input type="number" min={1} max={1000000} className={input+' w-24'} value={item.price} onChange={e=>updateOffer(item.id,{price:Number(e.target.value)})}/></label>
          <label><input type="checkbox" checked={item.plus_only} onChange={e=>updateOffer(item.id,{plus_only:e.target.checked})}/> Plus only</label>
          <span>{p.tradable?'Giftable':''}</span>
          <button disabled={!index} aria-label={'Move '+p.title+' up'} onClick={()=>move(-1)}>↑</button>
          <button disabled={index===draft.items.length-1} aria-label={'Move '+p.title+' down'} onClick={()=>move(1)}>↓</button>
          <button onClick={()=>change({items:draft.items.filter(i=>i.id!==item.id)})}>Remove</button>
        </li>;
      })}</ol>
      <select className={input} aria-label="Add product" value="" onChange={e=>{const p=products.find(p=>p.stable_id===e.target.value);if(p)change({items:[...draft.items,offer(p)]});}}>
        <option value="">Add a limited product…</option>{products.filter(p=>!reserved.has(p.stable_id)&&!draft.items.some(i=>i.id===p.stable_id)).map(p=><option value={p.stable_id} key={p.stable_id}>{p.title}</option>)}
      </select>
      <label className="block">Import archived WebP manifest <input type="file" accept=".json,application/json"
        onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void importProducts(file);}}/></label>
      <button className="block bg-blue-700 text-white px-4 py-2 rounded" onClick={save}>Save theme</button>
    </fieldset>
    <p role="status">{message}</p>
  </section>;
}
