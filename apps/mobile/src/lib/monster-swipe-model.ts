import type { LayoutRectangle } from 'react-native';
export type SwipePoint = { x: number; y: number; at: number };
type Direction = { x: number; y: number };
export type MonsterSwipe = { points: SwipePoint[]; initial: number; distance: number; reverse: number;
  hasHit: boolean; exited: boolean; reversing: boolean; lastAt: number; direction: Direction | null };
export const MONSTER_TRAIL_POINTS = 30;
export function beginMonsterSwipe(x: number, y: number, at: number): MonsterSwipe {
  'worklet';
  return { points: [{ x, y, at }], initial: 0, distance: 0, reverse: 0,
    hasHit: false, exited: false, reversing: false, lastAt: 0, direction: null };
}
function inside(p: SwipePoint, t: LayoutRectangle) {
  'worklet'; return p.x >= t.x - 24 && p.x <= t.x + t.width + 24 && p.y >= t.y - 24 && p.y <= t.y + t.height + 24;
}
function cross(a: SwipePoint, b: SwipePoint, c: SwipePoint) {
  'worklet'; return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function intersects(a: SwipePoint, b: SwipePoint, c: SwipePoint, d: SwipePoint) {
  'worklet'; return cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0;
}
function crossesTarget(a: SwipePoint, b: SwipePoint, t: LayoutRectangle) {
  'worklet';
  if (inside(a, t) || inside(b, t)) return true;
  const l = t.x - 24, r = t.x + t.width + 24, top = t.y - 24, bottom = t.y + t.height + 24;
  const tl = { x: l, y: top, at: 0 }, tr = { x: r, y: top, at: 0 };
  const bl = { x: l, y: bottom, at: 0 }, br = { x: r, y: bottom, at: 0 };
  return intersects(a, b, tl, tr) || intersects(a, b, tr, br) || intersects(a, b, br, bl) || intersects(a, b, bl, tl);
}
/** Original qualification, unchanged 50/50/36/45 distance, 250 speed and
 * 110ms boundary. Pure UI-worklet logic, replay-tested against old handler. */
export function moveMonsterSwipe(state: MonsterSwipe, x: number, y: number, vx: number, vy: number, at: number, target: LayoutRectangle | null) {
  'worklet';
  const previous = state.points[state.points.length - 1];
  if (!previous) return { state, hit: false };
  const next = { x, y, at }, distance = Math.hypot(x - previous.x, y - previous.y);
  if (distance < 2) return { state, hit: false };
  const anchor = state.points[Math.max(0, state.points.length - 4)];
  const dx = x - anchor.x, dy = y - anchor.y, length = Math.hypot(dx, dy);
  const direction = length >= 4 ? { x: dx / length, y: dy / length } : null;
  const speed = Math.max(distance / Math.max(1, at - previous.at) * 1000, Math.hypot(vx, vy));
  const s = { ...state, points: [...state.points, next].slice(-MONSTER_TRAIL_POINTS) };
  if (!target) return { state: s, hit: false };
  const isInside = inside(next, target), intersects = crossesTarget(previous, next, target);
  const register = () => {
    'worklet';
    return { state: { ...s, hasHit: true, lastAt: at, direction, initial: 0, distance: 0,
      reverse: 0, reversing: false, exited: !isInside }, hit: true };
  };
  if (!s.hasHit) {
    s.initial += distance;
    return intersects && s.initial >= 50 && speed >= 250 ? register() : { state: s, hit: false };
  }
  s.distance += distance;
  const returned = s.exited && intersects && s.distance >= 50;
  if (!s.exited) {
    const dot = direction && s.direction ? direction.x * s.direction.x + direction.y * s.direction.y : 1;
    if (dot <= Math.cos(100 * Math.PI / 180) && s.distance >= 45) {
      if (!s.reversing) { s.reversing = true; s.reverse = 0; } else s.reverse += distance;
    } else { s.reversing = false; s.reverse = 0; }
  }
  if (at - s.lastAt >= 110 && speed >= 250 && (returned || (s.reversing && s.reverse >= 36 && intersects))) return register();
  if (!isInside) s.exited = true;
  return { state: s, hit: false };
}
export function monsterTrailPath(points: SwipePoint[]) {
  'worklet';
  if (points.length < 2) return '';
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) path += ` Q ${points[i].x} ${points[i].y} ${(points[i].x + points[i + 1].x) / 2} ${(points[i].y + points[i + 1].y) / 2}`;
  const last = points[points.length - 1]; return path + ` L ${last.x} ${last.y}`;
}
