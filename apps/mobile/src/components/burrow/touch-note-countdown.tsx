import {TextInput,StyleSheet} from 'react-native';
import Animated,{useAnimatedProps,useDerivedValue,type SharedValue} from 'react-native-reanimated';
import {touchCountdown} from '@/lib/touch-note-haptics';
const Input=Animated.createAnimatedComponent(TextInput);
export function TouchNoteCountdown({duration,elapsed}:{duration:number;elapsed:SharedValue<number>}){
 const text=useDerivedValue(()=>touchCountdown(duration,elapsed.value));
 const props=useAnimatedProps(()=>({text:text.value,defaultValue:text.value}));
 return <Input editable={false} focusable={false} pointerEvents="none" accessibilityLabel="Touch Note time remaining"
  defaultValue={touchCountdown(duration,0)} animatedProps={props} underlineColorAndroid="transparent" style={s.clock}/>;
}
const s=StyleSheet.create({clock:{width:64,padding:0,fontSize:16,fontWeight:'700',fontVariant:['tabular-nums'],textAlign:'right',color:'#FFF9EF'}});
