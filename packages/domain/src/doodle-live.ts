import { DOODLE_MAX_POINTS, DOODLE_MAX_STROKES, isDoodleV3, type DoodlePoint, type DoodleStroke } from './doodle';

export type DoodleDelta = { index: number; offset: number; stroke: DoodleStroke };
export type DoodleFrame =
  | { seq: number; kind: 'delta'; delta: DoodleDelta }
  | { seq: number; kind: 'batch'; deltas: DoodleDelta[] }
  | { seq: number; kind: 'checkpoint'; strokes: DoodleStroke[] };
export type DoodleStream = { seq: number; strokes: DoodleStroke[] };
export const DOODLE_LIVE_BATCH_LIMIT = 128;
const validInk = (strokes: unknown) => isDoodleV3({ version: 3, mode: 'live', aspect: 1000, background: '#fff8ea', strokes });

export function applyDoodleFrame(current: DoodleStream, input: unknown): DoodleStream | null {
  if (!input || typeof input !== 'object') return null;
  const frame = input as Partial<DoodleFrame>;
  if (!Number.isSafeInteger(frame.seq) || frame.seq! < 0 || frame.seq! > 10_000) return null;
  if (frame.seq! <= current.seq) return current;
  if (frame.kind === 'checkpoint' && Array.isArray(frame.strokes) && validInk(frame.strokes)) {
    return { seq: frame.seq!, strokes: frame.strokes };
  }
  if (frame.kind === 'delta' && frame.seq === current.seq + 1) return applyDelta(current,frame.delta);
  if (frame.kind !== 'batch' || !Array.isArray(frame.deltas) || !frame.deltas.length
    || frame.deltas.length > DOODLE_LIVE_BATCH_LIMIT) return null;
  const previousSeq = frame.seq! - frame.deltas.length;
  if (previousSeq < 0 || previousSeq > current.seq) return null;
  let next = current;
  for (let i = current.seq - previousSeq; i < frame.deltas.length; i++) {
    const updated = applyDelta(next,frame.deltas[i]);
    if (!updated) return null;
    next = updated;
  }
  return next;
}

function applyDelta(current: DoodleStream, delta: DoodleDelta | undefined): DoodleStream | null {
  if (!delta) return null;
  const { index, offset, stroke } = delta;
  if (!Number.isInteger(index) || index < 0 || index >= DOODLE_MAX_STROKES || index > current.strokes.length
    || !Number.isInteger(offset) || offset < 0 || !Array.isArray(stroke?.points)
    || stroke.points.length < 1 || stroke.points.length > 64 || !validInk([stroke])) return null;
  const previous = current.strokes[index];
  if (previous ? index !== current.strokes.length - 1 || offset !== previous.points.length
    || stroke.seed !== previous.seed || stroke.brush !== previous.brush || stroke.noEffect !== previous.noEffect || stroke.motif !== previous.motif || stroke.erase !== previous.erase || stroke.glow !== previous.glow || stroke.highlight !== previous.highlight
    || stroke.width !== previous.width || stroke.color !== previous.color : offset !== 0) return null;
  if (current.strokes.reduce((count, item) => count + item.points.length, 0) + stroke.points.length > DOODLE_MAX_POINTS) return null;
  const last: DoodlePoint | undefined = (previous ?? current.strokes.at(-1))?.points.at(-1);
  if (last && stroke.points[0][2] < last[2]) return null;
  return { seq: current.seq+1, strokes: [
    ...current.strokes.slice(0,index),
    previous ? { ...previous, points: [...previous.points, ...stroke.points] } : stroke,
  ] };
}
