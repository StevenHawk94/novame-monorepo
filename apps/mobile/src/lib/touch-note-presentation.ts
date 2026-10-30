export const TOUCH_NOTE_INTRO='Rub, pull, squeeze, and bonk your plushie. Every move is saved as a Touch Note and sent to your partner, so they can see and feel it through vibration in your room, just the way you played.';
export function touchNoteEntryCopy(quota:boolean,plus:boolean){
 return quota?{body:plus?'You’ve already sent a Touch Note today. Your next one unlocks tomorrow.':'You’ve used your free Touch Note for this month. Get Plus to send one every day.',button:plus?'OK':'Get Plus',footer:''}
  :{body:TOUCH_NOTE_INTRO,button:'Start',footer:plus?'1 Touch Note left today.':'1 Touch Note left this month.'};
}
