import {useCallback,useEffect,useRef,useState} from 'react';
import {Keyboard,Platform,type KeyboardEvent,type View} from 'react-native';
import {useAppWindowGeometry} from './app-viewport';
import {sessionEpoch} from './session-lifecycle';
import {loveNoteKeyboardBudget,loveNoteKeyboardInset,type EditorKeyboard} from './love-note-editor-layout';

// Four geometry-only calibration slots. Never a page-ready or focus gate.
const previousInsets=new Map<string,number>();
export function useLoveNoteEditorLayout(enabled:boolean,focused:boolean,scope:string){
  const geometry=useAppWindowGeometry(),ref=useRef<View|null>(null),mounted=useRef(true);
  const envelope=useRef<{scope:string;width:number;height:number;key:string;editorHeight:number}|null>(null);
  const previous=envelope.current;
  // Android adjustResize changes height, not composition. Hold the writing
  // surface until a true width/orientation/scope change or a new visit.
  if(!previous||previous.scope!==scope||previous.width!==geometry.width){
    const key=`${geometry.nativeWidth}:${geometry.nativeHeight}:${geometry.width}`;
    const reserve=previousInsets.get(key)??loveNoteKeyboardBudget(geometry.height,geometry.nativeWidth>=600,Platform.OS==='android');
    envelope.current={scope,width:geometry.width,height:geometry.height,key,editorHeight:Math.max(1,geometry.height-reserve)};
  }
  const frozen=envelope.current!;
  const [bounds,setBounds]=useState(()=>({x:geometry.left,y:geometry.top,width:geometry.width,height:geometry.height}));
  const [keyboard,setKeyboard]=useState<EditorKeyboard|undefined>();
  const measure=useCallback(()=>ref.current?.measureInWindow((x,y,width,height)=>{
    if(mounted.current&&width>0&&height>0)setBounds(old=>old.x===x&&old.y===y&&old.width===width&&old.height===height?old:{x,y,width,height});
  }),[]);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{measure();},[measure,geometry.width,geometry.height,geometry.left,geometry.top]);
  useEffect(()=>{
    if(!enabled||!focused){setKeyboard(undefined);return;}
    setKeyboard(undefined);
    const epoch=sessionEpoch();let alive=true;
    const valid=()=>alive&&epoch===sessionEpoch();
    const change=(event:KeyboardEvent)=>{if(valid())setKeyboard(old=>old&&Object.keys(event.endCoordinates).every(k=>old[k as keyof EditorKeyboard]===event.endCoordinates[k as keyof EditorKeyboard])?old:event.endCoordinates);};
    const show=(event:KeyboardEvent)=>{
      if(!valid())return;change(event);
      // Calibrate the NEXT visit only; do not resize the current paper.
      const overlap=loveNoteKeyboardInset({x:geometry.left,y:geometry.top,width:geometry.width,height:frozen.height},event.endCoordinates);
      if(overlap>=160&&overlap<frozen.height*.65){
        if(previousInsets.size>=4&&!previousInsets.has(frozen.key))previousInsets.delete(previousInsets.keys().next().value!);
        previousInsets.set(frozen.key,overlap);
      }
    };
    const hide=()=>{if(valid())setKeyboard(undefined);};
    const subscriptions=[Keyboard.addListener('keyboardWillChangeFrame',change),Keyboard.addListener('keyboardDidShow',show),Keyboard.addListener('keyboardDidHide',hide)];
    return()=>{alive=false;subscriptions.forEach(s=>s.remove());};
  },[enabled,focused,scope,geometry.width,geometry.left,geometry.top,frozen]);
  const inset=enabled&&focused?loveNoteKeyboardInset(bounds,keyboard):0;
  const availableHeight=enabled?frozen.editorHeight:bounds.height;
  return {ref,onLayout:measure,bottomInset:inset,ready:true,availableHeight,editorHeight:frozen.editorHeight,overflow:enabled&&bounds.height-inset<availableHeight-1};
}
