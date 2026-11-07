/** Only supplement IDs already authorized by the pair-scoped bootstrap. Keep
 * retired gift metadata separate, never re-list retired products for purchase. */
export async function readShopGiftCatalog(db,snapshot,signal) {
  const listed=new Set((snapshot.catalog??[]).map(item=>item.stable_id));
  const ids=[...new Set((snapshot.gifts??[]).filter(gift=>gift.sender_id===snapshot.partner?.id)
    .map(gift=>gift.item_id).filter(id=>!listed.has(id)))];
  const items=[];
  for(let cursor=0;cursor<ids.length;cursor+=100){
    let query=db.from('catalog_items').select('*').in('stable_id',ids.slice(cursor,cursor+100));
    if(typeof query.abortSignal==='function')query=query.abortSignal(signal);
    const value=await query;if(value.error)throw value.error;items.push(...(value.data??[]));
  }
  return items;
}

/** Availability is presentation, not purchasing authorization. Scope to this
 * authenticated pair; never expose other senders' pending gift metadata. */
export async function readPartnerShopGiftItems(db,snapshot,userId,signal){
  if(!snapshot.partner?.id||!snapshot.pairVersion)return [];
  let query=db.from('gifts').select('item_id').eq('sender_id',userId)
    .eq('recipient_id',snapshot.partner.id).eq('pair_version',snapshot.pairVersion).eq('status','pending').limit(1000);
  if(typeof query.abortSignal==='function')query=query.abortSignal(signal);
  const value=await query;if(value.error)throw value.error;
  return [...new Set((value.data??[]).map(row=>row.item_id))];
}
