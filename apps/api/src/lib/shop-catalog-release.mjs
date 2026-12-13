import bundled from '../../../../packages/domain/src/generated/shop-catalog-release.json'

const categories = new Set(bundled.categories)
const capabilitySets = new Map(Object.entries(bundled.clients).map(([release, ids]) => [release, new Set(ids)]))
export function shopClientRelease(request) {
  const value = request?.headers?.get?.('x-burrow-catalog')
  return capabilitySets.has(value) ? value : bundled.legacyRelease
}
export function shopItemSupported(id, request) {
  return !!bundled.products[id] && capabilitySets.get(shopClientRelease(request)).has(id)
}
export function shopClientCanUseLegacy(request) {
  const legacy=capabilitySets.get(bundled.legacyRelease)
  return [...capabilitySets.get(shopClientRelease(request))].every(id=>legacy.has(id))
}
export function shopCatalogForClient(catalog, request) {
  const supported = capabilitySets.get(shopClientRelease(request))
  return (catalog ?? []).filter(item => !categories.has(item.category) || supported.has(item.stable_id))
}

// A retained room item needs render metadata even in older mobile builds.
const historicalBunny = 'placeholder_couple_dolls_01'

export async function projectShopCatalog(db, snapshot, request) {
  if (!snapshot || snapshot.error) return snapshot
  const catalog = shopCatalogForClient(snapshot.catalog, request)
  const ids = new Set(catalog.map(item => item.stable_id))
  const references = new Set([
    ...(snapshot.inventory ?? []).map(row => row.item_id),
    ...(snapshot.loadouts ?? []).map(row => row.item_id),
    ...(snapshot.gifts ?? []).map(row => row.item_id),
    snapshot.adventureResult?.metadata?.treasureSnapshot?.stable_id,
    snapshot.adventureResult?.reward_item_id,
  ].filter(id => id && !ids.has(id) && shopItemSupported(id, request)))
  const missing = [...references]
  for (let at = 0; at < missing.length; at += 100) {
    const {data, error} = await db.from('catalog_items').select('*').in('stable_id', missing.slice(at, at + 100))
    if (error) throw error
    for (const item of data ?? []) {
      if (item.status === 'active') catalog.push(item)
      else if (item.stable_id === historicalBunny && item.status === 'retired' &&
        snapshot.inventory?.some(row => row.item_id === historicalBunny &&
          (row.owner_id === snapshot.profile?.id || row.owner_id === snapshot.partner?.id))) {
        // Active *for display* in these room snapshots. Null price excludes it
        // from shop shelves. Ownership and room placement stay owner-scoped.
        catalog.push({...item, status: 'active', price: null, tradable: false,
          metadata: {...item.metadata, starter: false}})
      }
    }
  }
  const projected = {...snapshot, catalog, shopCatalogRelease: bundled.release}
  // Old clients receive the same flower product and cannot render a new vase.
  // Defer any vase gift until the receiving bundle can open its artwork.
  const supported = capabilitySets.get(shopClientRelease(request))
  const hiddenVase = id => bundled.products[id]?.category === 'flower_vases' && !supported.has(id)
  for (const field of ['loadouts','inventory','gifts']) {
    if (snapshot[field]?.some(row => hiddenVase(row.item_id))) {
      projected[field] = snapshot[field].filter(row => !hiddenVase(row.item_id))
    }
  }
  if (snapshot.giftCatalog?.some(item => hiddenVase(item.stable_id)))
    projected.giftCatalog = snapshot.giftCatalog.filter(item => !hiddenVase(item.stable_id))
  if (projected.gifts !== snapshot.gifts && snapshot.unread?.gifts != null)
    projected.unread = {...snapshot.unread,
      gifts:Math.max(0, snapshot.unread.gifts - (snapshot.gifts.length - projected.gifts.length))}
  return projected
}
export const LEGACY_SHOP_RELEASE = bundled.legacyRelease
