const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { sharp } = require('../apps/mobile/plugins/branding-assets.cjs');
const { load } = require('./lifecycle-test-utils.cjs');
const tones = require('../apps/mobile/src/lib/plushie-skin-tones.json');

const maskDir = path.join(__dirname, '../apps/mobile/assets/plushie-skin-masks');
const manifest = require('../catalog/burrow-shop-products.json');
const dolls = manifest.products.filter(item => item.category === 'couple_dolls' && (item.status === 'active' || item.id === 'placeholder_couple_dolls_01'));
const file = '26_Gym_Bro.webp';
const assets = Object.fromEntries(dolls.map(item=>{
  const name=path.basename(item.art.file);
  return [`../../../assets/plushie-skin-masks/${name}`,name];
}));
const { PLUSHIE_DEFAULT_LAYER_TONE, PLUSHIE_SKIN_MASKS } = load('apps/mobile/src/lib/generated/plushie-skin-masks.ts', assets);
const gymId='burrow_art_couple_dolls_14';
const gymMask=PLUSHIE_SKIN_MASKS[gymId];
const art={source:1,width:512,height:768,bounds:[128,271,379,710],photoBounds:[167,339,344,500]};
test('the picker uses the seven reference swatches in order', () => {
  assert.deepEqual(tones,['#F7D1B1','#EFBD95','#E2A674','#D68A4A','#C87A3E','#9E572A','#5B3117']);
});

test('all current costumes and historical Pink Bunny have exactly one local skin mask; no tint enters the photo opening', async () => {
  assert.equal(dolls.length,45);
  assert.deepEqual(Object.keys(PLUSHIE_SKIN_MASKS).sort(), dolls.map(p=>p.id).sort());
  assert.deepEqual(fs.readdirSync(maskDir).filter(name=>name.endsWith('.webp')).sort(),Object.values(assets).sort());
  for (const item of dolls) {
    const entry=PLUSHIE_SKIN_MASKS[item.id], file=path.join(maskDir,entry.source);
    const {data,info}=await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const base=fs.readFileSync(path.join(__dirname,'../apps/mobile/assets',item.art.file));
    const source=await sharp(base).ensureAlpha().raw().toBuffer();
    assert.equal(entry.revision,createHash('sha256').update(base).update(fs.readFileSync(file)).digest('hex').slice(0,14));
    const [left,top]=entry.origin;
    assert.ok(fs.statSync(file).size < 50_000);
    assert.ok(left+info.width<=512&&top+info.height<=768);
    let covered=0;
    for (let y=0;y<info.height;y++) for(let x=0;x<info.width;x++){
      const offset=(y*info.width+x)*4, weight=data[offset+3];
      if(!weight)continue;
      assert.ok(weight<=source[((y+top)*512+x+left)*4+3],item.title);
      assert.deepEqual([...data.subarray(offset,offset+3)],[255,255,255],item.title);
      covered++;
    }
    assert.equal(entry.exposed,covered>0,item.title);
    assert.equal(entry.exposed,item.title!=='Retro Racer');
  }
});

