import { memo, useCallback, useEffect, useId, useState } from 'react';
import { Animated, ScrollView, StyleSheet, Text, View } from 'react-native';
import Reanimated, {useAnimatedStyle} from 'react-native-reanimated';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMoodTransition } from '@/lib/use-mood-transition';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BurrowBackButton } from '@/components/burrow/burrow-back-button';
import type { JarLook } from '@/lib/jar-styles';
import { moodDisplayColor, moodPageBackground, moodTimeColor, moodWarmWhite } from '@/lib/mood-display';
import { EmotionJar } from '@/components/burrow/emotion-jar';
import { AppModal as Modal } from '@/components/layout/app-modal';
import { MoodPicker } from '@/components/burrow/mood-picker';
import { Pressable } from '@/components/ui/feedback-pressable';
import { useAppViewport } from '@/lib/app-viewport';
import { useBurrowSelector } from '@/lib/burrow-store';
import { emotionFor, type Emotion } from '@/lib/emotion-palettes';
import { chooseEmotion, useRoomMoods } from '@/lib/emotion-jar';

function timeAgo(at:number,now:number){
  const mins=Math.max(0,Math.floor((now-at)/60000));
  if(!mins)return 'Just now';
  if(mins<60)return mins+' min ago';
  const hours=Math.floor(mins/60);
  return hours<24?hours+(hours===1?' hour ago':' hours ago'):Math.floor(hours/24)+'d ago';
}

function Halo({color,size}:{color:string;size:number}) {
  const id='halo'+useId().replace(/[^a-z0-9]/gi,'');
  return <Svg width={size} height={size} accessible={false}>
    <Defs><RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
      <Stop offset={0} stopColor={color} stopOpacity={.31}/>
      <Stop offset={.24} stopColor={color} stopOpacity={.295}/>
      <Stop offset={.45} stopColor={color} stopOpacity={.23}/>
      <Stop offset={.62} stopColor={color} stopOpacity={.125}/>
      <Stop offset={.78} stopColor={color} stopOpacity={.0425}/>
      <Stop offset={.91} stopColor={color} stopOpacity={.006}/>
      <Stop offset={1} stopColor={color} stopOpacity={0}/>
    </RadialGradient></Defs>
    <Rect width="100%" height="100%" fill={'url(#'+id+')'}/>
  </Svg>;
}

type ColumnProps = { name:string; mood?:Emotion; at?:number; look?:JarLook; width:number; paused:boolean; mine?:boolean; onUpdate?:()=>void; now:number };
const MoodColumn=memo(function MoodColumn({name,mood,at,look,width,paused,mine,onUpdate,now}:ColumnProps) {
  const {from,to,displayAt,progress,rotation}=useMoodTransition(mood,at);
  const bottleStyle=useAnimatedStyle(()=>({transform:[{rotate:rotation.value+'deg'}]}));
  const oldColor=from && moodDisplayColor(from), color=to && moodDisplayColor(to);
  const size=width*2.1, height=width*228/236;
  const timeColor=progress ? progress.interpolate({inputRange:[0,1],outputRange:[moodTimeColor(from),moodTimeColor(to)]}) : moodTimeColor(to);
  const haloLayers = progress
    ? [{color:oldColor,opacity:Animated.subtract(1,progress)},{color,opacity:progress}]
    : [{color,opacity:1}];
  const cardStyle=[styles.card,{width:width*.94}];
  const status=<>
    <Text style={styles.mood}>{to?.name??(mine?'Share Mood':'Empty Jar')}</Text>
    <Animated.Text style={[styles.caption,{color:timeColor}]}>{displayAt?timeAgo(displayAt,now):mine?'How do you feel?':'No mood shared'}</Animated.Text>
  </>;
  return <View style={styles.column}>
    <Text style={styles.person} numberOfLines={1} adjustsFontSizeToFit>{name}</Text>
    <View style={{width,height}}>
      <View pointerEvents="none" style={{position:'absolute',left:(width-size)/2,top:height*0.61-size/2,width:size,height:size}}>
        {haloLayers.map(layer=>layer.color && <Animated.View key={layer.color} style={[StyleSheet.absoluteFill,{opacity:layer.opacity}]}>
          <Halo color={layer.color} size={size}/>
        </Animated.View>)}
      </View>
      <Reanimated.View style={bottleStyle}>
        <EmotionJar rotation={rotation} paused={paused} look={look} width={width} mood={to}
          overview={{fromHeart:from?.heart,progress}}/>
      </Reanimated.View>
    </View>
    {onUpdate ? <Pressable accessibilityRole="button" accessibilityLabel="Update mood" style={cardStyle} onPress={onUpdate}>{status}</Pressable>
      : <View style={cardStyle}>{status}</View>}
  </View>;
});

