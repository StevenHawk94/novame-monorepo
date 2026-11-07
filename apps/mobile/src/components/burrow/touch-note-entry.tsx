import {useEffect,useRef,useState} from 'react';
import { Text } from 'react-native';
import { Pressable } from '@/components/ui/feedback-pressable';
import {router} from 'expo-router';
import {useIsFocused} from '@react-navigation/native';
import {TOUCH_RULES,touchSendAllowed,touchSendHasPlus} from '@novame/domain';
import {usePlushieTouches,touchGuideSeen,acknowledgeTouchGuide,touchDraft,touchRecording,refreshPlushieTouch} from '@/lib/plushie-touch-store';
import {TouchNoteButton,TouchNoteDialog,TouchNoteIcon,touchNoteStyles as t} from './touch-note-ui';
import {TouchNoteEntryLabel} from './touch-note-entry-label';
import {touchNoteEntryCopy} from '@/lib/touch-note-presentation';
import {requirePartner} from '@/lib/partner-pairing';

/** Entry dialogs belong to the existing Plushie, not the recording route. */
export function TouchNoteEntry({scope,pairVersion}:{scope:string;pairVersion?:string}){
 const state=usePlushieTouches(),focused=useIsFocused();
 const [intent,setIntent]=useState<'check'|'guide'|'quota'|null>(null),[error,setError]=useState('');
 const current=useRef(scope),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);current.current=scope;
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 useEffect(()=>{setIntent(null);setError('');clearTimeout(timer.current);},[scope,focused]);
 const meta=state.scope===scope?state.meta:null;
 // The entry must admit the same recording protocol as the recorder, rather
 // than keeping a second hard-coded version when TOUCH_RULES advances.
 const ready=meta?.version===TOUCH_RULES.version&&touchSendAllowed(meta),available=ready&&!!meta?.remaining,sendPlus=touchSendHasPlus(meta);
 const copy=touchNoteEntryCopy(intent==='quota',sendPlus);
 const open=()=>{setIntent(null);router.push({pathname:'/(main)/plushie-touch',params:{mode:'record',pairVersion}});};
 useEffect(()=>{
  if(intent==='guide'&&ready&&!available){setIntent('quota');return;}
  if(intent!=='check'||!meta||!focused)return;
  if(!ready){setError('Touch Note is not ready. Please try again shortly.');return;}
  setError('');
  if(!available)setIntent('quota');else if(!touchGuideSeen())setIntent('guide');else open();
 },[intent,meta,focused,ready,available]);
 function press(){
  // Presentation is available with a personal photo, but no recording/allowance
  // logic runs until the shared relationship controller admits this account.
  if(requirePartner())return;
  setError('');
  if(touchDraft()||touchRecording()){open();return;}
  if(available&&touchGuideSeen()){open();return;}
  setIntent(meta&&ready?(available?'guide':'quota'):'check');
  void refreshPlushieTouch().catch(()=>setError('Could not check your allowance. Please try again.'));
 }
 function start(){try{acknowledgeTouchGuide();open();}catch{setError('Could not save on this device. Please try again.');}}
 function plus(){
  setIntent(null);const expected=scope;
  timer.current=setTimeout(()=>{if(current.current===expected)router.push('/(main)/(modals)/subscription-paywall');},300);
 }
 return <>
  <Pressable accessibilityRole="button" accessibilityLabel="Touch Note" onPress={press} style={{position:'absolute',right:12,top:14,zIndex:2,padding:8,alignItems:'center'}}><TouchNoteIcon size={65}/><TouchNoteEntryLabel/></Pressable>
  <TouchNoteDialog visible={focused&&!!intent} onClose={()=>setIntent(null)}>
   <Text style={t.chip}>Touch Note</Text><TouchNoteIcon size={80}/><Text style={t.heading}>Let your partner feel your touch</Text>
   <Text style={t.copy}>{copy.body}</Text>
   {intent==='check'?<><Text style={t.hint}>{error||'Checking your allowance…'}</Text>{error&&<TouchNoteButton label="Retry" onPress={press}/>}</>:
    <><TouchNoteButton dark label={copy.button} onPress={intent==='guide'?start:sendPlus?()=>setIntent(null):plus}/>
    {!!copy.footer&&<Text style={t.hint}>{copy.footer}</Text>}{!!error&&<Text accessibilityRole="alert" style={t.hint}>{error}</Text>}</>}
  </TouchNoteDialog>
 </>;
}
