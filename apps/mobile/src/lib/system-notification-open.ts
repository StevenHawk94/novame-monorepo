import {AppState} from 'react-native';
import {getBurrowSnapshot,refreshBurrow,subscribeBurrowSnapshot} from './burrow-store';
import {sessionEpoch,sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {notificationScope as releaseRoomScope} from './notification-content-version';
export type NotificationOpenData={note7?:unknown,type?:unknown;recipientUserId?:unknown;messageId?:unknown;sessionId?:unknown;roundId?:unknown;surpriseId?:unknown;eventId?:unknown;adventureId?:unknown;partyId?:unknown;touchLive?:unknown};
let cancel:()=>void=()=>{};let last='';
/** Tap intent only, never a read receipt or an authorization source. Navigation
 * does not await this work. Existing domain caches own every prepared result. */
export function prioritizeSystemNotification(data:NotificationOpenData|null|undefined){
 if(!data||data.recipientUserId&&data.recipientUserId!==sessionUserId())return;
 const id=JSON.stringify([sessionEpoch(),data.type,data.messageId,data.sessionId,data.roundId,data.surpriseId,data.eventId,data.adventureId,data.partyId]);
 if(last===id)return;cancel();last=id;
 const epoch=sessionEpoch(),owner=sessionUserId();let stopped=false,started=false,unsubscribe=()=>{};
 const timer=setTimeout(()=>{stopped=true;unsubscribe();if(last===id)last='';},15000);
 cancel=()=>{stopped=true;clearTimeout(timer);unsubscribe();};
 const prepare=()=>{
  const snapshot=getBurrowSnapshot(),d=snapshot.data;
  if(started||stopped||epoch!==sessionEpoch()||owner!==sessionUserId()||AppState.currentState!=='active'
    ||snapshot.pairInvalidated||!d||d.profile.id!==owner||d.partner&&!d.pairAccessVerified)return;
  started=true;unsubscribe();const scope=releaseRoomScope(d);
  const current=()=>!stopped&&epoch===sessionEpoch()&&sessionUserId()===owner&&!!getBurrowSnapshot().data
    &&!getBurrowSnapshot().pairInvalidated&&releaseRoomScope(getBurrowSnapshot().data!)===scope&&(!d.partner||getBurrowSnapshot().data!.pairAccessVerified===true);
  void (async()=>{
   if(data.type==='game_ready'||data.type==='game_invite'){
    if(typeof data.sessionId!=='string')return;
    const [{gameSession},{cacheGameSession},{reconcileLocalGame}]=await Promise.all([import('./burrow-game-room-api'),import('./burrow-game-room-cache'),import('./burrow-game-local')]);
    const value=await gameSession(data.sessionId);if(current())cacheGameSession(reconcileLocalGame(value,scope),Date.now(),scope);
   }else if(data.type==='tame_update'){
    const room=await import('./tame-together');if(current())room.syncTame();
   }else if(data.type==='press_pass_nudge'){
    const room=await import('./press-pass');if(current())await room.refreshPress();
   }else if(data.type==='date_ideas_invite'||data.type==='date_ideas_result'){
    const ideas=await import('./date-ideas');
    if(current()&&d.pairVersion&&ideas.dateRoundId(data.roundId))await ideas.loadDateRound(d.pairVersion,data.roundId);
   }else if(data.type==='plushie_touch'&&typeof data.messageId==='string'){
    const touch=await import('./plushie-touch-store');if(!current()||!d.partner||!d.pairVersion)return;
    touch.setPlushieTouchScope({user:owner!,partner:d.partner.id,pair:d.pairVersion});
    if(data.note7===true){const notes=await import('./touch-notes');if(current())await notes.syncNotes();}
    else if(data.touchLive===true)await touch.refreshPlushieTouch();
    else await Promise.all([touch.prepareTouchMessage(data.messageId,{direct:true}),touch.refreshPlushieTouch()]);
   }else if(data.type==='surprise_received'&&typeof data.surpriseId==='string'&&d.partner&&d.pairVersion){
    const [{loadSurpriseMedia},{refreshSurpriseInbox}]=await Promise.all([import('./surprise-api'),import('./surprise-inbox')]);
    if(!current())return;
    // Start the exact media download without waiting for the inbox metadata.
    await Promise.all([loadSurpriseMedia(owner!,d.pairVersion,data.surpriseId),refreshSurpriseInbox(scope)]);
   }else if(data.type==='affection_received'||['adventure_completed','adventure_invite','adventure_reminder'].includes(String(data.type))){
    // These small records are part of authenticated bootstrap, with no separate
    // content-read endpoint. Reuse its in-flight refresh, never invent a local
    // unread/arrival fact from the notification.
    await refreshBurrow({silent:true});
    if(current()&&data.type==='adventure_completed'){
     const latest=getBurrowSnapshot().data!;
     if(latest.activeAdventure?.id===data.adventureId){const {warmAdventureCompletion}=await import('./adventure-prefetch');await warmAdventureCompletion(latest);}
    }
   }
  })().catch(()=>{if(last===id)last='';/* Destination retry retains the event. */}).finally(()=>{clearTimeout(timer);});
 };
 unsubscribe=subscribeBurrowSnapshot(prepare);prepare();
 // Reuse the startup in-flight read; don't wait for a debounced Home refresh.
 if(!started)void refreshBurrow({silent:true}).catch(()=>{});
}
subscribeSessionIdentity(()=>{cancel();last='';});