test('Gym Bro covers the previous highlights at the clothing junctions but leaves the jersey trim', async () => {
  const {data,info}=await sharp(path.join(maskDir,file)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const [left,top]=gymMask.origin;
  const coverage=(x,y)=>data[((y-top)*info.width+x-left)*4+3]??0;
  for (const [x,y] of [[145,430],[365,430],[254,510],[171,525],[340,525],[180,589],[330,589]]) assert.ok(coverage(x,y)>230);
  for (const [x,y] of [[254,425],[255,552],[226,544],[285,545],[250,571],[161,562],[342,560],[210,520]]) assert.equal(coverage(x,y),0);
  for (const [x,y] of [[255,517],[262,516],[263,516],[207,576],[300,582],[174,551],[161,433]]) assert.ok(coverage(x,y)>0,`untreated seam at ${x},${y}`);
});

test('the redrawn Cheerleader and Pink Bunny separate exposed skin from pale trim', async () => {
  for (const [id,tinted,cloth] of [
    ['burrow_art_couple_dolls_06',[[153,434],[350,440],[187,616],[323,617]],[[197,640],[256,552]]],
    ['placeholder_couple_dolls_01',[[154,579],[351,589]],[[359,567],[260,587]]],
  ]) {
    const mask=PLUSHIE_SKIN_MASKS[id];
    const {data,info}=await sharp(path.join(maskDir,mask.source)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const coverage=(x,y)=>{
      const u=x-mask.origin[0],v=y-mask.origin[1];
      return u>=0&&u<info.width&&v>=0&&v<info.height?data[(v*info.width+u)*4+3]:0;
    };
    for (const [x,y] of tinted) assert.ok(coverage(x,y)>220,`${id} missing exposed skin at ${x},${y}`);
    for (const [x,y] of cloth) assert.equal(coverage(x,y),0,`${id} cloth tinted at ${x},${y}`);
  }
});

function costumeFixture(sourceUri = id => `file:///fixture-assets/${id}.webp`) {
  const writes = new Map(), events = [], decoded = [], draws = [];
  let encodes=0;
  const imports = {
    'expo-asset': { Asset: { fromModule(id) {
      const uri = sourceUri(id);
      return { uri, downloadAsync: async () => {
        if (uri.includes('unstable_path=')) throw Error('Metro asset HTTP 404');
        return { localUri: uri };
      } };
    } } },
    'expo-crypto':{randomUUID:()=>String(events.length)},
    'expo-file-system':{File:class {constructor(uri){this.uri=uri;}get size(){return writes.get(this.uri)?.length??0;}}},
    'expo-file-system/legacy': {
      cacheDirectory:'file:///fixture/', EncodingType:{Base64:'base64'},
      getInfoAsync:async uri=>({exists:writes.has(uri),size:writes.get(uri)?.length??0,isDirectory:false}),
      makeDirectoryAsync:async()=>{},
      writeAsStringAsync:async (uri,bytes)=>{writes.set(uri,bytes);events.push('write');},
      moveAsync:async ({from,to})=>{writes.set(to,writes.get(from));writes.delete(from);events.push('publish');},
      deleteAsync:async uri=>{writes.delete(uri);},
    },
    './plushie-skin-tones.json':tones,
    './generated/plushie-skin-masks':{PLUSHIE_DEFAULT_LAYER_TONE},
    './metro-asset-uri': load('apps/mobile/src/lib/metro-asset-uri.ts', {}, { URL, URLSearchParams }),
    './ui-idle':{yieldToUi:async()=>{}},
    '@shopify/react-native-skia': {
      TileMode:{Clamp:0,Decal:3},FilterMode:{Nearest:0},MipmapMode:{None:0},BlendMode:{Src:1},
      Skia:{
        RuntimeEffect:{Make:()=>({makeShaderWithChildren:(uniforms)=>{events.push([...uniforms]);return {dispose(){}};}})},
        Data:{fromURI:async uri=>{decoded.push(uri);return {dispose(){}};}},
        Image:{MakeImageFromEncoded:()=>({width:()=>248,height:()=>201,makeShaderOptions:()=>({}),dispose(){}})},
        Surface:{Make:()=>({getCanvas:()=>({drawRect(rect,paint){draws.push([rect,paint.mode]);}}),makeImageSnapshot:()=>({encodeToBase64:()=>{encodes++;return 'bytes';},dispose(){}}),dispose(){}})},
        XYWHRect:(...rect)=>rect,Paint:()=>({setShader(){},setBlendMode(mode){this.mode=mode;},dispose(){}}),
      },
    },
  };
  const start=()=>load('apps/mobile/src/lib/plushie-costume.ts',imports);
  return { start, writes, events, decoded, draws, get encodes(){return encodes;} };
}

test('skin tone rendering replaces just the cropped mask after drawing the untouched body', async () => {
  const { start, draws } = costumeFixture();
  const render = await start().plushieCostumeRenderer(art, gymMask);
  render(tones[0]).dispose();
  assert.deepEqual(draws, [[[0,0,art.width,art.height],1],[[...gymMask.origin,248,201],1]]);
});

test('Metro Plushie composition normalizes both the HD body and the local skin mask before fetching bytes', async () => {
  const root = 'http://device-host:8081';
  const files = {
    1: 'assets/burrow-webp/room decoration/plushie/hd/26_Gym_Bro.webp',
    [gymMask.source]: 'assets/plushie-skin-masks/26_Gym_Bro.webp',
  };
  const fixture = costumeFixture(id => {
    const { dir, base } = path.posix.parse(files[id]);
    const directory = encodeURIComponent(encodeURIComponent('./' + dir));
    return `${root}/assets/?unstable_path=${directory}/${base}?platform=ios&hash=fixture`;
  });
  const { preparePlushieCostume } = fixture.start();
  const result = await preparePlushieCostume(art, gymMask, 6);
  assert.equal(fixture.writes.get(result), 'bytes');
  assert.deepEqual(fixture.decoded, Object.values(files).map(file =>
    `${root}/assets/${encodeURI(file)}?platform=ios&hash=fixture`));
});

test('one on-device composition serves concurrent readers and disk hits survive module restart', async () => {
  const { start, writes, events, decoded } = costumeFixture();
  const {preparePlushieCostume: prepare,cachedPlushieCostume}=start();
  const first=prepare(art,gymMask,6),second=prepare(art,gymMask,6);
  assert.equal(first,second);
  const ready=await first;
  assert.deepEqual(events.map(event=>Array.isArray(event)?Array.from(event):event),[[(91-246)/255,(49-190)/255,(23-144)/255,...gymMask.origin],'write','publish']);
  assert.match(ready,/plushie-costume-v2\//);
  assert.deepEqual(decoded, ['file:///fixture-assets/1.webp', `file:///fixture-assets/${gymMask.source}.webp`]);
  assert.equal(start().cachedPlushieCostume(gymMask,6),ready);
  assert.equal(await start().preparePlushieCostume(art,gymMask,6),ready);
  assert.equal(events.length,3);
  writes.delete(ready);
  assert.equal(cachedPlushieCostume(gymMask,6),undefined);
  assert.equal(await start().preparePlushieCostume(art,gymMask,6),ready);
  assert.equal(events.length,6);
  await assert.rejects(prepare(art,gymMask,10),/invalid_costume_tone/);
});

test('the saved choice is immediately published only to the current owner', () => {
  const listeners = new Set(), values = new Map();
  const storage = {
    getString: key => values.get(key),
    set(key, value) { values.set(key, value); for (const listener of listeners) listener(key); },
    remove(key) { values.delete(key); for (const listener of listeners) listener(key); },
    addOnValueChangedListener(fn) { listeners.add(fn); return { remove: () => listeners.delete(fn) }; },
  };
  let actor = 'owner';
  const subscriptions = [];
  const { plushieSkinEnabled, usePlushieSkinTone, setPlushieSkinTone } = load('apps/mobile/src/lib/plushie-appearance.ts', {
    './plushie-skin-tones.json': tones, './storage': { storage },
    './generated/plushie-skin-masks': {PLUSHIE_SKIN_MASKS},
    './session-lifecycle': {sessionUserId:()=>actor},
    '@/shared/storage/keys': { kGymBroSkinTone: { name: 'legacy-tone' }, kPlushieSkinTones:{name:'costume-tones'},
      kPlushieOwnerSkinTone:{keyFor:id=>'v3:'+id},kPlushieSkinTone:{name:'account-tone'} },
    'react-native': { Platform:{OS:'ios'},TurboModuleRegistry:{get:()=>({})} },
    react: { useCallback: fn => fn, useSyncExternalStore: (subscribe, snapshot) => {
      const state = { value: snapshot(), stop: subscribe(() => { state.value = snapshot(); }) };
      subscriptions.push(state);
      return state.value;
    } },
  });
  const id = 'burrow_art_couple_dolls_14';
  assert.equal(plushieSkinEnabled('owner', id), true);
  assert.equal(plushieSkinEnabled('owner', 'different-sku'), false);
  assert.equal(plushieSkinEnabled(undefined, id), false);
  assert.equal(usePlushieSkinTone('owner'), null);
  assert.equal(usePlushieSkinTone('other'), null);
  storage.set('legacy-tone', JSON.stringify({ownerId:'owner',tone:8}));
  assert.equal(subscriptions[0].value, 6);
  assert.equal(subscriptions[1].value, null);
  const otherToy = dolls[0].id;
  storage.set('costume-tones', JSON.stringify({ownerId:'owner',tones:{[id]:2,[otherToy]:4}}));
  assert.equal(subscriptions[0].value, 4);
  assert.equal(usePlushieSkinTone('owner'), 4);
  storage.set('account-tone',JSON.stringify({ownerId:'owner',tone:5}));
  assert.equal(subscriptions[0].value,5);
  assert.equal(subscriptions[1].value,null);
  setPlushieSkinTone('owner', 3);
  assert.equal(subscriptions[0].value, 3);
  assert.equal(subscriptions[1].value, null);
  assert.equal(subscriptions[2].value, 3);
  assert.equal(JSON.parse(values.get('v3:owner')), 3);
  setPlushieSkinTone('other', 1);
  assert.equal(subscriptions[1].value, null);
  actor = 'other';
  setPlushieSkinTone('other', 1);
  setPlushieSkinTone('owner', null);
  assert.equal(usePlushieSkinTone('owner'), 3);
  assert.equal(usePlushieSkinTone('other'), 1);
  actor = 'owner';
  setPlushieSkinTone('owner', 10);
  assert.equal(subscriptions[0].value, 3);
  setPlushieSkinTone('owner', null);
  assert.equal(subscriptions[0].value, null);
  assert.equal(subscriptions[2].value, null);
  assert.equal(usePlushieSkinTone('owner'), null);
  assert.equal(usePlushieSkinTone('other'), 1);
  for (const state of subscriptions) state.stop();
  assert.equal(listeners.size, 0);
});

test('interactive tone changes reuse the decoded layers and return a drawable without encoding or writing a PNG',async()=>{
  const fixture=costumeFixture();
  const {plushieCostumeRenderer}=fixture.start();
  const render=await plushieCostumeRenderer(art,gymMask);
  for(const tone of [0,6,2,0]){
    const image=render(tones[tone]);
    assert.equal(typeof image.encodeToBase64,'function');
    image.dispose();
  }
  assert.equal(fixture.decoded.length,2);
  assert.equal(fixture.writes.size,0);
  assert.equal(fixture.encodes,0);
  assert.equal(await plushieCostumeRenderer(art,gymMask),render);
});

test('reopening a saved shade uses the file immediately and only the picker starts live rendering', async () => {
  const {hooks,flush}=require('./lifecycle-test-utils.cjs');
  let h=hooks(), renders=0;
  const api=load('apps/mobile/src/lib/plushie-appearance.ts',{
    react:new Proxy({},{get:(_,key)=>h.react[key]}),'react-native':{},
    './plushie-skin-tones.json':tones,'./generated/plushie-skin-masks':{PLUSHIE_SKIN_MASKS},
    './session-lifecycle':{},'./storage':{},'@/shared/storage/keys':{},
    './prepared-burrow-images':{prepareBurrowImage:async()=>{}},
    './plushie-costume':{cachedPlushieCostume:(_,tone)=>'file:///shade-'+tone+'.png',
      plushieCostumeRenderer:async()=>color=>{renders++;return {color};}},
  });
  function draw(editing,tone=3){
    return h.settle(()=>{
      const live=api.useLivePlushieCostume(art,gymId,tone,true,editing);
      const costume=api.usePlushieAppearance(art,'me',gymId,tone,false,!editing||!live);
      return {live,costume};
    });
  }
  for(let i=0;i<3;i++){
    const first=draw(false);
    assert.equal(first.costume.source.uri,'file:///shade-3.png');
    await flush();assert.equal(draw(false).live,undefined);assert.equal(renders,0);
    h.unmount();h=hooks();
  }
  const cached=draw(false);draw(true);await flush();
  assert.equal(draw(true).live.revision,cached.costume.costumeRevision);
  const changed=draw(true,5);
  assert.equal(changed.live.image.color,tones[5]);
  const saved=draw(false,5);assert.equal(saved.costume.costumeRevision,changed.live.revision);
  h.unmount();
});

test('limited outfits with equivalent regenerated metadata keep one live renderer throughout editing',async()=>{
  const {hooks,flush}=require('./lifecycle-test-utils.cjs');
  const h=hooks();
  let loads=0,draws=0;
  const api=load('apps/mobile/src/lib/plushie-appearance.ts',{
    react:h.react,'react-native':{},'./plushie-skin-tones.json':tones,'./generated/plushie-skin-masks':{},
    './session-lifecycle':{},'./storage':{},'@/shared/storage/keys':{},
    './limited-shop-bundles/holiday-plushie-art':{holidayPlushieMask:()=>({...gymMask})},
    './plushie-costume':{plushieCostumeRenderer:async()=>{loads++;return color=>{draws++;return {color};};}},
  });
  const render=tone=>h.settle(()=>api.useLivePlushieCostume({...art},'limited:test',tone,true,true));
  render(null);await flush();
  for(const tone of [0,3,6,3,3]){
    assert.equal(render(tone).image.color,tones[tone]);
    await flush();
  }
  assert.equal(loads,1);assert.equal(draws,4);
  assert.equal(render(null),undefined);
  h.unmount();
});
