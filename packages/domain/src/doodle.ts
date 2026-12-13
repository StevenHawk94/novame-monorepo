export const DOODLE_VERSION = 1;
export const DOODLE_PAID_COINS = 100;
export const DOODLE_MAX_STROKES = 120;
export const DOODLE_MAX_POINTS = 6_000;
export const DOODLE_MAX_MS = 180_000;
export const DOODLE_LIVE_MS = 60_000;
export const DOODLE_REPLAY_FREE_MS = 30_000;
export const DOODLE_REPLAY_PLUS_MS = 120_000;
export const DOODLE_WEEKLY_REPLAY_MS = 300_000;
export const DOODLE_LONG_REPLAY_MS = 300_000;
export const DOODLE_BACKGROUND = '#fff8ea';
export const DOODLE_BRUSH_NAMES = [
  'Candy Pop', 'Cotton Candy Bubbles', 'Candy Wrapper Spin',
  'Heart Fountain', 'Flutter Hearts', 'Heart Rain',
  'Rainbow Fireworks', 'Star Hug', 'Slow Motion Hug',
  'Peach Soda', 'Heart Confetti', 'Tumbling Confetti', 'Party Wings',
] as const;
// The numeric brush stays readable by older clients and carries the original Plus entitlement.
export const DOODLE_MOTIF_BASE = { snow: 0, gingerbread: 3, pine: 4, santa: 9 } as const;
export type DoodleMotif = keyof typeof DOODLE_MOTIF_BASE;
export type DoodleBrushChoice = number | DoodleMotif | 'none';
export function doodleBaseBrush(choice: DoodleBrushChoice): number {
  return typeof choice === 'number' ? choice : choice === 'none' ? 0 : DOODLE_MOTIF_BASE[choice];
}
export const DOODLE_COLORS = ['#8f284c', '#fb557f', '#e98735', '#609988', '#7863b6', '#482d23', '#ffffff'] as const;

export type DoodlePoint = [x: number, y: number, ms: number];
export type DoodleStroke = { brush: number; noEffect?: true; motif?: DoodleMotif; color: string; width: number; seed: number; points: DoodlePoint[]; erase?: true; glow?: true; highlight?: true };
export type Doodle = { version: 1; strokes: DoodleStroke[] };
export type DoodleMode = 'doodle' | 'live';
export type DoodleV2 = { version: 2; mode: DoodleMode; aspect: number; background: string; strokes: DoodleStroke[]; staticPrefix?: number };
export type DoodleModeV3 = 'drawing' | 'replay' | 'live';
export type DoodleV3 = Omit<DoodleV2, 'version' | 'mode'> & { version: 3; mode: DoodleModeV3 };
export type DoodleDrawing = Doodle | DoodleV2 | DoodleV3;
export type DoodleQuote = { price: number; plus: boolean; localDate: string; liveAvailable?: boolean };
export type DoodleQuoteV3 = {
  plus: boolean; localDate: string; timeZone?: string; drawingRemaining: number; replayRemaining: number;
  drawingResetsAt: string; replayResetsAt: string; canDrawLive: boolean; partnerReady: boolean;
  /** Server-authorized recording time and writing availability for the current period. */
  replayMillis?: number;
  togetherAvailable?: boolean;
  canDrawTogether?: boolean;
  canReplayStaticPrefix?: boolean;
};
export const isDoodleColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
export type DoodleHistoryItem = { id: string; sentAt: string; hasPhoto: boolean; direction: 'received' | 'sent'; unread: boolean;
  mode?: DoodleMode | DoodleModeV3; protocol?: 3 };
export type DoodleWork = { drawing: DoodleDrawing; photo: string | null };

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export function isDoodle(value: unknown): value is Doodle {
  if (typeof value !== 'object' || value === null) return false;
  const { version, strokes } = value as Partial<Doodle>;
  return version === DOODLE_VERSION && validStrokes(strokes, DOODLE_MAX_MS, false);
}

export function isDoodleV2(value: unknown): value is DoodleV2 {
  if (typeof value !== 'object' || value === null) return false;
  const { version, mode, aspect, background, strokes, staticPrefix } = value as Partial<DoodleV2>;
  return version === 2 && (mode === 'doodle' || mode === 'live') && integer(aspect, 250, 3000)
    && isDoodleColor(background) && validStrokes(strokes, mode === 'live' ? DOODLE_LIVE_MS : 0, true)
    && validStaticPrefix(strokes, staticPrefix, mode === 'live');
}

