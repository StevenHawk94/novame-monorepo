const limited = id => typeof id === 'string' && id.startsWith('limited:')
export const limitedShopClient = request => request?.headers?.get?.('x-burrow-limited-shop') === '1'
const plushieClient = request => limitedShopClient(request) && request?.headers?.get?.('x-burrow-limited-shop-art') === '2'
export const limitedShopItem = limited
export const limitedShopItemSupported = (id, request) =>
  !limited(id) || (limitedShopClient(request) && (!id.endsWith(':couple_doll') || plushieClient(request)))

export async function projectLimitedShop(db, snapshot, request, events, rawCatalog) {
  if (!snapshot || snapshot.error) return snapshot
  if (!plushieClient(request)) {
    const supported = id => limitedShopItemSupported(id,request)
    const result = {...snapshot}
    if (result.partnerGiftItemIds?.some(id=>!supported(id)))
      result.partnerGiftItemIds = result.partnerGiftItemIds.filter(supported)
    for (const field of ['catalog','giftCatalog','inventory','loadouts','gifts']) {
      if (snapshot[field]?.some(row => !supported(row.stable_id ?? row.item_id)))
        result[field] = snapshot[field].filter(row => supported(row.stable_id ?? row.item_id))
    }
    if (result.gifts !== snapshot.gifts && result.unread?.gifts != null)
      result.unread = {...result.unread,gifts:Math.max(0,result.unread.gifts-snapshot.gifts.length+result.gifts.length)}
    if (!limitedShopClient(request)) {
      delete result.limitedShopEvents
      return result
    }
    snapshot = result
    events = events.map(event=>({...event,items:event.items.filter(supported)})).filter(event=>event.items.length)
  }
  // Preserve the same authorized room, inventory and gift references after expiry.
  const ids = new Set([...events.flatMap(event=>event.items), ...['loadouts','inventory','gifts'].flatMap(
    field=>(snapshot[field]??[]).map(row=>row.item_id).filter(limited))])
  const catalog = [...snapshot.catalog.filter(row=>!limited(row.stable_id))]
  for (const item of rawCatalog) {
    if (ids.delete(item.stable_id) && (item.status == null || item.status === 'active')) catalog.push(item)
  }
  const requested = [...ids]
  for (let offset=0; offset<requested.length; offset+=100) {
    const {data,error} = await db.from('catalog_items').select('*').in('stable_id',requested.slice(offset,offset+100))
    if (error) throw error
    catalog.push(...data)
  }
  return {...snapshot,catalog,limitedShopEvents:events}
}
