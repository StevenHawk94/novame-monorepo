// Import a verified public-art manifest into the staging list. Publishing is a separate theme action.
import {createHash} from 'node:crypto';
import {NextResponse} from 'next/server';
import {requireAdmin} from '@/lib/auth/require-admin';
import {createAdminClient} from '@/lib/supabase/admin';

const slots=new Map(Object.entries({cabinets:'cabinet',frames:'frame',cushions:'cushion',flower_vases:'flower_vase',
  ladders:'ladder',lamps:'lamp',light_strings:'light_string',music_players:'music_player',rugs:'rug',shelves:'shelf',
  tables:'table',vases:'vase',wallpapers:'wallpaper',windows:'window'}));
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
function valid(row){
  return row && typeof row.id==='string' && /^limited:[a-z0-9_-]+:[a-z0-9_-]+$/.test(row.id) && row.id.length<=160 &&
    typeof row.title==='string' && row.title.trim().length>0 && row.title.length<=80 && slots.has(row.category) &&
    slots.get(row.category)===row.slot && /^[a-f0-9]{64}$/.test(row.sha256) &&
    [row.width,row.height].every(n=>Number.isInteger(n)&&n>0&&n<=4096) &&
    Array.isArray(row.bounds)&&row.bounds.length===4&&row.bounds.every(Number.isInteger)&&row.bounds[0]>=0&&row.bounds[1]>=0&&
    row.bounds[0]<row.bounds[2]&&row.bounds[1]<row.bounds[3]&&row.bounds[2]<=row.width&&row.bounds[3]<=row.height;
}
export async function POST(request){
  const auth=await requireAdmin();if(auth.error)return auth.error;
  if(request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'invalid_origin'},403);
  try{
    const body=await request.text();if(body.length>64000)return reply({error:'too_large'},413);
    const rows=JSON.parse(body);
    if(!Array.isArray(rows)||!rows.length||rows.length>100||!rows.every(valid)||new Set(rows.map(r=>r.id)).size!==rows.length)
      return reply({error:'invalid_manifest'},400);
    const db=createAdminClient();
    const {data:revision,error}=await db.from('app_config').select('value').eq('key','app_major_update_content_revision').single();
    if(error||!revision?.value)return reply({error:'catalog_unavailable'},503);
    const {data:known,error:lookup}=await db.from('catalog_items').select('stable_id,asset,metadata,title,category').in('stable_id',rows.map(r=>r.id));
    if(lookup)return reply({error:'catalog_unavailable'},503);
    const fresh=[];
    for(const row of rows){
      const old=known.find(item=>item.stable_id===row.id);
      if(old){
        if(old.asset?.sha256!==row.sha256||old.category!==row.category||old.metadata?.slot!==row.slot||old.title!==row.title||
          old.asset.width!==row.width||old.asset.height!==row.height||JSON.stringify(old.asset.bounds)!==JSON.stringify(row.bounds))
          return reply({error:'item_id_conflict',itemId:row.id},409);
        continue;
      }
      // Verify the same immutable public object that installed clients restore.
      const url='https://media.novameapp.com/burrow/limited-shop/'+row.sha256+'.webp';
      const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
      const size=Number(response.headers.get('content-length'));
      if(!response.ok||!Number.isSafeInteger(size)||size<=0||size>8*1024*1024){
        await response.body?.cancel();
        return reply({error:'archive_missing_or_too_large',itemId:row.id},400);
      }
      const bytes=Buffer.from(await response.arrayBuffer());
      if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||createHash('sha256').update(bytes).digest('hex')!==row.sha256)
        return reply({error:'archive_mismatch',itemId:row.id},400);
      fresh.push({stable_id:row.id,title:row.title,category:row.category,metadata:{slot:row.slot},
        asset:{renderer:'limited-webp',sha256:row.sha256,width:row.width,height:row.height,bounds:row.bounds},
        item_type:'decor',price:100,plus_only:false,tradable:true,tags:['burrow','limited_shop'],revision_id:revision.value,is_placeholder:false,status:'active'});
    }
    if(fresh.length){
      const {error:insert}=await db.from('catalog_items').insert(fresh);
      if(insert)return reply({error:insert.code==='23505'?'item_id_conflict':'import_failed'},insert.code==='23505'?409:503);
    }
    return reply({imported:fresh.length});
  }catch(error){return reply({error:error instanceof SyntaxError?'invalid_manifest':'archive_unavailable'},error instanceof SyntaxError?400:503);}
}
