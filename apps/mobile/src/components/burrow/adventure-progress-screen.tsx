import { useRef } from 'react';
import { useSceneSounds } from '@/lib/use-scene-sounds';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/ui/feedback-pressable';
import {useAppViewport as useWindowDimensions} from '@/lib/app-viewport';
import { NativeVerticalGradient } from './native-vertical-gradient';
import { ADVENTURE_PROGRESS_COLORS } from '@/lib/burrow-surface';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AdventureDiggingRoute } from './adventure-digging-route';
import { BurrowBackButton } from './burrow-back-button';
import { adventureCountdown, adventureOrdinal, adventureProgressLayout } from '@/lib/adventure-screen-layout';
import { createAdventurePresentationClock } from '@/lib/adventure-presentation-clock';
import { adventureIntentRemaining, useAdventureClockCalibration } from '@/lib/adventure-clock-calibration';
import { burrowClock } from '@/lib/burrow-store';
import { retryAdventureJournalJob, useAdventureJournalJob } from '@/lib/adventure-journal-jobs';
import type { MajorUpdateBootstrap } from '@/lib/app-major-update-api';
import {adventureOngoingPresentation,teamStateFor} from '@/lib/cooperative-adventure';
import {useAdventureBunnyVariant} from '@/lib/bunny-identity';
import {identityIsCurrent} from '@/lib/bunny-identity-model';

export function AdventureProgressScreen({data,now,onHome}:{data:MajorUpdateBootstrap;now:number;onHome:()=>void}) {
  const {width,height}=useWindowDimensions(),insets=useSafeAreaInsets();
  const journal=useAdventureJournalJob();
  const android=Platform?.OS==='android';
  // Keep room for two retry lines on Android without resizing a running route on sync errors.
  const syncReserve=android?40:64+(journal?.error?30:0);
  const layout=adventureProgressLayout(width,height,insets.top,insets.bottom,syncReserve,android),scale=layout.scale;
  const journey=data.activeAdventure!;
  const pending=journey.id.startsWith('pending:')||journey.localStartPending===true;
  const scope=`${data.profile.id}:${data.partner?.id??'solo'}:${data.pairVersion??''}`;
  const team=teamStateFor(data)?.team;
  const identity=data.bunnyIdentity&&identityIsCurrent(data.bunnyIdentity,data.profile.id,data.partner?.id??null,data.pairVersion??null)?data.bunnyIdentity:undefined;
  const leaderId=team?.leaderId??data.profile.id;
  const variant=useAdventureBunnyVariant(leaderId,identity);
  const followerVariant=useAdventureBunnyVariant(team?.followerId??'',identity);
  const clock=useRef(createAdventurePresentationClock());
  const calibration=useAdventureClockCalibration(data);
  // The queue's receipt is persisted just before the Bootstrap projection.
  // Its selector may briefly return no job between those two notifications;
  // that must not create a new clock/character lifetime.
  const display=clock.current.read({identity:scope,adventureId:journey.id,pending,
    startedAt:journey.started_at,endsAt:journey.ends_at,now,clockNow:burrowClock(),team,
    optimisticRemaining:pending?adventureIntentRemaining(journal):undefined,
    calibration:calibration?.endsAt===Date.parse(journey.ends_at)?calibration:undefined});
  const {progress,remaining}=display;
  useSceneSounds(remaining>0);
  const mode=adventureOngoingPresentation(team,data.hasPlus);
  const completed=data.specialQuests.find(quest=>quest.questId==='adventures_completed')?.progress;
  const ordinal=adventureOrdinal(typeof completed==='number'?completed+1:null);
  return <View style={s.root}>
    <NativeVerticalGradient colors={ADVENTURE_PROGRESS_COLORS} style={StyleSheet.absoluteFillObject}/>
    <View style={[s.header,{top:layout.headerTop,height:layout.headerHeight}]}>
      <Text style={[s.title,{fontSize:Math.max(23,30*scale),lineHeight:Math.max(30,38*scale)}]}>Adventure</Text>
      <Text style={[s.subtitle,{fontSize:Math.max(16,22*scale),lineHeight:Math.max(23,30*scale)}]}>Your {ordinal}adventure</Text>
    </View>
    <BurrowBackButton light onPress={onHome} style={{position:'absolute',left:26*scale,top:layout.headerTop,width:Math.max(44,60*scale),height:Math.max(44,60*scale),borderRadius:30*scale}}/>
    {data.hasPlus&&<View style={[s.plus,{right:24*scale,top:layout.headerTop+8}]}><Text style={s.plusText}>Plus</Text></View>}
    <View style={{position:'absolute',left:layout.routeLeft,top:layout.routeTop}}>
      {/* This ongoing page owns one journey. Pending record/adventure IDs are
          aliases, not a new character/animation lifetime. Scope changes reset. */}
      <AdventureDiggingRoute key={`${scope}:${display.lifetime}`} progress={progress} remaining={remaining} pending={pending}
        motion={display.motion} timeline={display.timeline} scale={layout.routeScale}
        leaderVariant={variant??(leaderId!==data.profile.id?team?.leaderVariant:null)}
        followerVariant={team?.followerId?(followerVariant??(team.followerId!==data.profile.id?team.followerVariant:undefined)):undefined}/>
    </View>
    <View style={[s.status,{top:layout.statusTop,height:layout.statusHeight}]}>
      <Text style={[s.digging,{height:layout.diggingHeight,fontSize:layout.diggingSize,lineHeight:layout.diggingHeight}]}>Digging...</Text>
      <Text style={[s.time,{marginTop:layout.timeGap,height:layout.timeHeight,fontSize:layout.timeSize,lineHeight:layout.timeHeight}]}>{adventureCountdown(remaining).padStart(8,'0')}</Text>
      <Text style={[s.caption,{marginTop:layout.captionGap,height:layout.captionHeight,fontSize:layout.captionSize,lineHeight:layout.captionHeight}]}>Until your bunny returns</Text>
    </View>
    {journal?.error&&<Pressable accessibilityRole="button" accessibilityLabel="Retry syncing adventure record" style={[s.sync,{bottom:layout.footerBottom+layout.buttonHeight+(android?12:70)}]} onPress={()=>retryAdventureJournalJob(journal.id)}>
      <Text numberOfLines={2} style={s.syncNote}>Your day is saved on this device. {journal.blocked?'Tap to retry syncing.':'We’ll sync when connected.'}</Text>
    </Pressable>}
    <View style={{position:'absolute',left:28*scale,right:28*scale,bottom:layout.footerBottom,width:undefined}}>
      <View style={[s.mode,{height:layout.buttonHeight}]}><Text style={[s.homeText,{fontSize:Math.max(18,23*scale)}]}>{mode.label}</Text></View>
      <Text style={[s.modeCopy,{fontSize:Math.max(12,14*scale)}]}>{mode.copy}</Text>
    </View>
  </View>;
}

