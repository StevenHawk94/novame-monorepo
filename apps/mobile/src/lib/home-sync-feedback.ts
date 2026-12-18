/** Home owns only confirmed recovery needs. Transient sync failures (even
 * before the first snapshot) retry in the store. Commands belong to the
 * initiating feature: a Home read cannot confirm or replay a command. */
export function homeSyncFeedback({error,errorOrigin,syncError}:{
  error:string|null;errorOrigin?:'read'|'action'|null;syncError:string|null;
}){
  const code=errorOrigin==='read'?error:syncError;
  const banner=code&&['Unauthorized','auth_refresh_failed','not_paired','feature_disabled'].includes(code)?code:null;
  return {banner};
}
