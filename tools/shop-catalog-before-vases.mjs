import fs from 'node:fs';

// Historical migration tests run against the last supported pre-Vases
// publication shape. Keep every pre-existing capability and product.
export function shopCatalogBeforeVases() {
  const publication = JSON.parse(fs.readFileSync('catalog/generated/shop-catalog-release.json'));
  const release = 'aae1f07fed6add8e412959958fb37fef6ebfe57e07754a2a503a6c25338628ec';
  const removed = new Set(publication.products.filter(p => p.category === 'flower_vases').map(p => p.id));
  const previous = JSON.parse(fs.readFileSync('tools/fixtures/plushie-square-manifest.json')).products;
  const index = JSON.parse(fs.readFileSync('tools/fixtures/plushie-square-index.json')).products;
  const windows = new Map(previous.filter(p=>p.category==='windows').map(p=>[p.id,p]));
  for(const p of publication.products)if(p.category==='windows'&&!windows.has(p.id))removed.add(p.id);
  const movedLights = previous.filter(p => p.category === 'light_strings' && ['Christmas Bauble','Gingerbread Man'].includes(p.title));
  const radios = previous.filter(p => p.category === 'music_players');
  const historicalProducts = new Map([...windows, ...radios.map(p => [p.id,p]), ...movedLights.map(p => [p.id,p])]);
  function previousProduct(p) {
    const old=historicalProducts.get(p.id);
    if(old)return {...p,title:old.title,status:old.status,seed:old.seed,
      asset:{...old.asset,productId:old.id,bundledArtHash:index[old.id].artHash},metadata:{...old.metadata,catalogManaged:true}};
    return p.category==='dresser_plants'&&p.id.startsWith('burrow_kettle_')?{...p,status:'active'}:p;
  }
  return {
    ...publication,
    release,
    categories: publication.categories.filter(category => category !== 'flower_vases'),
    treasureCategories: publication.treasureCategories.map(category => category === 'flower_vases' ? 'vases' : category),
    products: publication.products.filter(p => !removed.has(p.id)).map(previousProduct),
    clients: Object.fromEntries(Object.entries(publication.clients).filter(([,ids]) => !ids.some(id => removed.has(id)))),
  };
}
