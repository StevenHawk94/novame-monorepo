// Heights are in the jar's 236-unit viewBox. The midpoint stays at the fill line.
export type LiquidState = { tilt: number; velocity: number; ripple: number; rippleVelocity: number };
export const stillLiquid: LiquidState = { tilt: 0, velocity: 0, ripple: 0, rippleVelocity: 0 };

function limit(value: number, maximum: number) {
  'worklet';
  return Math.max(-maximum, Math.min(maximum, value));
}

export function advanceLiquid(
  previous: LiquidState, seconds: number, gravityX: number, lateral: number,
  vertical: number, bottleDegrees: number,
): LiquidState {
  'worklet';
  const target = limit(-12 * gravityX - 4 * lateral - 118 * Math.tan(bottleDegrees * Math.PI / 180), 23);
  const dt = Math.min(Math.max(seconds, 0), .064);
  const steps = Math.max(1, Math.ceil(dt * 120));
  const step = dt / steps;
  let { tilt, velocity, ripple, rippleVelocity } = previous;
  for (let i = 0; i < steps; i++) {
    velocity += (105 * (target - tilt) - 7.8 * velocity) * step;
    tilt = limit(tilt + velocity * step, 29);
    const rippleTarget = limit(vertical * .75 + velocity * .025, 6);
    rippleVelocity += (180 * (rippleTarget - ripple) - 8 * rippleVelocity) * step;
    ripple = limit(ripple + rippleVelocity * step, 8);
  }
  return { tilt, velocity, ripple, rippleVelocity };
}

export function liquidSurface(time: number, state: LiquidState) {
  'worklet';
  let path = 'M0 250';
  for (let x = 0; x <= 240; x += 8) {
    const idle = 2.4 * Math.sin(x * .037 + time * .55) + 1.1 * Math.sin(x * .075 - time * .4);
    const position = (x - 118) / 118;
    const y = 86 + idle + position * state.tilt + state.ripple * Math.cos(position * Math.PI);
    path += ' L' + x + ' ' + y.toFixed(2);
  }
  return path + ' L240 250Z';
}
