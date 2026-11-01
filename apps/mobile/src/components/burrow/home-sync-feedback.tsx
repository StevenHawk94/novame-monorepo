import {StyleSheet,Text,View} from 'react-native';
import {Pressable} from '@/components/ui/feedback-pressable';
import {burrowErrorMessage,refreshBurrow,useBurrowSelector} from '@/lib/burrow-store';
import {homeSyncFeedback} from '@/lib/home-sync-feedback';
import {sessionUserId} from '@/lib/session-lifecycle';

/** No timer, overlay or navigation gate. Subscribe only to recovery display. */
export function HomeSyncFeedback(){
  const feedback=useBurrowSelector(s=>({...homeSyncFeedback({...s,hasRoom:!!s.data&&s.data.profile.id===sessionUserId()}),disabled:s.busy||s.loading}),
    (a,b)=>a.banner===b.banner&&a.notice===b.notice&&a.disabled===b.disabled);
  if(!feedback.banner&&!feedback.notice)return null;
  const banner=!!feedback.banner;
  return <View testID={banner?'home-read-error':'home-sync-notice'} style={[styles.position,banner?styles.error:styles.notice]} accessibilityRole={banner?'alert':undefined}>
    <Text style={banner?styles.body:styles.noticeText} accessibilityLiveRegion="polite">{banner?burrowErrorMessage(feedback.banner!):'Couldn’t refresh your room. We’ll keep trying.'}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={banner?'Refresh':'Retry room sync'} disabled={feedback.disabled}
      accessibilityState={{disabled:feedback.disabled}} hitSlop={8} style={[banner?styles.button:styles.retry,feedback.disabled&&{opacity:.5}]}
      onPress={()=>void refreshBurrow({silent:!banner})}>
      <Text style={banner?styles.buttonText:styles.retryText}>{banner?'Refresh':'Retry'}</Text>
    </Pressable>
  </View>;
}
const styles=StyleSheet.create({
  position:{position:'absolute',left:16,right:16,top:100},
  error:{backgroundColor:'#FFE2CE',padding:16,gap:10,borderRadius:18},
  body:{color:'#79563E',fontSize:15,lineHeight:23},
  button:{backgroundColor:'#F9D9AA',paddingHorizontal:14,paddingVertical:16,minHeight:50,borderRadius:20,alignItems:'center',justifyContent:'center'},
  buttonText:{color:'#64402C',fontSize:16,fontWeight:'800',textAlign:'center'},
  notice:{backgroundColor:'#FFF4E1',paddingHorizontal:12,paddingVertical:4,borderRadius:12,flexDirection:'row',alignItems:'center',gap:10},
  noticeText:{flex:1,color:'#79563E',fontSize:12,lineHeight:17},
  retry:{minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center'},
  retryText:{color:'#64402C',fontSize:13,fontWeight:'700'},
});
