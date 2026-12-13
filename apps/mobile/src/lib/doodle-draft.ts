import { DOODLE_BRUSH_NAMES, DOODLE_MOTIF_BASE, isDoodleColor, type DoodleBrushChoice, type DoodleStroke } from '@novame/domain';
import { kDoodlePen, kDoodleFinished, kDoodleDraft, kDoodleDraftPhoto } from '@/shared/storage';
import type { DoodleBackground } from '@/components/burrow/doodle-backgrounds';
import { sessionUserId } from './session-lifecycle';
import { storage } from './storage';

export type DoodleDraft = {
  id: string;
  strokes: DoodleStroke[];
  redo: DoodleStroke[];
  staticPrefix?: number;
  partnerLayer?: {pair:string;partner:string;strokes:DoodleStroke[]};
  aspect: number;
  template: DoodleBackground | null;
  photoId: string | null;
  mode: 'doodle' | 'replay' | 'legacy-live';
  startedAt: number;
  confirmElapsedMs?: number;
  replayDuration: number;
  provisionalReplay?: boolean;
  ended: boolean;
};

type DraftPhoto = { id: string; bytes: string };
type DraftEvent = { owner: string } & ({ type: 'clear'; id: string } | { type: 'photo'; photo: DraftPhoto });
const listeners = new Set<(event: DraftEvent) => void>();

export function subscribeDoodleDraft(listener: (event: DraftEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function read<T>(key: string): T | null {
  const value = storage.getString(key);
  if (!value) return null;
  try { return JSON.parse(value) as T; } catch { return null; }
}

export type DoodlePen = { tool: 'draw'|'highlight'|'erase'; brush: DoodleBrushChoice; color: string; width: number };
const defaultPen: DoodlePen = { tool:'draw', brush:0, color:'#fffb40', width:6 };

export function readDoodlePen(owner: string | null | undefined): DoodlePen {
  const pen = owner && owner === sessionUserId() ? read<DoodlePen>(kDoodlePen.keyFor(owner)) : null;
  if (!pen || !['draw','highlight','erase'].includes(pen.tool) || !isDoodleColor(pen.color)
    || !Number.isInteger(pen.width) || pen.width < 2 || pen.width > 24) return defaultPen;
  const brush = pen.brush;
  const valid = typeof brush === 'number' ? Number.isInteger(brush) && brush >= 0 && brush < DOODLE_BRUSH_NAMES.length
    : brush==='none' || Object.prototype.hasOwnProperty.call(DOODLE_MOTIF_BASE, brush);
  return valid ? pen : defaultPen;
}

export function writeDoodlePen(owner: string | null | undefined, pen: DoodlePen) {
  if (owner && owner === sessionUserId()) storage.set(kDoodlePen.keyFor(owner), JSON.stringify(pen));
}

export function readDoodleDraft(owner: string | null | undefined) {
  return owner && owner === sessionUserId() ? read<DoodleDraft>(kDoodleDraft.keyFor(owner)) : null;
}

export function readDoodleDraftPhoto(owner: string | null | undefined, id: string | null | undefined) {
  if (!id || !owner || owner !== sessionUserId()) return null;
  const photo = read<DraftPhoto>(kDoodleDraftPhoto.keyFor(owner));
  return photo?.id === id ? photo.bytes : null;
}

export function writeDoodleDraft(owner: string, draft: DoodleDraft) {
  if (owner !== sessionUserId()) return;
  storage.set(kDoodleDraft.keyFor(owner), JSON.stringify(draft));
  if (!draft.photoId) storage.remove(kDoodleDraftPhoto.keyFor(owner));
}

export function writeDoodleDraftPhoto(owner: string, id: string, bytes: string) {
  if (readDoodleDraft(owner)?.photoId !== id) return;
  const photo = { id, bytes };
  storage.set(kDoodleDraftPhoto.keyFor(owner), JSON.stringify(photo));
  for (const listener of listeners) listener({ owner, type: 'photo', photo });
}

export function clearDoodleDraft(owner: string, id: string | undefined) {
  if (!id || readDoodleDraft(owner)?.id !== id) return;
  storage.remove(kDoodleDraftPhoto.keyFor(owner));
  storage.remove(kDoodleDraft.keyFor(owner));
  for (const listener of listeners) listener({ owner, type: 'clear', id });
}

export type FinishedBoard = {
  id:string; owner:string; pair:string; partner:string; aspect:number;
  local:DoodleStroke[]; peer:DoodleStroke[]; savedAt:string; save:boolean;
  draftId:string; template:DoodleBackground|null; photo:string|null;
};

export function readFinishedBoard(owner:string,pair:string){
  return owner===sessionUserId()?read<FinishedBoard>(kDoodleFinished.keyFor(owner+':'+pair)):null;
}

export function writeFinishedBoard(board:FinishedBoard){
  if(board.owner!==sessionUserId())throw Error('session_changed');
  storage.set(kDoodleFinished.keyFor(board.owner+':'+board.pair),JSON.stringify(board));
}

export function clearFinishedBoard(board:FinishedBoard){
  if(readFinishedBoard(board.owner,board.pair)?.id===board.id)
    storage.remove(kDoodleFinished.keyFor(board.owner+':'+board.pair));
}
