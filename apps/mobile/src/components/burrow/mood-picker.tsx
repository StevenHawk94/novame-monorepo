import { memo, useRef } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, Pressable } from '@/components/ui/feedback-pressable';
import { ADVENTURE_LOG_BACKGROUND } from '@/lib/burrow-surface';
import { BurrowBackButton } from './burrow-back-button';
import { useAppViewport } from '@/lib/app-viewport';
import { emotionFor, type Emotion } from '@/lib/emotion-palettes';

// Palette order is local to the picker. Stored mood names and jar effects are independent.
const pickerNames = [
  'Happy', 'Hungry', 'Grateful', 'Grumpy',
  'Silly', 'Hopeful', 'Energetic', 'Okay',
  'Amazing', 'Focused', 'Calm', 'Tired',
  'Bored', 'Sad', 'Lonely', 'Confident',
  'Romantic', 'Content', 'Relaxed', 'Sleepy',
  'Lazy', 'Unsure', 'Worried', 'Anxious',
  'Cute', 'Cuddly', 'Flirtatious', 'Loving',
  'Excited', 'Angry', 'Stressed', 'Frustrated',
] as const satisfies readonly Emotion['name'][];
const pickerEmotions = pickerNames.map(name => emotionFor(name)!);

export function MoodFace({mood,size}:{mood?:Emotion;size:number}){
  if(!mood)return <View style={{width:size,height:size,borderRadius:size/2,backgroundColor:'#ece5dc',alignItems:'center',justifyContent:'center'}}><Text style={{color:'#89766a',fontSize:size*.42}}>—</Text></View>;
  const soft=['opal','aurora'].includes(mood.effect),low=mood.effect==='galaxy'||['Sad','Lonely','Worried'].includes(mood.name);
  const frown=low || ['Lazy','Tired','Bored','Unsure'].includes(mood.name);
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Circle cx="32" cy="32" r="31" fill={mood.liquid[0]}/>
    <Path d={soft?'M16 30q4 4 8 0 M40 30q4 4 8 0':low?'M16 26l9 5 M39 31l9 -5':'M16 31q4 -7 8 0 M40 31q4 -7 8 0'} stroke="#36262f" strokeWidth="2.6" strokeLinecap="round" fill="none"/>
    <Path d={frown?'M27 42q5 -7 10 0':'M26 38q6 8 12 0'} stroke="#36262f" strokeWidth="2.4" strokeLinecap="round" fill="none"/>
    <Path d="M48 13c-5-6-10 1 0 7 10-6 5-13 0-7Z" fill={mood.heart}/>
  </Svg>;
}

const defaultLiquid = ['#a68591','#716086'] as const;

// The heading sits near the first stop of the full-screen mood gradient.
function questionInk(mood?: Emotion) {
  const [top] = mood?.liquid ?? defaultLiquid;
  const channel = (start: number) => {
    const value = parseInt(top.slice(start,start+2),16)/255;
    return value <= .04045 ? value/12.92 : ((value+.055)/1.055)**2.4;
  };
  const luminance = .2126*channel(1) + .7152*channel(3) + .0722*channel(5);
  return luminance < .2 ? '#ffffff' : '#21120c';
}

export function MoodGradient({mood}:{mood?:Emotion}){
  const colors=mood?.liquid ?? defaultLiquid;
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}><Svg width="100%" height="100%">
    <Defs><LinearGradient id="journal-bg" x2="70%" y2="100%"><Stop offset="0" stopColor={colors[0]}/><Stop offset="1" stopColor={colors[1]}/></LinearGradient></Defs>
    <Rect width="100%" height="100%" fill="url(#journal-bg)"/></Svg></View>;
}

export const MoodPicker = memo(function MoodPicker({initial,onSave,onBack,adventure = false}:{adventure?:boolean;initial?:Emotion;onSave:(m:Emotion)=>void;onBack:()=>void}){
  const advancing = useRef(false);
  const questionOnly = !adventure && Platform?.OS === 'android';
  const insets=useSafeAreaInsets();
  const {width} = useAppViewport();
  const cellHeight = Math.round(1.2 * Math.max(64, Math.round((width - 44) * 0.24 / 1.19)));
  function saveChoice(mood: Emotion) {
    if (advancing.current) return;
    advancing.current = true;
    try {
      onSave(mood);
    } catch {
      advancing.current = false;
      Alert.alert('Couldn’t save your mood','Please try again.');
    }
  }
  return <View style={[s.page, adventure && s.adventurePage, {paddingTop:insets.top+4,paddingBottom:insets.bottom+(adventure ? 12 : 10)}]}>
    {!adventure && <MoodGradient mood={initial}/>}
    <View style={s.header}><BurrowBackButton onPress={onBack}/>{!adventure && !questionOnly && <><Text style={s.title}>Update mood</Text><View style={{width:44}}/></>}</View>
    <Text accessibilityRole="header" style={[s.question, !adventure && s.updateQuestion, questionOnly && s.androidQuestion, questionOnly && {color:questionInk(initial)}]}>How are you feeling right now?</Text>
    <ScrollView style={s.scroll}>
      <View style={s.grid} shouldRasterizeIOS renderToHardwareTextureAndroid>
        {pickerEmotions.map(m=><Pressable key={m.name}
          accessibilityRole="button" accessibilityLabel={m.name}
          onPress={()=>saveChoice(m)} style={[s.cell,{minHeight:cellHeight}]}>
          <MoodFace mood={m} size={34}/><Text adjustsFontSizeToFit numberOfLines={1} style={s.label}>{m.name}</Text>
        </Pressable>)}
      </View>
    </ScrollView>
  </View>;
});
const s=StyleSheet.create({page:{flex:1,paddingHorizontal:14,backgroundColor:'#79647e'},
  adventurePage:{backgroundColor:ADVENTURE_LOG_BACKGROUND,paddingHorizontal:18},
  header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},title:{fontSize:22,fontWeight:'800',color:'white'},
  question:{textAlign:'center',fontSize:25,fontWeight:'800',color:'white',marginVertical:12,textShadowColor:'#664951',textShadowRadius:3},
  updateQuestion:{fontSize:14},
  androidQuestion:{fontSize:20,textShadowRadius:0,textShadowColor:'transparent'},
  scroll:{flex:1,backgroundColor:'#fff8ed',borderRadius:19},grid:{padding:8,flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:6},
  cell:{width:'24%',gap:4,alignItems:'center',justifyContent:'center',backgroundColor:'#fcfaf6',borderRadius:12,borderWidth:1,borderColor:'#eadacb'},
  label:{fontSize:12,color:'#4d342b',fontWeight:'700'}});
