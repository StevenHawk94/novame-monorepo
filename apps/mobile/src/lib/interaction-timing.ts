/** Bounded, local-only diagnostics. No params, content, user IDs or telemetry. */
type Phase = 'handler' | 'dispatch' | 'commit' | 'transitionStart' | 'transitionEnd';
type Sample = { sequence: number; touch: number; target: string; releaseAt: number | null; phases: Partial<Record<Phase, number>> };
let releaseAt: number | null = null, sequence = 0, touch = 0;
const samples: Sample[] = [];
export function recordTouchStart() { touch++;releaseAt=null;lastRelease=null; }
// This is JS event receipt time, not a claim of native/physical touch latency.
export function recordTouchRelease() {
  lastRelease=monotonic();releaseAt = Date.now();const sample=samples[samples.length-1];
  if(sample?.touch===touch)sample.releaseAt=releaseAt;
}
export function beginInteractionTiming(target: string) {
  const now = Date.now();
  samples.push({ sequence: ++sequence, touch, target: target.split('?')[0],
    releaseAt: releaseAt !== null && now - releaseAt < 1000 ? releaseAt : null, phases: { handler: now } });
  if (samples.length > 64) samples.shift();
}
export function markInteractionTiming(phase: Phase) {
  const sample = samples[samples.length - 1];
  if (sample && Date.now() - sample.phases.handler! < 15_000 && sample.phases[phase] === undefined)
    sample.phases[phase] = Date.now();
}
export function getInteractionTimings() { return samples.map(row => ({ ...row, phases: { ...row.phases } })); }

type VisualSample={page:string;commitFromReleaseMs?:number;twoFramesMs:number};
const visualSamples:VisualSample[]=[];
const monotonic=()=>globalThis.performance?.now?.()??Date.now();
let lastRelease:number|null=null;
// JS frame opportunity only. Native display and readiness are separate facts.
export function startPageSample(page:string){
  const start=monotonic(),delta=lastRelease===null?undefined:start-lastRelease;
  lastRelease=null;
  return ()=>{
    visualSamples.push({page,commitFromReleaseMs:delta!==undefined&&delta>=0&&delta<1500?Math.round(delta):undefined,
      twoFramesMs:Math.round(Math.max(0,monotonic()-start))});
    if(visualSamples.length>64)visualSamples.shift();
  };
}
export function pageSamples(){return visualSamples.map(row=>({...row}));}
