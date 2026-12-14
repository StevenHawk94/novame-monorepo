// Coordinates use the same centred "meet" transform as the 300 x 250 SVG.
// Extra space on a wide or tall pad is part of the drawing area too.
type Point = { x: number; y: number };
export type Stroke = { points: Point[]; d: string; length: number };
export const emptyStroke = (): Stroke => ({ points: [], d: '', length: 0 });
export const emptyInk = () => ({ d: 'M0 0', x: 0, y: 0, length: 0, trail: [] as Point[] });
export type HeartInk = ReturnType<typeof emptyInk>;
export const REPLAY_MS = 1200;
export const POP_MS = 360;

export function sampleStroke(stroke: Stroke, pad: {width:number; height:number}, px: number, py: number) {
  const {width, height} = pad;
  const scale = Math.min(width / 300, height / 250);
  if (!(scale > 0) || !Number.isFinite(px) || !Number.isFinite(py)) return;
  const x = Math.round(150 + (Math.min(width, Math.max(0, px)) - width / 2) / scale);
  const y = Math.round(125 + (Math.min(height, Math.max(0, py)) - height / 2) / scale);
  const last = stroke.points.at(-1);
  const step = last ? Math.hypot(x - last.x, y - last.y) : 0;
  if (last && step < 2) return;
  // Bound the per-move SVG payload even for a very long doodle.
  if (stroke.points.length >= 512) {
    stroke.points = stroke.points.filter((_, i) => i % 2 === 0 || i === 511);
    stroke.d = stroke.points.map((p,i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join('');
  }
  stroke.length += step;
  stroke.points.push({x, y});
  stroke.d += (last ? 'L' : 'M') + x + ' ' + y;
  return {d:stroke.d, x, y, length:stroke.length, trail:[] as Point[]};
}

// Check for an intentional loop, not a template. Either direction, any
// starting point and a gap between the two ends are fine.
export function prepareHeartReplay({points, d}: Stroke): HeartInk | null {
  if (points.length < 9) return null;
  const first = points[0], last = points[points.length - 1];
  let left = first.x, right = left, top = first.y, bottom = top, twiceArea = 0;
  const distances = [0];
  for (let i = 0; i < points.length; i++) {
    const p = points[i], prev = points[i-1] ?? last;
    left = Math.min(left, p.x); right = Math.max(right, p.x);
    top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
    twiceArea += prev.x * p.y - prev.y * p.x;
    if (i) distances.push(distances[i-1] + Math.hypot(p.x - prev.x, p.y - prev.y));
  }
  const w = right - left, h = bottom - top;
  if (Math.min(w,h) < 24 || Math.abs(twiceArea) < .24*w*h ||
      Math.hypot(first.x-last.x, first.y-last.y) > .62*Math.hypot(w,h)) return null;

  // Resample once by arc length so a pause during drawing doesn't stall the replay.
  const length = distances[distances.length-1], trail = [first];
  for (let i = 1, j = 1; i < 100; i++) {
    const at = length*i/100;
    while (distances[j] < at) j++;
    const a = points[j-1], b = points[j];
    const f = (at-distances[j-1])/(distances[j]-distances[j-1]);
    trail.push({x:a.x+(b.x-a.x)*f, y:a.y+(b.y-a.y)*f});
  }
  trail.push(last);
  return {d, x:last.x, y:last.y, length, trail};
}

export function heartPose(ink: HeartInk, progress: number) {
  'worklet';
  const elapsed = progress * (REPLAY_MS + POP_MS);
  const replay = Math.min(1, elapsed / REPLAY_MS);
  const pop = Math.max(0, (elapsed - REPLAY_MS) / POP_MS);
  const point = ink.trail[Math.round(replay*100)] ?? ink;
  const scale = pop < .6 ? 1.08*(1-(1-pop/.6)**3) : 1 + .08*((1-pop)/.4)**2;
  return {x:point.x, y:point.y, replay, pop, scale};
}
