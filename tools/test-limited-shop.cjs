const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {load}=require('./lifecycle-test-utils.cjs');
const {limitedShopClock}=load('apps/mobile/src/lib/limited-shop-clock.ts');
const {prune}=require('../apps/mobile/scripts/prune-limited-shop.cjs');
const manifest=require('../catalog/holiday-limited-2026-red-gold-gingerbread.json');
const artwork=manifest.flatMap(row=>row.skinMask?[row,row.skinMask]:[row]);

test('star visibility and timers transition at local noon, including the next theme or a gap',()=>{
  const dates=['2026-11-28T20:00:00Z','2027-01-04T20:00:00Z','2027-02-01T20:00:00Z'];
  const events=dates.slice(0,2).map((startsAt,id)=>({id,startsAt,endsAt:dates[id+1],items:[]}));
  const [start,end]=dates.map(Date.parse);
  assert.equal(limitedShopClock(events,start-1).event,undefined);
  assert.equal(limitedShopClock(events,start-1).delay,1);
  assert.equal(limitedShopClock(events,start).event.id,0);
  assert.equal(limitedShopClock(events,end-1).countdown,'1m');
  assert.equal(limitedShopClock(events,end-1).delay,1);
  assert.equal(limitedShopClock(events,end).event.id,1);
  assert.equal(limitedShopClock(events.slice(0,1),end).event,undefined);
});
test('bootstrap restores owned, equipped and waiting gifts after expiry; legacy users cannot receive an unrenderable row',async()=>{
  const {projectLimitedShop}=await import('../apps/api/src/lib/limited-shop.mjs');
  const rows=manifest.map(p=>({stable_id:p.id,status:'active'}));
  const dto={catalog:[],inventory:[{item_id:rows[0].stable_id}],gifts:[{item_id:rows[1].stable_id}],loadouts:[{item_id:rows[2].stable_id}],unread:{gifts:1}};
  const db={from:()=>({select:()=>({in:(_,ids)=>({data:rows.filter(r=>ids.includes(r.stable_id))})})})};
  const modern={headers:{get:()=> '1'}};
  const current=await projectLimitedShop(db,dto,modern,[],rows.slice(0,1));
  assert.equal(current.catalog.length,3);
  const legacy=await projectLimitedShop(db,current,{},[],[]);
  assert.equal(legacy.catalog.length+legacy.inventory.length+legacy.loadouts.length+legacy.gifts.length,0);
  assert.equal(legacy.limitedShopEvents,undefined);
  assert.equal(legacy.unread.gifts,0);
});

test('clients without the limited Plushie renderer receive the other offers and omit Plushie references',async()=>{
  const {projectLimitedShop,limitedShopItemSupported}=await import('../apps/api/src/lib/limited-shop.mjs');
  const old={headers:new Headers({'x-burrow-limited-shop':'1'})};
  const current={headers:new Headers({'x-burrow-limited-shop':'1','x-burrow-limited-shop-art':'2'})};
  const rows=manifest.map(p=>({stable_id:p.id,status:'active'}));
  const plushie=manifest.find(p=>p.category==='couple_dolls').id;
  const events=[{id:'holiday-2026',items:rows.map(r=>r.stable_id)}];
  const snapshot={catalog:rows,gifts:[{item_id:plushie}],unread:{gifts:1}};
  assert.equal(limitedShopItemSupported(plushie,old),false);
  assert.equal(limitedShopItemSupported(plushie,current),true);
  const fallback=await projectLimitedShop({},snapshot,old,events,rows);
  assert.equal(fallback.limitedShopEvents[0].items.length,28);
  assert.equal(fallback.catalog.length,28);
  assert.equal(fallback.unread.gifts,0);
  const complete=await projectLimitedShop({},snapshot,current,events,rows);
  assert.equal(complete.catalog.length,30);
  assert.equal(complete.unread.gifts,1);
});

