type Data={note7?:unknown,type?:unknown;surpriseId?:unknown;messageId?:unknown;sessionId?:unknown;roundId?:unknown;touchLive?:unknown;pairVersion?:unknown};
export function systemNotificationDestination(data:Data|null|undefined){
 if(data?.type==='plushie_touch'&&typeof data.messageId==='string'&&/^[0-9a-f-]{36}$/i.test(data.messageId))return data.note7===true&&typeof data.pairVersion==='string'&&/^[a-f0-9]{32}$/i.test(data.pairVersion)?{pathname:'/(main)/plushie-touch',params:{mode:'note7',messageId:data.messageId,pairVersion:data.pairVersion}}:data.touchLive===true?{pathname:'/(main)/plushie-touch',params:{mode:'live',messageId:data.messageId,...(typeof data.pairVersion==='string'&&/^[a-f0-9]{32}$/i.test(data.pairVersion)?{pairVersion:data.pairVersion}:{})}}:
  {pathname:'/(main)/burrow-detail',params:{section:'partner_room',messageId:data.messageId}};
 if(data?.type==='tame_update'&&typeof data.sessionId==='string'&&/^[a-f0-9-]{36}$/i.test(data.sessionId)&&typeof data.pairVersion==='string'&&/^[a-f0-9]{32}$/.test(data.pairVersion))return {pathname:'/(main)/tame-enemy',params:{sessionId:data.sessionId,pairVersion:data.pairVersion}};
 if(data?.type==='press_pass_nudge'&&typeof data.roundId==='string'&&/^[a-f0-9-]{36}$/i.test(data.roundId))return {pathname:'/(main)/press-pass',params:{roundId:data.roundId}};
 if(data?.type==='date_ideas_invite'||data?.type==='date_ideas_result'){
  if(typeof data.roundId==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(data.roundId))
   return {pathname:'/(main)/date-ideas',params:{roundId:data.roundId}};
  return null;
 }
 if(data?.type==='game_invite'||data?.type==='game_ready'){if(typeof data.sessionId==='string')return{pathname:'/(main)/game-room',params:{sessionId:data.sessionId,...(data.type==='game_ready'?{result:'1'}:{})}};return null;}
 if(data?.type==='affection_received')return{pathname:'/(main)/(tabs)',params:{screen:'index'}};
 if(data?.type==='surprise_received'&&typeof data.surpriseId==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.surpriseId))
  return {pathname:'/(main)/surprise-window',params:{id:data.surpriseId}};
 if(data?.type==='adventure_reminder'||data?.type==='adventure_invite'||data?.type==='adventure_completed')return{pathname:'/(main)/(tabs)',params:{screen:'index'}};
 if(data?.type==='gift_received')return{pathname:'/(main)/burrow-detail',params:{section:'shop'}};
 if(data?.type==='partner_daily_moment')return{pathname:'/(main)/burrow-detail',params:{section:'moments'}};
 return null;
}