export function isDoodleV3(value: unknown, plus = true): value is DoodleV3 {
  if (typeof value !== 'object' || value === null) return false;
  const { version, mode, aspect, background, strokes, staticPrefix } = value as Partial<DoodleV3>;
  if (version !== 3 || !integer(aspect, 250, 3000) || !isDoodleColor(background)
    || (mode !== 'drawing' && mode !== 'replay' && mode !== 'live')) return false;
  if (!plus && (mode === 'live' || !Array.isArray(strokes) || strokes.some(stroke => stroke?.brush > 0))) return false;
  if (mode === 'live' && Array.isArray(strokes) && strokes.length === 0) return staticPrefix === undefined;
  return validStrokes(strokes, mode === 'drawing' ? 0 : mode === 'replay' ? (plus ? DOODLE_LONG_REPLAY_MS : DOODLE_WEEKLY_REPLAY_MS) : DOODLE_REPLAY_PLUS_MS, true)
    && validStaticPrefix(strokes, staticPrefix, mode === 'replay');
}

function validStaticPrefix(strokes: DoodleStroke[], count: unknown, timed: boolean) {
  return count === undefined || timed && integer(count, 1, strokes.length)
    && strokes.slice(0, count).every(stroke => stroke.points.every(point => point[2] === 0));
}

function validStrokes(strokes: unknown, duration: number, supportsTools: boolean): strokes is DoodleStroke[] {
  if (!Array.isArray(strokes) || !integer(strokes.length, 1, DOODLE_MAX_STROKES)) return false;
  let last = 0;
  let total = 0;
  for (const stroke of strokes) {
    if (!stroke || !integer(stroke.brush, 0, DOODLE_BRUSH_NAMES.length - 1)
      || (stroke.noEffect !== undefined && (stroke.noEffect !== true || stroke.brush !== 0 || stroke.motif || stroke.erase))
      || (stroke.motif !== undefined && (typeof stroke.motif !== 'string' || !Object.prototype.hasOwnProperty.call(DOODLE_MOTIF_BASE, stroke.motif)
        || DOODLE_MOTIF_BASE[stroke.motif as DoodleMotif] !== stroke.brush || stroke.glow || stroke.erase))
      || !isDoodleColor(stroke.color) || !integer(stroke.width, 2, 24)
      || (stroke.erase !== undefined && (!supportsTools || stroke.erase !== true || stroke.brush !== 0))
      // Older receivers ignore this optional finish and still read the selected brush.
      || (stroke.highlight !== undefined && (!supportsTools || stroke.highlight !== true || stroke.erase || stroke.glow))
      || (stroke.glow !== undefined && (!supportsTools || stroke.glow !== true || stroke.brush !== 0 || stroke.erase))
      || !integer(stroke.seed, 0, 0x7fffffff) || !Array.isArray(stroke.points) || !stroke.points.length) return false;
    total += stroke.points.length;
    if (total > DOODLE_MAX_POINTS) return false;
    for (const point of stroke.points) {
      if (!Array.isArray(point) || point.length !== 3 || !integer(point[0], 0, 4096)
        || !integer(point[1], 0, 4096) || !integer(point[2], last, duration)) return false;
      last = point[2];
    }
  }
  return true;
}

export function makeDoodleDrawing(mode: DoodleMode, aspect: number, background: string, strokes: DoodleStroke[], staticPrefix = 0): DoodleV2 {
  const prefix = mode === 'live' ? Math.min(strokes.length, staticPrefix) : 0;
  const start = strokes[prefix]?.points[0]?.[2] ?? 0;
  return { version: 2, mode, aspect, background, ...(prefix ? {staticPrefix:prefix} : {}), strokes: strokes.map((stroke,index) => ({
    ...stroke,
    points: stroke.points.map(([x, y, time]) => [x, y, mode === 'live' && index >= prefix ? Math.max(0, time - start) : 0]),
  })) };
}

export function makeDoodleDrawingV3(mode: DoodleModeV3, aspect: number, background: string, strokes: DoodleStroke[], staticPrefix = 0): DoodleV3 {
  const drawing = makeDoodleDrawing(mode === 'drawing' ? 'doodle' : 'live', aspect, background, strokes, mode === 'replay' ? staticPrefix : 0);
  return { ...drawing, version: 3, mode };
}

export function doodleIsStill(drawing: DoodleDrawing): boolean {
  return (drawing.version === 2 && drawing.mode === 'doodle') || (drawing.version === 3 && drawing.mode === 'drawing');
}