export default function Moods(){
  const moods=useRoomMoods();
  const pairVersion=useBurrowSelector(s=>s.data?.pairVersion);
  return <MoodsScene key={JSON.stringify([moods.owner,moods.peer,pairVersion])} moods={moods}/>;
}
function MoodsScene({moods}:{moods:ReturnType<typeof useRoomMoods>}){
  const {mine,partner,owner,peer,jar,partnerJar}=moods;
  const name=useBurrowSelector(s=>s.data?.partner?.display_name?.trim()||'Your person');
  const [picker,setPicker]=useState(false);
  const openPicker=useCallback(()=>setPicker(true),[]);
  const closePicker=useCallback(()=>setPicker(false),[]);
  const saveMood=useCallback((m:Emotion)=>{chooseEmotion(m.name);setPicker(false);},[]);
  const own=emotionFor(mine?.name),other=emotionFor(partner?.name);
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),60000);return ()=>clearInterval(timer);},[]);
  const {width,height}=useAppViewport(),insets=useSafeAreaInsets();
  const area=height-insets.top-insets.bottom-54;
  const jarWidth=Math.min(width*.44,area*.28,215);
  return <View style={styles.root}>
    <View style={[styles.header,{marginTop:insets.top+4}]}>
      <BurrowBackButton light style={{backgroundColor:'#745444'}} onPress={()=>router.back()}/>
      <Text style={styles.title}>Moods</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Open Jar Shop" onPress={()=>router.push('/(main)/jar-shop' as Href)} style={styles.shop}>
        <Svg width={27} height={27} viewBox="0 0 24 24" accessible={false}><Path d="M5 7h14l1.4 13a1.5 1.5 0 0 1-1.5 1.6H5.1A1.5 1.5 0 0 1 3.6 20L5 7ZM9 7V5a3 3 0 0 1 6 0v2M9.3 12a2.7 2.7 0 0 0 5.4 0" stroke="#DA59BE" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" fill="none"/></Svg>
      </Pressable>
    </View>
    <ScrollView contentContainerStyle={[styles.body,{paddingBottom:Math.max(16,insets.bottom)}]}>
      <View style={{flexGrow:1.48,minHeight:24}}/>
      <View style={styles.row}>
        <MoodColumn name="You" mine onUpdate={owner?openPicker:undefined} mood={own} at={mine?.at} look={jar} width={jarWidth} now={now} paused={picker}/>
        <MoodColumn name={peer?name:'Not paired'} mood={other} at={partner?.at} look={partnerJar} width={jarWidth} now={now} paused={picker}/>
      </View>
      <View style={{flexGrow:.65,minHeight:24}}/>
      <Pressable accessibilityRole="button" disabled={!owner} style={styles.update} onPress={openPicker}>
        <Text style={styles.updateText}>Update My Mood</Text>
      </Pressable>
      <View style={{flexGrow:1.17,minHeight:16}}/>
    </ScrollView>
    <Modal transparent presentationStyle="overFullScreen" visible={picker} animationType="none" onRequestClose={closePicker}>
      {picker && <MoodPicker initial={own} onBack={closePicker} onSave={saveMood}/>}
    </Modal>
  </View>;
}
const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:moodPageBackground},
  header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:16,minHeight:54},
  shop:{width:44,height:44,alignItems:'center',justifyContent:'center',backgroundColor:moodWarmWhite,borderRadius:22},
  title:{fontWeight:'800',fontSize:23,color:moodWarmWhite},
  body:{flexGrow:1},row:{flexDirection:'row',paddingHorizontal:'4%'},column:{flex:1,alignItems:'center'},
  person:{maxWidth:'96%',fontSize:21,fontWeight:'700',color:moodWarmWhite,marginBottom:18,textAlign:'center'},
  card:{marginTop:11,paddingVertical:10,paddingHorizontal:4,minHeight:60,alignItems:'center',justifyContent:'center',
    gap:4,borderRadius:12,backgroundColor:'rgba(255,255,255,0.10)'},
  mood:{color:moodWarmWhite,fontSize:17,fontWeight:'600',textAlign:'center'},
  caption:{fontSize:13,fontWeight:'400',textAlign:'center'},
  update:{alignSelf:'center',alignItems:'center',justifyContent:'center',width:'70%',maxWidth:380,
    minHeight:54,padding:10,borderRadius:28,backgroundColor:'#AD6897'},
  updateText:{color:moodWarmWhite,fontSize:19,fontWeight:'700',textAlign:'center'},
});
