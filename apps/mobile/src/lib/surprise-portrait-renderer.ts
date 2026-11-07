import {sessionEpoch} from './session-lifecycle';
/** New Surprise photos are transparent, finished head textures. The legacy
 * function name is retained for the existing preparation controller, but no
 * frame composition, snapshot or derived image is created during playback. */
export async function renderSurprisePortrait(_frame:string,photo:string,current:()=>boolean=()=>true,_destination?:string,_defaultFace=false){
 const epoch=sessionEpoch();if(!photo||!current()||epoch!==sessionEpoch())throw Error('session_changed');return photo;
}
