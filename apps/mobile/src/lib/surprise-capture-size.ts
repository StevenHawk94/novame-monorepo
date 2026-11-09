/** Select a real device preset, never invent an unsupported capture resolution. */
export function surpriseCaptureSize(sizes: readonly string[]): string | undefined {
  const numeric=sizes.flatMap(value=>{
    const match=/^(\d+)x(\d+)$/.exec(value);if(!match)return [];
    const w=Number(match[1]),h=Number(match[2]);if(!w||!h)return [];
    return [{value,long:Math.max(w,h),short:Math.min(w,h)}];
  });
  // Prefer the smallest usable preset in our 1024–1600 budget. Do not select
  // VGA merely to meet latency: the face and hair still need enough pixels.
  const suitable=numeric.filter(s=>s.long>=1024&&s.long<=1600&&s.short>=720);
  if(suitable.length)return suitable.sort((a,b)=>a.long-b.long||b.short-a.short)[0].value;
  const larger=numeric.filter(s=>s.long>=1024&&s.short>=720).sort((a,b)=>a.long-b.long||b.short-a.short);
  if(larger.length)return larger[0].value;
  return undefined; // Device fallback; native decoding remains bounded to 1024.
}
