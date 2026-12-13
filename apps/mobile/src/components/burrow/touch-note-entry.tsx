import {touchNoteEntryCopyV7} from '@/lib/touch-note-presentation';
import {useEffect,useRef,useState} from 'react';
import { Text } from 'react-native';
import { Alert,Pressable } from '@/components/ui/feedback-pressable';
import {router} from 'expo-router';
import {useIsFocused} from '@react-navigation/native';
import {useNotes,retryNote,noteLeft,syncNotes,noteScope} from '@/lib/touch-notes';
import {HeartPicker} from './touch-note-art';
import {touchGuideSeen,acknowledgeTouchGuide,touchDraft,touchRecording} from '@/lib/plushie-touch-store';
import {TouchNoteButton,TouchNoteDialog,TouchNoteIcon,touchNoteStyles as t} from './touch-note-ui';
import {TOUCH_NOTE_ENTRY_SIZE,TouchNoteEntryLabel} from './touch-note-entry-label';

import {requirePartner} from '@/lib/partner-pairing';

/** Entry dialogs belong to the existing Plushie, not the recording route. */
export function TouchNoteEntry({scope,pairVersion}:{scope:string;pairVersion?:string}){
 const state=useNotes(),[picker,setPicker]=useState(false),focused=useIsFocused();
 const [intent,setIntent]=useState<'check'|'guide'|'quota'|null>(null),[error,setError]=useState('');
 const [dismissing,setDismissing]=useState<{intent:NonNullable<typeof intent>;sendPlus:boolean;error:string}|null>(null);
 const current=useRef(scope),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);current.current=scope;
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 useEffect(()=>{setIntent(null);setPicker(false);setError('');clearTimeout(timer.current);},[scope,focused]);
 const meta=state.scope===scope&&scope===noteScope()?state.meta:null;
 const ready=!!meta&&Date.parse(meta.reset)>Date.now()+state.delta,available=ready&&noteLeft(state)>0,sendPlus=!!meta?.plus;
 const shown=intent?{intent,sendPlus,error}:dismissing;
 const reset=meta?new Date(Date.UTC(Number(meta.period.slice(0,4)),Number(meta.period.slice(5,7)),1)).toLocaleDateString('en-US',{month:'long',day:'numeric',timeZone:'UTC'}):'';
 const copy=touchNoteEntryCopyV7(shown?.intent==='quota',shown?.sendPlus??false,shown?.intent==='guide',reset);
 function dismiss(){
  if(!intent)return;
  setDismissing({intent,sendPlus,error});setIntent(null);
 }
 function open(){setIntent(null);setPicker(true);}
 useEffect(()=>{
  if(!focused||intent!=='check'||!ready)return;
  setError('');
  if(!available)setIntent('quota');
  else if(!meta.enabled)setError('Your partner needs to open the latest version of Burrow first.');
  else if(!touchGuideSeen())setIntent('guide');else open();
 },[focused,intent,meta,ready,available]);
 function press(){
  if(requirePartner())return;
  setError('');
  const job=meta&&state.failed[0];
  if(job){Alert.alert('Unsent Touch Note','Try sending your saved note again?',[
   {text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>retryNote(job.id,true)},{text:'Retry',onPress:()=>retryNote(job.id)}
  ]);return;}
  if(touchDraft()||touchRecording()){router.push({pathname:'/(main)/plushie-touch',params:{mode:'record',pairVersion}});return;}
  if(ready&&meta.enabled){
   if(!available)setIntent('quota');else if(!touchGuideSeen())setIntent('guide');else open();
   void syncNotes();return;
  }
  setIntent('check');
  void syncNotes().then(()=>{if(current.current===scope&&!ready)setError('Please try again.');});
 }
 function start(){try{acknowledgeTouchGuide();open();}catch{setError('Could not save on this device. Please try again.');}}
 function plus(){
  if(!intent)return;
  dismiss();const expected=scope;
  timer.current=setTimeout(()=>{if(current.current===expected)router.push('/(main)/(modals)/subscription-paywall');},300);
 }
 return <>
  <Pressable accessibilityRole="button" accessibilityLabel="Touch Note" onPress={press} style={{position:'absolute',right:12,top:14,zIndex:2,padding:8,alignItems:'center'}}><TouchNoteIcon size={TOUCH_NOTE_ENTRY_SIZE}/><TouchNoteEntryLabel/></Pressable>
  {picker&&focused&&<HeartPicker close={()=>setPicker(false)} pick={i=>{
   setPicker(false);
   if(!available||!meta?.enabled){press();return;}
   router.push({pathname:'/(main)/plushie-touch',params:{mode:'record7',mood:String(i),pairVersion}});
  }}/>}
  {!picker&&<TouchNoteDialog visible={focused&&!!intent} onClose={dismiss}>
   <Text style={t.chip}>Touch Note</Text><TouchNoteIcon size={80}/><Text style={t.heading}>Let your partner feel your touch</Text>
   <Text style={t.copy}>{copy.body}</Text>
   {shown?.intent==='check'?<><Text style={t.hint}>{shown.error||'Checking your allowance…'}</Text>{shown.error&&<TouchNoteButton label="Retry" onPress={()=>{if(intent)press();}}/>}</>:
    <><TouchNoteButton dark label={copy.button} onPress={()=>{if(intent==='guide')start();else if(intent==='quota')sendPlus?dismiss():plus();}}/>
    {!!copy.footer&&<Text style={t.hint}>{copy.footer}</Text>}{!!shown?.error&&<Text accessibilityRole="alert" style={t.hint}>{shown.error}</Text>}</>}
  </TouchNoteDialog>}
 </>;
}
