// Only artwork from the supplied burrow-touch-effects.html. The HTML's tap,
// counters, replay and particle behavior are deliberately not imported.
export const SPICE_HEART_D = 'M368 657 C331 615 195 526 195 437 C194 381 229 339 280 339 C321 338 350 363 368 400 C386 363 415 338 456 339 C507 339 542 381 541 437 C541 526 405 615 368 657 Z';
export const KISS_LIP_PATHS = [
  'M150 101 C135 101 124 78 104 78 C77 78 53 128 20 153 C8 162 13 169 30 168 C54 168 78 151 98 150 C117 149 130 163 150 163 C170 163 183 149 202 150 C222 151 246 168 270 168 C287 169 292 162 280 153 C247 128 223 78 196 78 C176 78 165 101 150 101 Z',
  'M150 195 C107 195 72 174 27 176 C37 193 59 224 84 240 C106 253 129 253 150 253 C171 253 194 253 216 240 C241 224 263 193 273 176 C228 174 193 195 150 195 Z',
] as const;
export const KISS_OUTWARD_GUIDE_D = 'M150 42 V28 M111 53 L102 40 M189 53 L198 40 M52 129 H26 M26 129 L37 118 M26 129 L37 140 M248 129 H274 M274 129 L263 118 M274 129 L263 140';

const flameSources = [
  ['#ff6814', 'M368 678 C329 633 244 596 193 550 C137 516 110 449 133 375 C139 349 153 322 166 303 C171 300 158 331 167 348 C181 374 204 359 201 334 C199 316 189 301 192 274 C193 235 222 192 270 171 C280 166 271 179 266 190 C245 225 248 261 268 270 C290.00 300.50 307.00 285.80 303.00 269.00 C289.00 229.10 330.00 209.50 353.00 196.20 C378.00 181.50 382.00 160.50 369.00 142.30 C357.00 129.70 411.00 147.90 419.00 178.70 C424.00 205.30 400.00 229.10 417.00 253.60 C435 251 472 246 469 220 C466 198 455 184 474 161 C487 143 485 154 484 166 C481 200 516 211 533 245 C552 281 518 319 541 353 C555 373 568 365 565 345 C560 321 566 297 574 290 C580 282 576 303 580 315 C592 352 613 379 607 424 C600 491 575 532 543 550 C492 596 407 633 368 678 Z'],
  ['#ffb632', 'M368 678 C330 637 242 589 200 537 C166 498 150 443 160 394 C168 407 178 412 192 419 C201 380 231 336 228 300 C229 287 220 270 232 277 C252 289 263 297 274 312 C290 327 311 320 323 303 C348.00 293.50 332.00 276.00 340.00 252.90 C347.00 232.60 369.00 213.70 384.00 206.00 C391.00 201.80 381.00 220.70 380.00 227.70 C372.00 259.90 402.00 273.90 422.00 297.00 C431 297 432 310 447 300 C467 287 481 261 497 248 C504 241 497 265 498 277 C495 321 515 348 535 375 C562 408 573 440 565 474 C552 530 513 562 473 595 C424 634 393 652 368 678 Z'],
  ['#ffca45', 'M368 657 C326 618 257 565 222 516 C199 481 185 440 196 410 C222 373 261 352 294 353 C318 349 345 327 359 297 C369 274 368 264 363 252 C355 234 387 263 395 285 C407 308 394 335 412 343 C433 354 464 341 488 360 C518 379 539 407 542 435 C547 491 509 533 468 571 C420 614 388 641 368 657 Z'],
] as const;

function prepareContour(d: string) {
  const parts = d.split(/(-?\d*\.?\d+)/g);
  return { prefixes: parts.filter((_, i) => i % 2 === 0), values: parts.filter((_, i) => i % 2 === 1).map(Number) };
}
export type FlameContour = ReturnType<typeof prepareContour>;
// Parse once, not HTML-style regex/match arrays on every animation frame.
export const SPICE_FLAMES = flameSources.map(([fill, d], index) => ({ fill, d, phase: index * 1.85, contour: prepareContour(d) }));

export function burningFlame(contour: FlameContour, time: number, energy: number, phase: number) {
  'worklet';
  let path = '';
  for (let i = 0; i < contour.values.length; i++) {
    const x = contour.values[i - i % 2], y = contour.values[i - i % 2 + 1];
    const weight = Math.max(0, Math.min(1, (678 - y) / 420));
    const delta = i % 2
      ? weight * (Math.sin(time * 4.1 + x * .025 - y * .018 + phase) * 8 + Math.sin(time * 2.7 + y * .02 + phase) * 3) * (1 + energy * .2)
      : weight * (Math.sin(time * 3.4 + y * .018 + x * .012 + phase) * 8 + Math.sin(time * 5.7 + y * .032 + phase) * 3) * (1 + energy * .25);
    path += contour.prefixes[i] + (contour.values[i] + delta).toFixed(2);
  }
  return path + contour.prefixes[contour.values.length];
}
