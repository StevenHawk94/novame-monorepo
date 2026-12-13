import * as FileSystem from 'expo-file-system/legacy';
import { Image as NativeImage } from 'react-native';
import { fetchRoomPhoto } from './app-major-update-api';
import { sessionEpoch, subscribeSessionIdentity } from './session-lifecycle';
import { storage } from './storage';
import { BURROW_ROOM_PHOTO_DIRECTORY, waitForRoomPhotoCleanup } from '../shared/storage/artifacts';
import { kBurrowRoomPhotoCache } from '../shared/storage/keys';

export type RoomPhotoVersion = { id: string; updatedAt: string };
type Index = Record<string, string>;
const memory = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();
const verified = new Set<string>();
const validating = new Map<string, Promise<void>>();
const pins = new Map<string,number>();
let pinGeneration=0;
let downloadGeneration = 0;
subscribeSessionIdentity(() => { memory.clear(); inflight.clear(); verified.clear(); validating.clear(); pins.clear(); pinGeneration++; });

// SVG images do not expose a native decode-error event. Verify private files
// here once per URI/session so SVG, Skia and ordinary images share recovery.
// This runs only in the background resource read, never in page navigation or
// optimistic photo acceptance. No second photo cache or retained bitmap.
export function verifyPhotoFile(uri: string, epoch: number): Promise<void> {
  if (verified.has(uri)) return Promise.resolve();
  const active = validating.get(uri); if (active) return active;
  const task = NativeImage.getSize(uri).then(({width,height}) => {
    if (epoch !== sessionEpoch()) throw Error('session_changed');
    if (!(width > 0 && height > 0)) throw Error('photo_decode_failed');
    verified.add(uri);
    if (verified.size > 64) verified.delete(verified.values().next().value!);
  }).finally(() => { if (validating.get(uri) === task) validating.delete(uri); });
  validating.set(uri, task); return task;
}

export const roomPhotoVersionKey = (photo: RoomPhotoVersion) => `${photo.id}:${photo.updatedAt}`;

/** A visible last-good photo survives download of its replacement. This is a
 * lease on the SAME cache file, never a second copy or permission token. */
export function retainRoomPhoto(photo:RoomPhotoVersion){
  const key=roomPhotoVersionKey(photo),generation=pinGeneration;pins.set(key,(pins.get(key)??0)+1);let live=true;
  return()=>{if(!live)return;live=false;if(generation!==pinGeneration)return;const count=pins.get(key)??0;if(count<=1)pins.delete(key);else pins.set(key,count-1);};
}

function index(): Index {
  try {
    const saved = JSON.parse(storage.getString(kBurrowRoomPhotoCache.name) || '{}') as Index;
    // iOS may relocate the app's data container on an update. Reuse only our
    // generated leaf names under the CURRENT private root, never an old or
    // caller-controlled absolute directory. File validation still runs below.
    const next: Index = {};
    for (const [key, uri] of Object.entries(saved)) {
      if (typeof uri !== 'string' || !uri.startsWith('file:///')) continue;
      const leaf = BURROW_ROOM_PHOTO_DIRECTORY && uri.startsWith(BURROW_ROOM_PHOTO_DIRECTORY)
        ? uri.slice(BURROW_ROOM_PHOTO_DIRECTORY.length)
        : uri.match(/\/burrow-room-photos\/([^/]+)$/)?.[1];
      if (leaf && /^[a-f0-9]{8}(?:-[a-z0-9]+-\d+)?\.jpg$/.test(leaf) && BURROW_ROOM_PHOTO_DIRECTORY)
        next[key] = BURROW_ROOM_PHOTO_DIRECTORY + leaf;
    }
    return next;
  }
  catch { return {}; }
}
function persist(key: string, uri: string) {
  if (!BURROW_ROOM_PHOTO_DIRECTORY) return;
  memory.set(key, uri);
  const next = { ...index(), [key]: uri };
  // Keep current versions, not an unbounded copy of every replacement. Only
  // delete validated app-private files which no retained/in-flight key uses.
  const removed: string[] = [];
  for (const old of Object.keys(next)) {
    // This single onboarding face is a durable, unsent original. Its owner
    // releases it after the paired photo queue has accepted the bytes.
    if (old.startsWith('local-plushie-starter-')) continue;
    if (old !== key && !inflight.has(old) && !pins.has(old) && (old.startsWith(`${key.split(':')[0]}:`) || Object.keys(next).length > 40)) {
      removed.push(next[old]); delete next[old]; memory.delete(old);
    }
  }
  storage.set(kBurrowRoomPhotoCache.name, JSON.stringify(next));
  for (const path of removed) if (path.startsWith(BURROW_ROOM_PHOTO_DIRECTORY) && !Object.values(next).includes(path))
    void FileSystem.deleteAsync(path, { idempotent: true }).catch(() => {});
}
function filePath(key: string): string | null {
  if (!BURROW_ROOM_PHOTO_DIRECTORY) return null;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return `${BURROW_ROOM_PHOTO_DIRECTORY}${(hash >>> 0).toString(16).padStart(8, '0')}.jpg`;
}

