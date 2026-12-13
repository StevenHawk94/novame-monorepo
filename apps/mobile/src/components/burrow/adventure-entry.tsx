import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenOverlay } from '@/components/ui/screen-overlay';
import { Pressable } from '@/components/ui/feedback-pressable';
import { storage } from '@/lib/storage';
import { sessionUserId } from '@/lib/session-lifecycle';
import { kAdventureRulesSeen } from '@/shared/storage/keys';

export function AdventureRulesDialog() {
  const owner = sessionUserId();
  const [dismissed, setDismissed] = useState(false);
  if (!owner || dismissed || storage.getString(kAdventureRulesSeen.name) === owner) return null;
  function dismiss() {
    if (owner && sessionUserId() === owner) storage.set(kAdventureRulesSeen.name, owner);
    setDismissed(true);
  }
  return <ScreenOverlay onRequestClose={dismiss}>
    <View style={s.scrim}>
      <ScrollView style={s.card} bounces={false} contentContainerStyle={s.content}>
        <Image source={require('../../../assets/burrow-webp/adventure-page/chest-box.webp')} resizeMode="contain" style={s.chest}/>
        <Text accessibilityRole="header" style={s.title}>Get Free Furniture Every Day</Text>
        <Text style={s.copy}>Share your day with your partner, then send your bunny on a treasure hunt to find a free piece of furniture.</Text>
        <Pressable accessibilityRole="button" onPress={dismiss} style={s.button}><Text style={s.action}>Recap Your Day</Text></Pressable>
      </ScrollView>
    </View>
  </ScreenOverlay>;
}
const s = StyleSheet.create({
  scrim:{flex:1,justifyContent:'center',alignItems:'center',backgroundColor:'#000B',padding:20},
  card:{flexGrow:0,width:'88%',maxWidth:420,maxHeight:'85%',backgroundColor:'#FFF6E9',borderRadius:18},
  content:{alignItems:'center',paddingHorizontal:24,paddingVertical:32,gap:14},
  chest:{width:60,height:54}, title:{fontSize:20,fontWeight:'800',textAlign:'center',color:'#241B13'},
  copy:{fontSize:16,lineHeight:22,textAlign:'center',color:'#241B13'},
  button:{alignSelf:'stretch',alignItems:'center',padding:14,marginTop:12,borderRadius:13,backgroundColor:'#FFC448'},
  action:{fontSize:18,fontWeight:'800',color:'#513118'},
});
