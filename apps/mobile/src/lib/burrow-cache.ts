import { storage } from './storage';
import { kBurrowSnapshot, kBurrowWallet, kBurrowActionKeys,kBurrowNotificationIndex } from '../shared/storage/keys';
import type { MajorUpdateBootstrap } from './app-major-update-api';
import type { CoinWallet, CoinWalletState } from './coin-reward-ledger';
import { questProgress } from './quest-progress-store';
import retiredIds from './generated/retired-shop-ids.json';
const retiredItems = new Set(retiredIds);
const noticeScope=(data:MajorUpdateBootstrap)=>`${data.profile.id}:${data.partner?.id??''}:${data.pairVersion??''}`;
let lastIndex:{scope:string;attention:MajorUpdateBootstrap['attention'];affection:number;gifts:number}|undefined;
/** Tiny metadata journal BEFORE badge publication; no private body or ready /
 * entitlement flag. Large room/catalogue persistence can remain idle work. */
export function persistBurrowNotificationIndex(data:MajorUpdateBootstrap){
 if(data.pairAccessVerified!==true)return;
 const scope=noticeScope(data),affection=data.unread?.affection??0,gifts=data.unread?.gifts??0;
 if(lastIndex?.scope===scope&&lastIndex.attention===data.attention&&lastIndex.affection===affection&&lastIndex.gifts===gifts)return;
 try{
  const attention=data.attention?.scope===scope?{scope,localDate:data.attention.localDate,
    ...Object.fromEntries((['letters','games','journal','moments'] as const).map(kind=>[kind,data.attention![kind].map(row=>({
      id:row.id,at:row.at,...(row.pageId?{pageId:row.pageId}:{}),...(row.answerId?{answerId:row.answerId}:{}),
      ...(row.revision?{revision:row.revision}:{}),...(row.kind?{kind:row.kind}:{}),
    }))]))}:undefined;
  const raw=JSON.stringify({schema:1,scope,savedAt:Date.now(),attention,unread:{affection,gifts}});
  if(raw.length<=64*1024){storage.set(kBurrowNotificationIndex.name,raw);lastIndex={scope,attention:data.attention,affection,gifts};}
  else{storage.remove(kBurrowNotificationIndex.name);lastIndex=undefined;}
 }catch{/* Cache failure is not transaction failure. */}
}
function restoreNotificationIndex(data:MajorUpdateBootstrap,savedAt:number){
 try{
  const raw=storage.getString(kBurrowNotificationIndex.name);if(!raw||raw.length>64*1024)return;
  const row=JSON.parse(raw),age=Date.now()-row.savedAt;
  if(row.schema!==1||row.scope!==noticeScope(data)||!Number.isFinite(age)||age< -60_000||age>7*86400_000||row.savedAt<savedAt)return;
  if(row.attention?.scope===row.scope&&['letters','games','journal','moments'].every(k=>Array.isArray(row.attention[k])
    &&row.attention[k].length<=800&&row.attention[k].every((item:{id?:unknown;at?:unknown})=>typeof item?.id==='string'&&typeof item?.at==='string')))
    data.attention=row.attention;
  if(['affection','gifts'].every(k=>Number.isSafeInteger(row.unread?.[k])&&row.unread[k]>=0))data.unread=row.unread;
 }catch{}
}

/** Save only confirmed money synchronously, not an entire room/catalogue on
 * every receipt. A restart overlays this small journal onto the room cache. */
export function persistBurrowWallet(owner: string, wallet: CoinWallet, coinState?: CoinWalletState) {
  try { storage.set(kBurrowWallet.name, JSON.stringify({ owner, wallet, coinState })); } catch {}
}
function restoreWallet(owner: string, data: MajorUpdateBootstrap) {
  try {
    const receipt = JSON.parse(storage.getString(kBurrowWallet.name) ?? 'null');
    const wallet = receipt?.wallet;
    if (receipt?.owner === owner && Number.isSafeInteger(wallet?.balance)
      && Number.isSafeInteger(wallet?.version) && wallet.version >= 0
      && wallet.version > data.wallet.version) {
      data.wallet = wallet;
      data.coinState = receipt.coinState?.wallet?.version === wallet.version
        && receipt.coinState.wallet.balance === wallet.balance ? receipt.coinState : undefined;
    }
  } catch { /* The complete room snapshot is still usable. */ }
}

/** Personal state and the approved last-observed room-photo appearance survive
 * restart. Partner messages/journal still require fresh authorization; cached
 * room appearance never restores business access. */