/** Synchronous lookup lets Home render its photo on the first frame after bootstrap. */
export function cachedRoomPhotoUri(photo?: RoomPhotoVersion): string | null {
  if (!photo) return null;
  const key = roomPhotoVersionKey(photo);
  const hit = memory.get(key) ?? index()[key];
  if (hit) memory.set(key, hit);
  return hit ?? null;
}

/** Native view cancellation is not corruption. Recheck only an errored file,
 * outside the navigation path, before revoking an already-visible photo. */
export async function roomPhotoFileIsValid(photo:RoomPhotoVersion,uri:string):Promise<boolean>{
 const epoch=sessionEpoch();
 if(cachedRoomPhotoUri(photo)!==uri)return true;
 try{
  if(BURROW_ROOM_PHOTO_DIRECTORY&&uri.startsWith(BURROW_ROOM_PHOTO_DIRECTORY)
   &&!(await FileSystem.getInfoAsync(uri)).exists)return false;
  const {width,height}=await NativeImage.getSize(uri);
  return epoch!==sessionEpoch()||width>0&&height>0;
 }catch{return epoch!==sessionEpoch();}
}

/** The uploaded crop is copied out of Expo's disposable cache before closing. */
export async function keepRoomPhotoPreview(photo: RoomPhotoVersion, sourceUri: string): Promise<string> {
  const key = roomPhotoVersionKey(photo);
  const path = filePath(key);
  if (!path) { memory.set(key, sourceUri); return sourceUri; }
  const epoch = sessionEpoch();
  await waitForRoomPhotoCleanup();
  await FileSystem.makeDirectoryAsync(BURROW_ROOM_PHOTO_DIRECTORY!, { intermediates: true });
  const temporary = `${path}.${epoch}.part`;
  await FileSystem.deleteAsync(temporary, { idempotent: true });
  if (sourceUri.startsWith('data:image/jpeg;base64,'))
    await FileSystem.writeAsStringAsync(temporary, sourceUri.slice('data:image/jpeg;base64,'.length), { encoding: FileSystem.EncodingType.Base64 });
  else await FileSystem.copyAsync({ from: sourceUri, to: temporary });
  if (epoch !== sessionEpoch()) { await FileSystem.deleteAsync(temporary, { idempotent: true }); throw new Error('session_changed'); }
  await FileSystem.deleteAsync(path, { idempotent: true });
  await FileSystem.moveAsync({ from: temporary, to: path });
  if (epoch !== sessionEpoch()) { await FileSystem.deleteAsync(path, { idempotent: true }); throw new Error('session_changed'); }
  persist(key, path);
  return path;
}

/** The cloud receipt adopts the already durable crop: no second encode/copy,
 * and a local cache failure can never be reported as a failed cloud upload. */
export function adoptRoomPhotoPreview(photo:RoomPhotoVersion,preview:RoomPhotoVersion) {
  const uri=cachedRoomPhotoUri(preview);if(!uri)return;
  persist(roomPhotoVersionKey(photo),uri);
  // The displayed crop may still be leased until the store publishes the
  // receipt. Keep that alias alive across this synchronous hand-off; both
  // versions point to the same file, not a second copy of the image.
  if(!pins.has(roomPhotoVersionKey(preview)))invalidateRoomPhotoCache(preview);
}

