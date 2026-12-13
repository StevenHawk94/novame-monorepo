export function memoriesRoomLayout(width:number,height:number,fontScale=1,topInset=0,bottomInset=0){
  const margin=Math.min(24,Math.max(12,width*.04));
  const top=topInset+58;
  const page={left:margin,top,width:Math.max(1,width-2*margin),height:Math.max(1,height-top-bottomInset-8)};
  const scale=Math.max(1,fontScale);
  const historyPageSize=Math.max(1,Math.min(5,Math.floor((page.height-88*scale)/(72+60*scale))));
  return {page,historyPageSize};
}
