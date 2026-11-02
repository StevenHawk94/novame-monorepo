import {sessionUserId} from './session-lifecycle';

type RoomPresentation={profile:{id:string};partner?:{id:string}|null;pairVersion?:string|null;roomPhotoCacheScope?:string};
export const roomPhotoPresentationScope=(data:RoomPresentation)=>`${data.profile.id}:${data.partner?.id??''}:${data.pairVersion??''}`;
/** Last-observed room appearance only. Never an authorization token for new
 * downloads, writes, Plus, games, messages or any other shared feature. */
export function canPresentCachedPartnerRoom(data:RoomPresentation|null|undefined){
 return !!data&&data.profile.id===sessionUserId()&&!!data.partner&&!!data.pairVersion
  &&data.roomPhotoCacheScope===roomPhotoPresentationScope(data);
}
