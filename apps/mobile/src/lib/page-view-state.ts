import {sessionEpoch,sessionUserId,subscribeSessionIdentity} from './session-lifecycle';

// Deliberately in memory. No text, permissions, media, business state or drafts.
type Position={x:number;y:number};
const positions=new Map<string,Position>();
let activeScope='';
subscribeSessionIdentity(()=>{positions.clear();activeScope='';});
export function listViewport(scope:string,list:string,layout:string){
  const epoch=sessionEpoch();
  const owns=()=>!!sessionUserId() && scope.split(':')[0]===sessionUserId() && sessionEpoch()===epoch;
  if(!owns())return {};
  if(activeScope!==scope){positions.clear();activeScope=scope;}
  const key=JSON.stringify([list,layout]);
  const remember=({nativeEvent:{contentOffset,contentSize,layoutMeasurement}}:{
    nativeEvent:{contentOffset:Position;contentSize:{width:number;height:number};layoutMeasurement:{width:number;height:number}}
  })=>{
    if(!owns()||scope!==activeScope)return;
    const x=Math.max(0,Math.min(contentOffset.x,contentSize.width-layoutMeasurement.width));
    const y=Math.max(0,Math.min(contentOffset.y,contentSize.height-layoutMeasurement.height));
    if(!Number.isFinite(x+y))return;
    positions.delete(key);
    if(x||y)positions.set(key,{x,y});
    while(positions.size>32)positions.delete(positions.keys().next().value!);
  };
  return {contentOffset:positions.get(key),onMomentumScrollEnd:remember,onScrollEndDrag:remember};
}
