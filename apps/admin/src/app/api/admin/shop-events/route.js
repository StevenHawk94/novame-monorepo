import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/lib/supabase/admin';
import { validateShopPriceBatch } from '@/lib/burrow-shop-pricing';

const reply = (body,status=200) => NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const db = createAdminClient();
  const [events, products] = await Promise.all([
    db.from('burrow_shop_events').select('*,burrow_shop_event_items(item_id,position)').order('starts_local',{ascending:false}),
    db.from('catalog_items').select('stable_id,title,category,asset,price,plus_only,tradable,shop_price_version').like('stable_id','limited:%').eq('status','active').order('title'),
  ]);
  if (events.error || products.error) return reply({error:'events_unavailable'},503);
  return reply({events:events.data,products:products.data});
}
export async function POST(request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  if (request.headers.get('origin') !== new URL(request.url).origin) return reply({error:'invalid_origin'},403);
  let event;
  try {
    const body=await request.text();
    if (body.length>50000) return reply({error:'too_large'},413);
    event=JSON.parse(body);
  } catch { return reply({error:'invalid_event'},400); }
  const date=/^\d{4}-\d\d-\d\dT\d\d:\d\d$/;
  if (!event || !/^[a-z0-9_-]{1,64}$/.test(event.slug??'') || typeof event.title!=='string' ||
      !event.title.trim() || event.title.length>80 || !date.test(event.starts_local) || !date.test(event.ends_local) ||
      event.starts_local>=event.ends_local || !Number.isSafeInteger(event.version) || event.version<0 ||
      typeof event.published!=='boolean' || !Array.isArray(event.items) || (event.published && !event.items.length) ||
      event.items.some(p=>!p || typeof p.id!=='string' || !p.id.startsWith('limited:') || !Number.isSafeInteger(p.price) || p.price<1 || typeof p.plus_only!=='boolean') ||
      (event.items.length && !validateShopPriceBatch({updates:event.items}))) return reply({error:'invalid_event'},400);
  const {data,error}=await createAdminClient().rpc('save_limited_shop_event_v1',{p_admin:auth.user.id,p_email:auth.user.email,p_event:event});
  if (error) return reply({error:'event_save_failed'},503);
  return reply(data,data.error?409:200);
}
