type Data={type?:unknown;surpriseId?:unknown;messageId?:unknown;sessionId?:unknown};
export function systemNotificationDestination(data:Data|null|undefined){
 if(data?.type==='plushie_touch'&&typeof data.messageId==='string'&&/^[0-9a-f-]{36}$/i.test(data.messageId))return{pathname:'/(main)/burrow-detail',params:{section:'partner_room',messageId:data.messageId}};
 if(data?.type==='game_invite'||data?.type==='game_ready'){if(typeof data.sessionId==='string')return{pathname:'/(main)/game-room',params:{sessionId:data.sessionId,...(data.type==='game_ready'?{result:'1'}:{})}};return null;}
 if(data?.type==='affection_received')return{pathname:'/(main)/(tabs)',params:{screen:'index'}};
 if(data?.type==='surprise_received'&&typeof data.surpriseId==='string'&&/^[0-9a-f-]{36}$/i.test(data.surpriseId))return{pathname:'/(main)/(tabs)',params:{screen:'index'}};
 if(data?.type==='adventure_reminder'||data?.type==='adventure_invite'||data?.type==='adventure_completed')return{pathname:'/(main)/(tabs)',params:{screen:'index'}};
 if(data?.type==='gift_received')return{pathname:'/(main)/burrow-detail',params:{section:'shop'}};
 if(data?.type==='partner_daily_moment')return{pathname:'/(main)/burrow-detail',params:{section:'moments'}};
 return null;
}
