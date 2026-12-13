import {useState} from 'react';
import {Text,View,StyleSheet} from 'react-native';
import {Pressable} from '@/components/ui/feedback-pressable';
import {OnboardingDateWheel} from '../onboarding/onboarding-date-wheel';
import {formatRelationshipDate,parseRelationshipDate,localRelationshipDate} from '@/lib/onboarding-relationship-date';
import {pendingAnniversary,saveAnniversary} from '@/lib/relationship-anniversary';

export function AnniversarySetting({owner,partner,version,saved}:{owner:string;partner:string;version:string;saved?:string|null}){
 const pending=pendingAnniversary(owner);
 const [changed,setChanged]=useState<string|null>(pending?.pairVersion===version&&pending.partnerId===partner?pending.date:null);
 const [editing,edit]=useState(false),[value,setValue]=useState('');
 const date=changed??saved;
 return <View style={s.box}>
   <Pressable accessibilityRole="button" onPress={()=>{setValue(date?date.split('-').reverse().join('/'):formatRelationshipDate(localRelationshipDate()));edit(!editing);}}>
     <Text style={s.title}>Relationship anniversary</Text><Text style={s.action}>{date??'Add date'}</Text>
   </Pressable>
   {editing&&<><OnboardingDateWheel value={value} onChange={setValue}/>
   <Pressable accessibilityRole="button" onPress={()=>{const day=parseRelationshipDate(value);if(day){saveAnniversary(owner,{partnerId:partner,pairVersion:version,date:day});setChanged(day);edit(false);}}}><Text style={s.action}>Save date</Text></Pressable></>}
 </View>;
}
const s=StyleSheet.create({box:{backgroundColor:'#FFF5E6',padding:14,borderRadius:16,gap:8,width:'100%'},title:{fontFamily:'Inter_700Bold',fontSize:15,color:'#49270F'},action:{paddingVertical:8,fontFamily:'Inter_600SemiBold',color:'#78452F'}});
