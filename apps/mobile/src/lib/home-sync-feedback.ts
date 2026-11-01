/** Presentation only: a cached room is not new authorization or a receipt. */
export function isRecoverableRoomRead(code:string|null){
  return code!==null&&['request_timeout','network_error','Internal error','major_update_bootstrap_failed'].includes(code);
}
export function homeSyncFeedback({hasRoom,error,errorOrigin,syncError,syncFailures}:{
  hasRoom:boolean;error:string|null;errorOrigin?:'read'|'action'|null;syncError:string|null;syncFailures?:number;
}){
  const hideReadBanner=hasRoom&&errorOrigin==='read'&&isRecoverableRoomRead(error);
  const banner=hideReadBanner?null:error;
  return{banner,notice:!banner&&hasRoom&&isRecoverableRoomRead(syncError)&&(syncFailures??0)>=2};
}
