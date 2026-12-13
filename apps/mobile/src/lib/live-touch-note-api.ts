import {validLiveTouchBeats,type LiveTouchBeat} from '@novame/domain';
import {apiClient} from './api';

export type LiveTouchReceipt={id:string;startedAt:string;endsAt:string;sealsArchive?:true};
export type LiveTouchDetail=LiveTouchReceipt&{
 serverNow:string;readAt:string|null;status:'live'|'settling'|'complete';beats:LiveTouchBeat[];next:number;
 archive?:'sealed'|'partial'|'legacy';total?:number;
};
export function isLiveTouchArchive(detail:LiveTouchDetail){
 return detail.status==='complete'&&validLiveTouchBeats(detail.beats)&&detail.beats[0][0]===0&&detail.next===detail.beats.length&&
  (detail.archive!=='sealed'||detail.total===detail.next);
}
const path='/api/vnext/plushie-touch/live';
export function liveTouchState<T>(pair:string){return apiClient.get<T>(`${path}?pair=${pair}`);}
export function readLiveTouch(pair:string,id:string,from=0,signal?:AbortSignal){
 return apiClient.get<LiveTouchDetail>(`${path}?pair=${pair}&id=${id}&from=${from}`,{signal});
}
export function recoverLiveTouchReceipt(pair:string,id:string,signal:AbortSignal){
 return apiClient.get<LiveTouchReceipt|null>(`${path}?pair=${pair}&receipt=${id}`,{signal});
}
export function startLiveTouch(payload:{id:string;pair:string;toy:string;photo:string;beats:LiveTouchBeat[]},signal:AbortSignal){
 return apiClient.post<LiveTouchReceipt>(path,{action:'start',sealArchive:true,...payload},{signal});
}
export function appendLiveTouch(payload:{id:string;pair:string;first:number;beats:LiveTouchBeat[]},signal:AbortSignal){
 return apiClient.post<{next:number}>(path,{action:'append',...payload},{signal});
}
export function sealLiveTouch(id:string,pair:string,total:number,signal:AbortSignal){
 return apiClient.post<{total:number}>(path,{action:'seal',id,pair,total},{signal});
}
export function markLiveTouchSeen(pair:string,id:string){return apiClient.post(path,{action:'seen',pair,id});}
