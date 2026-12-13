/** Timings and curves transcribed from Burrow-Two-Stage-Motion (1).html.
 * Sampling builds native animation graphs once, never a JS frame loop. */
export const PRESS_MOTION = {ready:1850,leaveStart:300,leaveEnd:760,reveal:720,reaction:1850} as const;
export const easePress = (a:number,b:number,t:number) => {
 const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);
};
export const springPress = (t:number,damping=10,frequency=15) => {
 t=Math.max(0,t);return 1-Math.exp(-damping*t)*(Math.cos(frequency*t)+damping/frequency*Math.sin(frequency*t));
};
export function pressCurve(duration:number,fn:(ms:number)=>number){
 const count=Math.ceil(duration/16);const inputRange=Array.from({length:count+1},(_,i)=>duration*i/count);
 return {inputRange,outputRange:inputRange.map(fn),extrapolate:'clamp' as const};
}

// Distances are measured from avatar centers. Touch first, then release.
export const pressImpactMs=360;
export function pressApproach(ms:number,centerGap:number,diameter:number){
 return (centerGap-diameter)/2*(easePress(0,pressImpactMs,ms)-easePress(440,900,ms));
}
export function pressHop(ms:number){
 const u=Math.max(0,Math.min(1,(ms-380)/480));
 return -4*u*(1-u);
}
