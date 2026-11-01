import {BURROW_MOTION,coinArrivalTiming} from './burrow-motion';
type Feedback = { now(): number; isActive(): boolean; pulse(): unknown; play(): unknown; stopSound(): unknown;
  sequence?(id:string,ageMs:number):boolean; stopSequence?():unknown };
export const COIN_FLIGHT_PULSES = BURROW_MOTION.coinParticles;

/** One bounded timer for the whole flight, not a JS animation driver. Absolute
 * deadlines skip missed pulses rather than bursting/catching up after a stall. */
export function createCoinFlightFeedback(deps: Feedback) {
  let timer: ReturnType<typeof setTimeout> | undefined, generation = 0, lastId: string | undefined;
  const safely = (action: () => unknown) => { try { void Promise.resolve(action()).catch(() => {}); } catch {} };
  const clearPulses = () => { generation++; clearTimeout(timer); timer = undefined; };
  const stopPulses = () => { clearPulses();if(deps.stopSequence)safely(deps.stopSequence); };
  const stop = () => { stopPulses(); safely(deps.stopSound); };
  return {
    start(id: string, duration: number, startedAt = deps.now()) {
      if (lastId === id) return;
      lastId = id; clearPulses();safely(deps.stopSound);
      if (!deps.isActive() || !Number.isFinite(duration) || duration <= 0) return;
      const token = generation, start = startedAt, scale=duration/coinArrivalTiming(0).flightEnd;
      const first=BURROW_MOTION.coinFlight*scale,interval=BURROW_MOTION.coinStagger*scale;
      // React's commit/effect can arrive a few frames after the shared flight
      // anchor. Keep the cue while coins are travelling, not an arbitrary 40ms
      // window. Never replay it once arrivals (or the balance hold) have begun.
      if(deps.now()-start<first)safely(deps.play);
      // Schedule all seven impacts once in native code; no per-arrival JS
      // dispatch or 25ms JS deadline. Older native binaries retain fallback.
      if(deps.sequence?.(id,Math.max(0,deps.now()-start)))return;
      const tick = (index: number) => {
        timer = undefined;
        if (token !== generation || !deps.isActive()) { stop(); return; }
        const age = Math.max(0, deps.now() - start);
        const due=first+index*interval;
        // Native timers have integer resolution while the animation anchor is
        // fractional. An early callback has not consumed this coin's slot.
        if(age<due){timer=setTimeout(()=>tick(index),Math.max(1,Math.ceil(due-age)));return;}
        // At most one request per live slot. Never repay missed sensations.
        // Apply the same sub-frame tolerance to the final landing; testing
        // age>duration first used to drop it for even 0.1ms of normal jitter.
        if (age-due<interval/2) safely(deps.pulse);
        const next = Math.max(index + 1, Math.ceil((age-first) / interval));
        if (next < COIN_FLIGHT_PULSES) timer = setTimeout(() => tick(next), Math.max(1,Math.ceil(start + first+next * interval - deps.now())));
      };
      const age=Math.max(0,deps.now()-start),index=Math.max(0,Math.ceil((age-first)/interval));
      if(index<COIN_FLIGHT_PULSES)timer=setTimeout(()=>tick(index),Math.max(1,Math.ceil(start+first+index*interval-deps.now())));
    },
    stopPulses,
    stop,
  };
}