test('Admin imports archived products atomically and preserves their permanent IDs',async()=>{
  const row=manifest[0];
  const art=fs.readFileSync(path.join('apps/mobile/assets/burrow-webp/holiday-limited-shop',row.file));
  const saved=[];
  let bytes=Buffer.from('bad');
  const {POST}=load('apps/admin/src/app/api/admin/shop-events/products/route.js',{
    'node:crypto':require('node:crypto'),
    'next/server':{NextResponse:{json:(body,{status})=>({body,status})}},
    '@/lib/auth/require-admin':{requireAdmin:async()=>({})},
    '@/lib/supabase/admin':{createAdminClient:()=>({from:table=>table==='app_config'
      ?{select:()=>({eq:()=>({single:async()=>({data:{value:'qa'}})})})}
      :{select:()=>({in:async()=>({data:saved})}),insert:async items=>{saved.push(...items);return {};}}})},
  },{URL,Buffer,AbortSignal,fetch:async url=>{
    assert.equal(url,'https://media.novameapp.com/burrow/limited-shop/'+row.sha256+'.webp');
    return new Response(bytes,{headers:{'content-length':String(bytes.length)}});
  }});
  const post=product=>POST(new Request('https://admin.test/products',{method:'POST',headers:{origin:'https://admin.test'},body:JSON.stringify([product])}));
  assert.equal((await post(row)).body.error,'archive_mismatch');
  assert.equal(saved.length,0);
  bytes=art;
  assert.equal((await post(row)).body.imported,1);
  assert.equal((await post(row)).body.imported,0);
  assert.equal((await post({...row,title:'Different product'})).status,409);
  assert.equal(saved.length,1);
});
test('next release removes every static require only after all 32 archived files pass byte verification',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'burrow-event-prune-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file='src/lib/limited-shop-bundles/holiday-2026.ts';
  fs.mkdirSync(path.join(root,path.dirname(file)),{recursive:true});
  fs.copyFileSync(path.join('apps/mobile',file),path.join(root,file));
  const read=()=>fs.readFileSync(path.join(root,file),'utf8');
  const initial=read();
  assert.match(initial,/holidayShopBanner[^\n]+require\([^\n]+Christmas-Banner\.webp/);
  await prune(root,Date.parse('2027-01-04T23:59:59Z'),()=>assert.fail('still active in UTC−12'));
  assert.equal(read(),initial);
  const now=Date.parse('2027-01-05T00:00:00Z');
  await assert.rejects(prune(root,now,async()=>new Response('wrong bytes')),/Cannot verify/);
  assert.equal(read(),initial);
  const requested=[];
  await prune(root,now,async url=>{
    const row=artwork.find(p=>url.endsWith('/'+p.sha256+'.webp'));assert.ok(row);requested.push(row.sha256);
    return new Response(fs.readFileSync(path.join('apps/mobile/assets/burrow-webp/holiday-limited-shop',row.file)));
  });
  assert.equal(new Set(requested).size,32);assert.doesNotMatch(read(),/require\(/);
  assert.match(read(),/holidayShopBanner: ImageSource \| undefined = undefined/);
});

test('Holiday Limited uses two complete 100-coin collections with content-bound art and geometry',()=>{
  const {createHash}=require('node:crypto');
  const details=require('../apps/mobile/src/lib/limited-shop-bundles/holiday-2026-plushies.json');
  const bundle=fs.readFileSync('apps/mobile/src/lib/limited-shop-bundles/holiday-2026.ts','utf8');
  const archived=artwork.map(row=>row.sha256);
  assert.equal(new Set(archived).size,32);
  for(const row of artwork){
    const bytes=fs.readFileSync(path.join('apps/mobile/assets/burrow-webp/holiday-limited-shop',row.file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256);
    assert.ok(bundle.includes(row.sha256));
  }
  assert.equal(manifest.length,30);
  const free=manifest.slice(0,15),plus=manifest.slice(15);
  assert.deepEqual(free.map(row=>row.slot),plus.map(row=>row.slot));
  assert.equal(new Set(free.map(row=>row.slot)).size,15);
  assert.ok(free.every(row=>row.group==='Red Gold'&&row.price===100&&!row.plusOnly));
  assert.ok(plus.every(row=>row.group==='Gingerbread'&&row.price===100&&row.plusOnly===(row.slot!=='window')));
  for(const row of manifest.filter(row=>row.category==='couple_dolls')){
    assert.equal(details[row.id].sha256,row.sha256);
    assert.deepEqual(details[row.id].photoBounds,row.photoBounds);
    assert.equal(details[row.id].mask.sha256,row.skinMask.sha256);
  }
});

test('the two moved light strings sell only through the event and retain their historical artwork',()=>{
  const products=require('../catalog/burrow-shop-products.json').products;
  const regular=products.filter(p=>p.category==='light_strings');
  assert.equal(regular.filter(p=>p.status==='active').length,23);
  for(const [title,group] of [['Christmas Bauble','Red Gold'],['Gingerbread Man','Gingerbread']]){
    const matches=regular.filter(p=>p.title===title);
    assert.equal(matches.length,1);
    assert.equal(matches[0].status,'retired');
    const originalHash=require('../catalog/approvals/retired-art-2026-12-02.json')[matches[0].id];
    assert.equal(matches[0].art,null);
    const offer=manifest.find(p=>p.category==='light_strings'&&p.group===group);
    assert.ok(offer);
    assert.equal(originalHash,offer.sha256);
  }
});

test('iOS publishes a verified limited WebP once and retries a corrupt restore after eviction', async () => {
  const row = manifest[0];
  const art = fs.readFileSync(path.join('apps/mobile/assets/burrow-webp/holiday-limited-shop', row.file));
  const url = 'https://media.novameapp.com/burrow/limited-shop/' + row.sha256 + '.webp';
  const files = new Map([['file:bundle', art]]);
  const modules = { [row.sha256]: 1 };
  let remote = Buffer.from('incomplete');
  let downloads = 0;
  class Directory {
    constructor(parent, name) { this.uri = parent + '/' + name; }
    create() {}
  }
  class File {
    constructor(parent, name) { this.uri = name ? parent.uri + '/' + name : parent; }
    get exists() { return files.has(this.uri); }
    copy(target) { files.set(target.uri, files.get(this.uri)); }
    move(target) { this.copy(target); this.delete(); this.uri = target.uri; }
    delete() { files.delete(this.uri); }
    async bytes() { return Uint8Array.from(files.get(this.uri)); }
    static async downloadFileAsync(source, target) {
      assert.equal(source, url);
      downloads++;
      files.set(target.uri, remote);
    }
  }
  const {cachedLimitedShopFile, ensureLimitedShopFile} = load('apps/mobile/src/lib/limited-shop-file-cache.ts', {
    'expo-crypto': { digest: (algorithm, bytes) => require('node:crypto').webcrypto.subtle.digest(algorithm, bytes), CryptoDigestAlgorithm: { SHA256: 'SHA-256' } },
    'expo-file-system': { Directory, File, Paths: { cache: 'cache' } },
    'react-native': { Image: { resolveAssetSource: () => ({ uri: 'file:bundle' }) } },
    './limited-shop-bundles/holiday-2026': { limitedShopBundle: modules },
  });
  const local = await ensureLimitedShopFile(url);
  assert.equal(downloads, 0);
  delete modules[row.sha256];
  assert.equal(cachedLimitedShopFile(url), local);
  files.delete(local);
  await assert.rejects(ensureLimitedShopFile(url), /checksum/);
  assert.equal(cachedLimitedShopFile(url), null);
  assert.equal([...files.keys()].some(key => key.endsWith('.part')), false);
  remote = art;
  assert.deepEqual(await Promise.all([ensureLimitedShopFile(url), ensureLimitedShopFile(url)]), [local, local]);
  assert.equal(downloads, 2);
});

test('current and cached holiday vase rows resolve to the corrected bundled bytes offline', () => {
  const ts = require('typescript');
  const vm = require('node:vm');
  const {createHash} = require('node:crypto');
  const modules = new Map();
  function importLocal(file) {
    const exports = {};
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
    }).outputText;
    vm.runInNewContext(code, {exports, require(name) {
      if (name.endsWith('.webp') || name.endsWith('.png')) {
        const index = modules.size + 1;
        modules.set(index, path.resolve(path.dirname(file), name));
        return index;
      }
      if (name.endsWith('.json')) return require(path.resolve(path.dirname(file), name));
      if (name === './generated/shop-product-art') return {};
      if (name === './limited-shop-bundles/holiday-2026') return bundle;
      throw Error(name);
    }});
    return exports;
  }
  const root = 'apps/mobile/src/lib/';
  const bundle = importLocal(root + 'limited-shop-bundles/holiday-2026.ts');
  const {burrowArtForItem} = importLocal(root + 'burrow-art-assets.ts');
  const revisions = require('../apps/mobile/src/lib/limited-shop-art-revisions.json');
  for (const vase of manifest.filter(row => row.slot === 'flower_vase')) {
    const hashes = Object.keys(revisions).filter(hash => revisions[hash] === vase.sha256);
    assert.equal(hashes.length, 2);
    for (const sha256 of [vase.sha256, ...hashes]) {
      const item = {stable_id: vase.id, category: vase.category, asset: {...vase, sha256}};
      const {source} = burrowArtForItem(item);
      assert.equal(typeof source, 'number');
      assert.equal(createHash('sha256').update(fs.readFileSync(modules.get(source))).digest('hex'), vase.sha256);
    }
  }
});
