/** Fixed, deterministic trajectories from the approved Avatar Loops reference.
 * Seconds in a 390×780 reference plane; no media or per-play random state. */
function mod(a: number, b: number) {
  'worklet';
  return ((a % b) + b) % b;
}
function pose(x: number, y: number, width: number, angle = 0, sx = 1, sy = 1, opacity = 1) {
  'worklet';
  return { x, y, width, angle, sx, sy, opacity };
}

/** A deterministic pose in seconds. Keep these functions on the UI thread. */
export function surpriseAvatarPose(effect: string, index: number, t: number) {
  'worklet';
  const tau = Math.PI * 2;
  switch (effect) {
    case 'peekaboo': {
      const p = mod(t * 0.24 + index * 0.23, 1);
      const peek = Math.pow(Math.sin(Math.PI * p), 6);
      const side = index % 4;
      const lane = Math.floor(index / 4);
      if (side === 0) return pose(-72 + peek * 123, 190 + lane * 260, 150, 0.4);
      if (side === 1) return pose(462 - peek * 123, 260 + lane * 245, 150, -0.4);
      if (side === 2) return pose(110 + lane * 180, -25 + peek * 140, 138, Math.PI);
      return pose(100 + lane * 180, 740 - peek * 145, 145, Math.sin(t * 2) * 0.12);
    }
    case 'squadRush': {
      const row = Math.floor(index / 4);
      const column = index % 4;
      const p = t * 140 - column * 115 - row * 29;
      return pose(mod(p, 720) - 160, 125 + row * 112 - Math.abs(Math.sin(p / 24)) * 18,
        78, Math.sin(p / 24) * 0.15, 1, 1 + 0.06 * Math.cos(p / 12));
    }
    case 'orbitMode': {
      if (index === 0) return pose(195, 355, 104, Math.sin(t) * 0.12);
      const a = t * 0.7 + (index - 1) * tau / 9;
      return pose(195 + Math.cos(a) * 133, 355 + Math.sin(a) * 194, 65, a + Math.PI / 2);
    }
    case 'fullyUnhinged': {
      if (index === 0) return pose(195, 350, 215 + Math.sin(t * 3) * 20, t * 3,
        1 + 0.07 * Math.sin(t * 6), 1 - 0.07 * Math.sin(t * 6));
      const a = (index - 1) * tau / 6;
      return pose(195 + Math.cos(a) * 153, 350 + Math.sin(a) * 220, 45, -t * 4 + index - 1);
    }
    case 'snekTrain': {
      // Reverse draw order so the leading avatar stays on top of the tail.
      const i = 27 - index;
      const a = t * 0.8 - i * 0.13;
      return pose(195 + Math.sin(a * 1.4) * 137, 355 + Math.sin(a * 0.83) * 230,
        55 + 10 * (1 - i / 28), Math.cos(a * 1.4) * 0.28);
    }
    case 'vibeWave': {
      const row = Math.floor(index / 5);
      const column = index % 5;
      const a = t * 2 - row * 0.52 - column * 0.7;
      return pose(39 + column * 78 + Math.sin(a) * 8, 100 + row * 79 + Math.sin(a) * 17,
        60, Math.sin(a) * 0.22, 1, 1 + Math.sin(a) * 0.06);
    }
    case 'infiniteMe': {
      const p = mod(t * 0.16 + index / 9, 1);
      const opacity = Math.min(1, p * 7) * (p > 0.9 ? (1 - p) * 10 : 1);
      return pose(195 + Math.sin(index * 2.4) * p * 90,
        345 + Math.cos(index * 2.4) * p * 150, 15 + Math.pow(p, 2.3) * 520,
        Math.sin(t + index) * 0.1, 1, 1, opacity);
    }
    case 'jellyBounce': {
      const a = mod(t * 0.65 + index * 0.22, 1);
      const bounce = Math.sin(a * Math.PI);
      const squash = Math.pow(1 - bounce, 8);
      return pose(67 + index * 85, 585 - bounce * (250 + 40 * Math.sin(index)),
        90, -0.13 * Math.sin(t * 3 + index), 1 + 0.35 * squash,
        1 - 0.32 * squash + 0.08 * bounce);
    }
    case 'heartParade': {
      if (index === 0) return pose(195, 355, 82 + Math.sin(t * 2.8) * 7, Math.sin(t) * 0.1);
      const a = t * 0.7 + (index - 1) * tau / 22;
      const x = 16 * Math.pow(Math.sin(a), 3);
      const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      return pose(195 + x * 8.8, 345 - y * 11, 44 + Math.sin(a + t) * 3,
        Math.sin(a) * 0.25);
    }
    default: return pose(195, 355, 100);
  }
}
