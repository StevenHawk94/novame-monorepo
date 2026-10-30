import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Keyboard,Platform,type KeyboardEvent,type View} from 'react-native';
import {useAppWindowGeometry} from './app-viewport';
import {sessionEpoch} from './session-lifecycle';
import {loveNoteKeyboardInset,type EditorKeyboard} from './love-note-editor-layout';

// Geometry only, in memory, bounded. No user data, persistent keys, hidden
// inputs/pages, additional focus owner, or dependency on a network response.
const previousInsets=new Map<string,number>();
export function useLoveNoteEditorLayout(enabled:boolean,focused:boolean,scope:string){
  const geometry=useAppWindowGeometry(),ref=useRef<View|null>(null),mounted=useRef(true);
  const [bounds,setBounds]=useState(()=>({x:geometry.left,y:geometry.top,width:geometry.width,height:geometry.height}));
  const initialKeyboard=()=>{const keyboard=Keyboard.metrics?.();return{keyboard,shown:!!Keyboard.isVisible?.()&&!!keyboard&&keyboard.height>0&&keyboard.screenY<geometry.top+geometry.height};};
  const [state,setState]=useState<{keyboard?:EditorKeyboard;shown:boolean}>(initialKeyboard);
  const key=`${geometry.nativeWidth}:${geometry.nativeHeight}`;
  const measure=useCallback(()=>ref.current?.measureInWindow((x,y,width,height)=>{
    if(mounted.current&&width>0&&height>0)setBounds(old=>old.x===x&&old.y===y&&old.width===width&&old.height===height?old:{x,y,width,height});
  }),[]);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useLayoutEffect(()=>{measure();},[measure,geometry.width,geometry.height,geometry.left,geometry.top]);
  useLayoutEffect(()=>{
    if(!enabled||!focused)return;
    const epoch=sessionEpoch();let alive=true;
    const valid=()=>alive&&epoch===sessionEpoch();
    setState(initialKeyboard());
    const change=(event:KeyboardEvent)=>{if(valid()){setState(old=>({...old,keyboard:event.endCoordinates}));measure();}};
    const show=(event:KeyboardEvent)=>{if(valid()){setState({keyboard:event.endCoordinates,shown:true});measure();}};
    const hide=()=>{if(valid()){setState(old=>old.shown?{shown:true}:old);measure();}};
    const subscriptions=[Keyboard.addListener('keyboardWillChangeFrame',change),Keyboard.addListener('keyboardDidShow',show),Keyboard.addListener('keyboardDidHide',hide)];
    return()=>{alive=false;subscriptions.forEach(s=>s.remove());};
  },[enabled,focused,scope,measure]);
  const actual=loveNoteKeyboardInset(bounds,state.keyboard);
  useEffect(()=>{
    if(enabled&&actual>0&&(Platform.OS!=='ios'||geometry.width>=650||actual>=160)){if(previousInsets.size>=4&&!previousInsets.has(key))previousInsets.clear();previousInsets.set(key,actual);}
  },[enabled,state.shown,actual,key]);
  // Cold phone entry reserves a compact editing envelope before the OS reports
  // the real keyboard frame. It is layout only, never a wait/hidden input or a
  // claim to know a third-party keyboard. Tablets/floating/Android-resize use
  // their actual events; hardware keyboards can use the visible editor at once.
  const provisional=Platform.OS==='ios'&&geometry.width<650?Math.min(360,geometry.height*.4):0;
  // RN can retain a zero-height frame after the previous keyboard closes. It
  // is not the incoming editor's real layout and must not erase its reserve.
  // UIKit may emit a hide/zero frame while switching keyboard hosts even though
  // this editor remains first responder. Keep the phone's compact writing
  // surface throughout this route, even with a hardware keyboard; never turn
  // a transient hide/accessory-only frame into a full-height editor.
  const reserve=focused&&provisional>0?(previousInsets.get(key)??provisional):0;
  const inset=!enabled?0:Math.max(actual,reserve);
  return {ref,onLayout:measure,bottomInset:inset,ready:true,availableHeight:bounds.height-inset};
}
