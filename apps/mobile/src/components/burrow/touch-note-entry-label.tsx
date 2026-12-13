import {StyleSheet,Text,View} from 'react-native';

export const TOUCH_NOTE_ENTRY_SIZE=65;
const outlineOffsets=[[-1.6,0],[1.6,0],[0,-1.6],[0,1.6],[-1.15,-1.15],[1.15,-1.15],[-1.15,1.15],[1.15,1.15]];

/** Hard white outline, not a blurred shadow; decorative copies never become
 * separate accessibility labels or touch targets. Padding keeps edges intact. */
export function TouchNoteEntryLabel(){
 return <View pointerEvents="none" style={s.label}>
  {outlineOffsets.map(([x,y],index)=><Text numberOfLines={1} adjustsFontSizeToFit key={index} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
   style={[s.text,s.outline,{transform:[{translateX:x},{translateY:y}]}]}>Touch Note</Text>)}
  <Text numberOfLines={1} adjustsFontSizeToFit style={s.text}>Touch Note</Text>
 </View>;
}

const s=StyleSheet.create({
 label:{width:TOUCH_NOTE_ENTRY_SIZE,padding:2,transform:[{translateY:-2}]},
 text:{fontSize:11,lineHeight:15,fontWeight:'800',color:'#49321F',textAlign:'center'},
 outline:{position:'absolute',left:2,right:2,top:2,color:'#FFFFFF'},
});