const s=StyleSheet.create({
  root:{flex:1,backgroundColor:'#360e02'},
  header:{position:'absolute',left:'22%',right:'22%',alignItems:'center',justifyContent:'center'},
  title:{fontFamily:'Inter_800ExtraBold',color:'#FFF9F2',textAlign:'center'},
  subtitle:{fontFamily:'Inter_600SemiBold',color:'#DAC9BD',textAlign:'center'},
  status:{position:'absolute',left:12,right:12,alignItems:'center'},
  digging:{fontFamily:'Inter_800ExtraBold',color:'#FFF9F2',textAlign:'center'},
  time:{fontFamily:'Inter_800ExtraBold',fontVariant:['tabular-nums'],color:'#FFFFFF',textAlign:'center'},
  caption:{fontFamily:'Inter_600SemiBold',color:'#E9D9CD',textAlign:'center'},
  homeText:{fontFamily:'Inter_800ExtraBold',color:'#402000'},
  sync:{position:'absolute',left:24,right:24},syncNote:{fontSize:11,lineHeight:12,color:'#FFF3E5',textAlign:'center'},
  mode:{backgroundColor:'#FFC13D',borderRadius:24,alignItems:'center',justifyContent:'center',paddingHorizontal:10},
  modeCopy:{color:'#FFF9F2',textAlign:'center',lineHeight:19,marginTop:14},plus:{position:'absolute',backgroundColor:'#FFC13D',paddingHorizontal:15,paddingVertical:6,borderRadius:10},plusText:{fontFamily:'Inter_800ExtraBold',fontSize:17,color:'#49270F'},
});