export function persistBurrowSnapshot(data: MajorUpdateBootstrap, elapsedMs = 0) {
  try {
    data = questProgress.unproject(data);
    const id = data.profile.id;
    const roomPhotoScope=`${id}:${data.partner?.id??''}:${data.pairVersion??''}`;
    const keepPartner=data.pairAccessVerified===true||data.roomPhotoCacheScope===roomPhotoScope;
    const personal = { ...data, roomPhotos: data.roomPhotos.filter(photo => photo.ownerId === id
      ||keepPartner&&!!data.partner&&photo.ownerId===data.partner.id),
      memoryEntries: data.memoryEntries.filter(entry => entry.author_id === id),
      moments: data.moments.filter(event => event.actor_id === id), affectionInbox: [],affectionInboxGroups:[], gifts: [] };
    delete personal.pairAccessVerified;
    delete personal.roomPhotoCacheScope;
    storage.set(kBurrowSnapshot.name, JSON.stringify({ version: 1, owner: id, savedAt: Date.now() - Math.max(0, elapsedMs),
      roomPhotoScope:keepPartner?roomPhotoScope:undefined,data: personal }));
  } catch { /* A full device must not turn a committed command into a failure. */ }
}
// Retired-catalog snapshots can contain ownership without the display row.
// Reuse that ownership on cold start, including before the next refresh.
function restoreHistoricalPlushie(data: MajorUpdateBootstrap, partnerScopeVerified: boolean) {
  const bunny = 'placeholder_couple_dolls_01';
  const owners = new Set(data.inventory.filter(row => row.item_id === bunny &&
    (row.owner_id === data.profile.id || (partnerScopeVerified && row.owner_id === data.partner?.id)))
    .map(row => row.owner_id));
  const index = data.catalog.findIndex(item => item.stable_id === bunny);
  if (!owners.size) {
    if (index >= 0) data.catalog.splice(index, 1);
    return;
  }
  const item = data.catalog[index] ?? {
    stable_id: bunny, item_type: 'decor', category: 'couple_dolls', title: 'Pink Bunny',
    description: '', plus_only: false, is_placeholder: false, tags: [], asset: {},
    metadata: { slot: 'couple_doll', artOrdinal: 1, catalogManaged: true },
  };
  data.catalog[index >= 0 ? index : data.catalog.length] = {
    ...item, status: 'active', price: null, tradable: false, metadata: { ...item.metadata, starter: false },
  };
  for (const owner of owners) {
    if (!data.loadouts.some(row => row.room_type === 'home' && row.owner_id === owner && row.slot === 'couple_doll')) {
      data.loadouts.push({ room_type: 'home', owner_id: owner, slot: 'couple_doll', item_id: bunny });
    }
  }
}

export function readBurrowSnapshot(owner: string) {
  try {
    const raw = storage.getString(kBurrowSnapshot.name);
    if (!raw) return null;
    const record = JSON.parse(raw);
    if (record.version !== 1 || record.owner !== owner || record.data?.profile?.id !== owner
      || !Number.isFinite(record.savedAt) || record.savedAt > Date.now() + 60_000
      || !['catalog', 'loadouts', 'roomPhotos', 'inventory', 'moments', 'memoryEntries'].every(key => Array.isArray(record.data[key]))) return null;
    // A complete server catalogue remains a complete DISPLAY snapshot after
    // restart. Background sync updates it atomically; every writer still checks
    // the current price, entitlement and pair. Never promote an old partial one.
    const data:MajorUpdateBootstrap={...record.data};
    // The test-stage window catalogue was explicitly replaced, not remapped.
    // Do not briefly resurrect deleted names/ownership/placements on restart.
    const oldWindows = new Set(data.catalog.filter(item => item.category === 'windows' && !item.stable_id.startsWith('limited:') &&
      (!item.stable_id.startsWith('window_frame_') || !item.metadata?.windowFrameKey)).map(item => item.stable_id));
    if (oldWindows.size) {
      data.catalog = data.catalog.filter(item => !oldWindows.has(item.stable_id));
      data.inventory = data.inventory.filter(row => !oldWindows.has(row.item_id));
      data.loadouts = data.loadouts.filter(row => !oldWindows.has(row.item_id));
      data.moments = data.moments.filter(event => ![...oldWindows].some(id => JSON.stringify(event.payload ?? {}).includes(JSON.stringify(id))));
    }
    data.catalog = data.catalog.filter(item => !retiredItems.has(item.stable_id));
    data.loadouts = data.loadouts.filter(row => !retiredItems.has(row.item_id));
    restoreWallet(owner, data);
    restoreNotificationIndex(data,record.savedAt);
    delete data.pairAccessVerified;
    delete data.roomPhotoCacheScope;
    if(record.roomPhotoScope===`${owner}:${data.partner?.id??''}:${data.pairVersion??''}`)
      data.roomPhotoCacheScope=record.roomPhotoScope;
    restoreHistoricalPlushie(data, !!data.roomPhotoCacheScope);
    return {...record,data} as { data: MajorUpdateBootstrap; savedAt: number };
  } catch { return null; }
}
export function clearBurrowSnapshot() {
  lastIndex=undefined;try{storage.remove(kBurrowNotificationIndex.name);}catch{}
  try { storage.remove(kBurrowSnapshot.name); } catch {}
  try { storage.remove(kBurrowWallet.name); } catch {}
}
export function persistBurrowActionKeys(owner: string, keys: Map<string, string>) {
  try { storage.set(kBurrowActionKeys.name, JSON.stringify({ owner, keys: [...keys].slice(-100) })); } catch {}
}
export function readBurrowActionKeys(owner: string): [string, string][] {
  try {
    const record = JSON.parse(storage.getString(kBurrowActionKeys.name) ?? 'null');
    if (record?.owner !== owner || !Array.isArray(record.keys)) return [];
    return record.keys.filter((item: unknown) => Array.isArray(item) && item.length === 2 && item.every(value => typeof value === 'string')).slice(-100);
  } catch { return []; }
}
