export const SYSTEM_NOTIFICATION_TYPES=['tame_update','press_pass_nudge','game_ready','game_invite','affection_received','surprise_received','adventure_reminder','adventure_invite','plushie_touch','gift_received','adventure_completed','partner_daily_moment','date_ideas_invite','date_ideas_result']
export function systemNotificationCopy(type,payload={},name){
 const partner=typeof name==='string'&&name.trim()?name.replace(/[\r\n\t]/g,' ').trim().slice(0,80):'Your partner'
 if(type==='tame_update')return{title:'Tame Together',body:['start','more'].includes(payload.kind)?partner+' could use a little comfort.':partner+' sent you a message.',data:{type,sessionId:payload.sessionId,pairVersion:payload.pairVersion}}
 if(type==='press_pass_nudge')return{title:'Press or Pass',body:`${partner} made a choice. Will you press the button?`,data:{type,roundId:payload.roundId,pairVersion:payload.pairVersion}}
 if(type==='game_ready')return{title:'Game Room',body:'Your results are ready to see!',data:{type,route:'game_room',sessionId:payload.sessionId}}
 if(type==='date_ideas_invite'||type==='date_ideas_result')return{title:'Date Ideas',
  body:type==='date_ideas_invite'?`${partner} finished picking date ideas. Your turn!`:'Your Date Ideas results are ready!',
  data:{type,route:'date_ideas',roundId:payload.roundId}}
 if(type==='game_invite')return{title:'Game Room',body:`${partner} finished a game. It’s your turn to play!`,data:{type,route:'game_room',sessionId:payload.sessionId}}
 if(type==='affection_received')return{title:`${partner} sent you some love ❤️`,body:'Open to see it.',data:{type,route:'affection',eventId:payload.eventId}}
 if(type==='surprise_received')return{title:`${partner} left you a surprise 🎁`,body:'Tap to see what it is.',data:{type,route:'surprise',surpriseId:payload.surpriseId}}
 if(type==='adventure_reminder')return{title:'Adventure time?',body:'Log your day and take your bunny exploring.',data:{type,route:'adventure',localDate:payload.localDate}}
 if(type==='adventure_invite')return{title:'Adventure',body:`${partner} invited you to team up. Log your day to join the adventure.`,data:{type,route:'adventure',partyId:payload.partyId}}
 if(type==='plushie_touch'&&payload.note7===true)return{title:'Touch Note',body:`${partner} sent you a Touch Note. Tap to feel it.`,data:{type,messageId:payload.messageId,note7:true,pairVersion:payload.pairVersion}}
 if(type==='plushie_touch'&&payload.live===true)return{
  title:`${partner} is sending you some touches💗💗💗`,
  data:{type,route:'plushie_touch',messageId:payload.messageId,touchLive:true,pairVersion:payload.pairVersion},
 }
 if(type==='plushie_touch')return{title:`A touch from ${partner} ❤️`,body:'Tap to feel their love.',data:{type,route:'plushie_touch',messageId:payload.messageId}}
 if(type==='gift_received')return{title:`A gift from ${partner} 🎁`,body:'Tap to open your gift.',data:{type,route:'gifts',giftId:payload.giftId}}
 if(type==='adventure_completed')return{title:'Your bunny is back!',body:'Your adventure rewards are ready to collect.',data:{type,route:'adventure',adventureId:payload.adventureId}}
 if(type==='partner_daily_moment')return{title:`A moment from ${partner}`,body:'Your partner shared a little of their day.',data:{type,route:'moments',recordId:payload.recordId}}
 return null
}
