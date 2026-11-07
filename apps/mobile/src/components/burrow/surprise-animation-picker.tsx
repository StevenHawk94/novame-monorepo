import {ActivityIndicator,StyleSheet,Text,View} from 'react-native';
import {Pressable} from '@/components/ui/feedback-pressable';
import type {SurpriseAnimationId} from '@novame/domain';
import {SurpriseAction,SurpriseGiftbox,SURPRISE_INK} from './surprise-composer-ui';
/** Final checkout reuses the chosen animation. No second selector or canvas. */
export function SurpriseAnimationPicker({onPreview,onSend,active,disabled,error,preparing=false,bottom=0,price}:{selected?:number;onSelect:(id:SurpriseAnimationId)=>void;onPreview:()=>void;onSend:()=>void;active:boolean;disabled:boolean;preparing?:boolean;error?:string;bottom?:number;price?:number}){
 return <View style={s.root}>
  <View style={s.intro}>
   <Text style={s.title}>Preview Your Surprise</Text>
   <Text style={s.copy}>Tap to see the surprise</Text>
  </View>
  <Pressable accessibilityRole="button" accessibilityLabel="Preview your surprise" disabled={disabled} onPress={onPreview} style={s.gift}>
   <SurpriseGiftbox size={180} wobble={active}/>
  </Pressable>
  {preparing&&<ActivityIndicator color={SURPRISE_INK}/>}
  {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  <View style={[s.footer,{paddingBottom:Math.max(bottom,18)}]}>
   <SurpriseAction dark title="Send the surprise" disabled={disabled} onPress={onSend}/>
   {price!==undefined&&<Text style={s.copy}>{price.toLocaleString()} coins per send</Text>}
  </View>
 </View>;
}
const s=StyleSheet.create({root:{flex:1,paddingHorizontal:26},intro:{paddingTop:38,gap:20},title:{fontSize:30,lineHeight:38,fontWeight:'800',textAlign:'center',color:SURPRISE_INK},copy:{fontSize:17,lineHeight:25,textAlign:'center',color:SURPRISE_INK},gift:{flex:1,minHeight:180,alignItems:'center',justifyContent:'center'},footer:{paddingTop:20,gap:16},error:{color:'#A8442C',textAlign:'center'}});
