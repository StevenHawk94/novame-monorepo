type Rect={x:number;y:number;width:number;height:number};
export type EditorKeyboard={screenX:number;screenY:number;width:number;height:number};
/** Cold estimates only; calibrated frames are reused on the next visit. */
export function loveNoteKeyboardBudget(height:number,tablet=false,android=false){
  if(tablet)return Math.min(420,height*.4);
  // Android's docked IME includes its toolbar, suggestions and navigation
  // area. Reserve these on the FIRST visit too, before a calibration exists.
  if(android)return height<=700?height*.5:height<=850?Math.min(390,height*.46):Math.min(410,height*.44);
  return height<=700?height*.42:height<=850?Math.min(340,height*.4):Math.min(360,height*.39);
}
/** Reader grows only inside its original full-page budget. The lower bound
 * matches the compact/regular composer chrome, not a full-screen empty paper. */
export function loveNoteReadPaperLayout({fullHeight,editorHeight,pageHeight,fromHeight,footerHeight,bottomInset,contentHeight}:{
  fullHeight:number;editorHeight:number;pageHeight:number;fromHeight:number;footerHeight:number;bottomInset:number;contentHeight:number;
}){
  const compact=editorHeight<500;
  const header=Math.max(0,fullHeight-pageHeight);
  const composeChrome=(compact?8+8+48+3*8:16+12+60+3*15)+24+20;
  const max=Math.max(1,pageHeight-20-bottomInset-fromHeight-footerHeight-32-4);
  const min=Math.min(max,Math.max(48,editorHeight-Math.max(0,header-(compact?12:0))-composeChrome));
  const height=Math.min(max,Math.max(min,Math.ceil(contentHeight)+40));
  return{min,max,height,scroll:contentHeight+40>height+1};
}
/** Reserve docked keyboard overlap only. Android's already-resized window
 * must not subtract the keyboard again; floating keyboards do not shrink it. */
export function loveNoteKeyboardInset(frame:Rect,keyboard?:EditorKeyboard|null){
  if(!keyboard||keyboard.height<=0||keyboard.width<frame.width*.65)return 0;
  if(keyboard.screenX>=frame.x+frame.width||keyboard.screenX+keyboard.width<=frame.x)return 0;
  if(keyboard.screenY+keyboard.height<frame.y+frame.height-2)return 0;
  return Math.max(0,Math.min(frame.height,frame.y+frame.height-keyboard.screenY));
}