/** Single-flight download uses a fresh signed link only on a cache miss. */
export function loadRoomPhoto(photo: RoomPhotoVersion, resolveUrl?: () => Promise<string>, current: () => boolean = () => true): Promise<string> {
  const key = roomPhotoVersionKey(photo);
  const existing = inflight.get(key);
  if (existing) return existing;
  const epoch = sessionEpoch();
  const valid = () => epoch === sessionEpoch() && current();
  const task = (async () => {
    const cached = cachedRoomPhotoUri(photo);
    if (cached) {
      if (!BURROW_ROOM_PHOTO_DIRECTORY || !cached.startsWith(BURROW_ROOM_PHOTO_DIRECTORY)) return cached;
      if ((await FileSystem.getInfoAsync(cached)).exists) {
        try {
          await verifyPhotoFile(cached, epoch);
          if (!valid()) throw Error('session_changed');
          return cached;
        }
        catch (error) {
          // A retained last-good file cannot be discarded by a speculative
          // decode failure on a hidden/restoring page. Real view errors use
          // the independent file recheck before releasing this lease.
          if (!valid()) throw error;
          if(pins.has(key)&&await roomPhotoFileIsValid(photo,cached)){
            if(!valid())throw Error('session_changed');return cached;
          }
        }
      }
      if (!valid()) throw Error('session_changed');
      invalidateRoomPhotoCache(photo);
    }
    // A local intent is never an addressable cloud photo/permission token.
    if(photo.id.startsWith('local-plushie-')||photo.id.startsWith('local-frame-'))throw Error('photo_local_unavailable');
    // Archived frame IDs are authorized by their owner-scoped history API,
    // not the current-photo RPC. They still use this ONE private file cache.
    const signedUrl = await (resolveUrl ? resolveUrl() : fetchRoomPhoto(photo.id, photo.updatedAt));
    if (!valid()) throw new Error('session_changed');
    const basePath = filePath(key);
    if (!basePath) { memory.set(key, signedUrl); return signedUrl; }
    // A failed image decode can be cached by Expo Image/Skia against its URI.
    // Give each recovery download a new file name so both renderers retry.
    const path = `${basePath.slice(0, -4)}-${Date.now().toString(36)}-${++downloadGeneration}.jpg`;
    await waitForRoomPhotoCleanup();
    await FileSystem.makeDirectoryAsync(BURROW_ROOM_PHOTO_DIRECTORY!, { intermediates: true });
    const temporary = `${path}.${epoch}.download`;
    await FileSystem.deleteAsync(temporary, { idempotent: true });
    const response = await FileSystem.downloadAsync(signedUrl, temporary);
    if (response.status < 200 || response.status >= 300 || !valid()) {
      await FileSystem.deleteAsync(temporary, { idempotent: true });
      throw new Error(!valid() ? 'session_changed' : 'photo_download_failed');
    }
    await FileSystem.deleteAsync(path, { idempotent: true });
    await FileSystem.moveAsync({ from: temporary, to: path });
    if (!valid()) { await FileSystem.deleteAsync(path, { idempotent: true }); throw new Error('session_changed'); }
    try {
      await verifyPhotoFile(path, epoch);
      if (!valid()) throw Error('session_changed');
    }
    catch (error) { await FileSystem.deleteAsync(path, { idempotent: true }); throw error; }
    persist(key, path);
    return path;
  })().finally(() => { if (inflight.get(key) === task) inflight.delete(key); });
  inflight.set(key, task);
  return task;
}

/** Recover from a missing/corrupt local file without clearing unrelated photos. */
export function invalidateRoomPhotoCache(photo: RoomPhotoVersion) {
  const key = roomPhotoVersionKey(photo);
  const uri = cachedRoomPhotoUri(photo);
  if (uri) verified.delete(uri);
  memory.delete(key);
  const next = index();
  delete next[key];
  storage.set(kBurrowRoomPhotoCache.name, JSON.stringify(next));
  if (uri?.startsWith(BURROW_ROOM_PHOTO_DIRECTORY ?? '\0')&&!Object.values(next).includes(uri)) void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
}
