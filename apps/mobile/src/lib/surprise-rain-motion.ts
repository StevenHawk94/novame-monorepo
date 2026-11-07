export const SURPRISE_RAIN_COUNT=20;
export const SURPRISE_RAIN_PERIOD=3100;
/** Constant arrival spacing with bounded speed variation INSIDE each fall.
 * Independent-duration loops drift into waves; this shared cycle never does. */
export function surpriseRainProgress(elapsed:number,index:number,count=20){
 'worklet';
 const phase=(index*17%count)/count;
 const p=((elapsed/SURPRISE_RAIN_PERIOD+phase)%1+1)%1;
 const variation=((index*7%9)-4)*.03;
 return {phase:p,travel:p+variation*Math.sin(2*Math.PI*p)/(2*Math.PI)};
}
