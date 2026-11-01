// Deterministic movement traces; golden hits were captured from the original
// React/JS component before moving qualification into the UI runtime.
exports.traces=()=>Array.from({length:64},(_,seed)=>{
 let random=seed+1;const rng=()=>{random=(Math.imul(random,1664525)+1013904223)>>>0;return random/4294967296;};
 const target=seed%8===0?null:{x:70,y:80,width:170,height:220},events=[];let x=seed%4===0?150:15,y=170,at=10000;
 for(let n=0;n<500;n++){
  const oldX=x,oldY=y;at+=8+Math.floor(rng()*24);
  if(seed%4===0){x+= (rng()-.5)*9;y+=(rng()-.5)*9;} // jitter, no attacks
  else if(seed%4===1){x=155+Math.sin(n*.28)*145;y=170+Math.cos(n*.13)*70;}
  else if(seed%4===2){x=155+Math.sin(n*.43)*80;y=170+Math.cos(n*.21)*85;} // inside reversals
  else{x=rng()*330;y=rng()*420;} // fast jumps across the box
  const dt=events.length?at-events.at(-1).at:16;events.push({x,y,at,vx:(x-oldX)*1000/dt,vy:(y-oldY)*1000/dt});
 }
 return {target,events};
});
