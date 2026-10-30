type Rect={x:number;y:number;width:number;height:number};
export type EditorKeyboard={screenX:number;screenY:number;width:number;height:number};
/** Reserve docked keyboard overlap only. Android's already-resized window
 * must not subtract the keyboard again; floating keyboards do not shrink it. */
export function loveNoteKeyboardInset(frame:Rect,keyboard?:EditorKeyboard|null){
  if(!keyboard||keyboard.height<=0||keyboard.width<frame.width*.65)return 0;
  if(keyboard.screenX>=frame.x+frame.width||keyboard.screenX+keyboard.width<=frame.x)return 0;
  if(keyboard.screenY+keyboard.height<frame.y+frame.height-2)return 0;
  return Math.max(0,Math.min(frame.height,frame.y+frame.height-keyboard.screenY));
}
