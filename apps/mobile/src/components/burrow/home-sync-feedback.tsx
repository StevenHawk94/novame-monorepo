import {StyleSheet,Text,View} from 'react-native';
import {Pressable} from '@/components/ui/feedback-pressable';
import {burrowErrorMessage,refreshBurrow,useBurrowSelector} from '@/lib/burrow-store';
import {homeSyncFeedback} from '@/lib/home-sync-feedback';


/** No timer, overlay or navigation gate. Subscribe only to recovery display. */
export function HomeSyncFeedback(){
  const feedback=useBurrowSelector(s=>({...homeSyncFeedback(s),disabled:s.busy||s.loading}),
    (a,b)=>a.banner===b.banner&&a.disabled===b.disabled);
  if(!feedback.banner)return null;
  return <View testID="home-read-error" style={[styles.position,styles.error]} accessibilityRole="alert">
    <Text style={styles.body} accessibilityLiveRegion="polite">{burrowErrorMessage(feedback.banner)}</Text>
    <Pressable accessibilityRole="button" disabled={feedback.disabled}
      accessibilityState={{disabled:feedback.disabled}} hitSlop={8} style={[styles.button,feedback.disabled&&{opacity:.5}]}
      onPress={()=>void refreshBurrow({silent:false})}>
      <Text style={styles.buttonText}>Try again</Text>
    </Pressable>
  </View>;
}
const styles=StyleSheet.create({
  position:{position:'absolute',left:16,right:16,top:100},
  error:{backgroundColor:'#FFE2CE',padding:16,gap:10,borderRadius:18},
  body:{color:'#79563E',fontSize:15,lineHeight:23},
  button:{backgroundColor:'#F9D9AA',paddingHorizontal:14,paddingVertical:16,minHeight:50,borderRadius:20,alignItems:'center',justifyContent:'center'},
  buttonText:{color:'#64402C',fontSize:16,fontWeight:'800',textAlign:'center'},
});
