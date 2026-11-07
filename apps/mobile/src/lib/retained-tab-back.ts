/** Presentation-only exit owner. Never bypass a native child or flow guard. */
let exit:(()=>boolean)|undefined;
export function registerRetainedTabBack(handler:()=>boolean){
 exit=handler;return()=>{if(exit===handler)exit=undefined;};
}
export function requestRetainedTabBack(){return exit?.()??false;}
