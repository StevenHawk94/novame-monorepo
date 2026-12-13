export const TOUCH_NOTE_INTRO='Tap, rub, squeeze, and bonk your plushie. Every move is saved as a Touch Note and sent to your partner, so they can see and feel it through vibration in your room, just the way you played.';
export function touchNoteEntryCopy(quota:boolean,plus:boolean,live=false){
 if(live)return quota
  ? {body:plus?'You’ve already sent a Touch Note today. Your next one unlocks tomorrow.':'You’ve used your Touch Note for this week. Your next one unlocks Monday. Get Plus to send one every day.',button:plus?'OK':'Get Plus',footer:''}
  : {body:'Tap, rub, squeeze, or bonk your plushie to send a Touch Note. Your partner can feel it in real time or replay it later.',button:'Start',footer:plus?'1 Touch Note left today.':'1 Touch Note left this week.'};
 return quota?{body:plus?'You’ve already sent a Touch Note today. Your next one unlocks tomorrow.':'You’ve used your free Touch Note for this month. Get Plus to send one every day.',button:plus?'OK':'Get Plus',footer:''}
  :{body:TOUCH_NOTE_INTRO,button:'Start',footer:plus?'1 Touch Note left today.':'1 Touch Note left this month.'};
}

export function touchNoteEntryCopyV7(quota:boolean,sendPlus:boolean,guide:boolean,reset:string){
 return quota?{
  body:sendPlus?`You’ve used all 1,000 seconds this month. Your Touch Note time resets on ${reset}.`:'You’ve used all 60 seconds this month. Get Plus for 1,000 seconds of Touch Notes every month.',
  button:sendPlus?'OK':'Get Plus',footer:''}:{
  body:'Choose a heart, then tap, rub, squeeze, or bonk your plushie. Pause and tap the heart to send. Your partner can feel your touches through vibrations when they play your note.',
  button:'Start',footer:guide?`${sendPlus?'1,000':'60'} seconds each month.`:''};
}
