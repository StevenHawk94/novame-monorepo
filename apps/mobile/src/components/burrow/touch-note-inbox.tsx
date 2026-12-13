import {useState} from 'react';
import {Pressable} from '@/components/ui/feedback-pressable';
import {HeartIcon} from './touch-note-heart';
import {Text,View} from 'react-native';
import {router} from 'expo-router';
import {useNotes,noteScope} from '@/lib/touch-notes';
import {moods} from './touch-note-art';
function open(id:string,history=false){
 const scope=noteScope();
 if(scope)router.push({pathname:'/(main)/plushie-touch',params:{mode:'note7',pairVersion:scope.split(':')[2],messageId:id,source:history?'history':undefined}});
}
export function NoteHistory(){
 const n=useNotes(),[limit,setLimit]=useState(25);
 if(n.scope!==noteScope())return null;
 return <>
  {n.rows.slice(0,limit).map(r=><Pressable key={r.id} onPress={()=>open(r.id,true)} accessibilityRole="button" style={{width:'100%',minHeight:66,flexDirection:'row',alignItems:'center',paddingHorizontal:12,borderRadius:18,backgroundColor:'#fff3de',gap:8}}>
   <HeartIcon mood={r.mood} size={50}/>
   <View style={{flex:1}}><Text style={{fontSize:17,fontWeight:'800',color:'#492c22'}}>{moods[r.mood].name}</Text>
    <Text style={{color:'#805444'}}>{new Date(r.created).toLocaleDateString()} · {Math.ceil(r.ms/1000)}s</Text></View>
   {!r.seen&&<View accessibilityLabel="New" style={{width:9,height:9,borderRadius:5,backgroundColor:'#e44448'}}/>}
  </Pressable>)}
  {n.rows.length>limit&&<Pressable onPress={()=>setLimit(limit+25)}><Text style={{fontSize:16,color:'#fff3de'}}>Show more</Text></Pressable>}
 </>;
}
export function MissedNote(){
 const n=useNotes(),r=n.scope===noteScope()?n.rows.find(x=>!x.seen):null;
 return r?<Pressable onPress={()=>open(r.id)} accessibilityRole="button" style={{position:'absolute',top:'15%',alignSelf:'center',borderRadius:22,backgroundColor:'#fff3de',padding:14,zIndex:4}}>
  <Text style={{fontWeight:'800',color:'#492c22'}}>Play Touch Note</Text>
 </Pressable>:null;
}
