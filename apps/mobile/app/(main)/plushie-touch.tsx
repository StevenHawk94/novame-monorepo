import {useLocalSearchParams} from 'expo-router';
import {LiveTouchReceiver} from '@/components/burrow/live-touch-receiver';
import {PlushieTouchScreen} from '@/components/burrow/plushie-touch-screen';
import {NoteScene} from '@/components/burrow/touch-note-scene';
export default function TouchNoteRoute(){
 const {mode,messageId}=useLocalSearchParams<{mode?:string;messageId?:string}>();
 if(mode==='record7'||mode==='note7')return <NoteScene key={messageId}/>;
 if(mode==='live'||mode==='heart-replay')return <LiveTouchReceiver key={messageId} legacy={mode==='heart-replay'}/>;
 return <PlushieTouchScreen/>;
}
