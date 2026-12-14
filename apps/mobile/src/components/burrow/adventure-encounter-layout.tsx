import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {useAppViewport as useWindowDimensions} from '@/lib/app-viewport';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { adventureEncounterLayout, guestRoomStage } from '@/lib/adventure-encounter-layout';
import { burrowFriendArt, burrowFriendArtGeometry } from '@/lib/burrow-ui-assets';
import { Image } from './burrow-image';
import { AdventureReveal } from './adventure-reveal';
import Animated, { cancelAnimation, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { BURROW_MOTION } from '@/lib/burrow-motion';
import {friendPanelBudget,friendTextSizing,type FriendTextPage} from '@/lib/friend-text-layout';
import {FriendTextContext,FriendTextMeasure,type FriendTextFit} from './friend-text-panel';

/** The same retained stage for invitation, dialogue and choices. Only the
 * panel's contents change; its size and the character's scale do not. */
export function AdventureEncounterLayout({ friendName, heading, answered = false, children, visitMode, pages=[] }: {
  friendName?: string | null; heading?: string; answered?: boolean; children: ReactNode; visitMode?:'invite'|'quiet'|'dialogue';
  pages?:readonly FriendTextPage[];
}) {
  const window = useWindowDimensions(), insets = useSafeAreaInsets();
  const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null);
  const width = measured?.width ?? window.width;
  const height = measured?.height ?? Math.max(1, window.height - insets.top - 42 - insets.bottom - 16);
  const room=visitMode?guestRoomStage(width,height,insets):null;
  const inset=room?.panelInset??6;
  const columnWidth=Math.min(560,(width-2*inset)*.8);
  const sizing=friendTextSizing(columnWidth,height,window.fontScale);
  // Visit welcome/waiting is measured separately. Its larger heading/badge
  // must not shrink an already-correct dialogue/choice in this conversation.
  const commonPages=visitMode?pages.map(page=>({...page,welcome:undefined})):pages;
  const welcomePages=visitMode?pages.filter(page=>page.welcome?.startsWith('visit')):[];
  const showingWelcome=!!welcomePages.length&&(visitMode==='invite'||pages.length===1);
  const commonSignature=JSON.stringify([commonPages,columnWidth,height,window.fontScale]);
  const welcomeSignature=JSON.stringify([welcomePages,columnWidth,height,window.fontScale]);
  type Fit=FriendTextFit & {key:string};
  const [commonFit,setFit]=useState<Fit|null>(null),[welcomeFit,setWelcomeFit]=useState<Fit|null>(null);
  // Measure both before revealing either. Let each keep its own font size,
  // but lock the larger space requirement for the entire visit.
  const common=commonFit?.key===commonSignature?commonFit:null;
  const welcome=welcomeFit?.key===welcomeSignature?welcomeFit:null;
  const fit=showingWelcome?welcome:common;
  const ready=!pages.length||(!!common&&(!welcomePages.length||!!welcome));
  const budget=friendPanelBudget(height);
  const panelHeight=room?Math.min(budget.max,Math.max(Math.min(budget.base,room.preferredHeight),
    common?.required??0,welcome?.required??0)):common?.panelHeight??budget.base;
  const bounds=burrowFriendArtGeometry(friendName);
  const art = burrowFriendArt(friendName, true);
  const replyLayout = adventureEncounterLayout(width,height,bounds,true,room??'dialogue',panelHeight);
  const greeting = burrowFriendArt(friendName, false);
  const greetingLayout = adventureEncounterLayout(width,height,bounds,false,room??'dialogue',panelHeight);
  const layout=answered?replyLayout:greetingLayout;
  const pose = useSharedValue(answered ? 1 : 0);
  useEffect(() => {
    pose.value = withTiming(answered ? 1 : 0, {duration:BURROW_MOTION.dialogue,reduceMotion:ReduceMotion.System});
    return () => cancelAnimation(pose);
  }, [answered, pose]);
  const replyStyle = useAnimatedStyle(() => ({ opacity: pose.value }));
  const greetingStyle = useAnimatedStyle(() => ({ opacity: 1 - pose.value }));
  return <View style={s.root} onLayout={({ nativeEvent: { layout: next } }) => {
    if (next.width > 0 && next.height > 0) setMeasured(old =>
      old?.width === next.width && old?.height === next.height ? old : { width: next.width, height: next.height });
  }}>
    {visitMode!=='quiet'&&ready&&<View pointerEvents="none" style={[s.stage, { top: layout.headingBottom }]}>
      {greeting && <Animated.View style={[StyleSheet.absoluteFillObject, greetingStyle]}><Image source={greeting} contentFit="contain" transition={0} style={{ position: 'absolute',
        ...greetingLayout.image, top: greetingLayout.image.top - layout.headingBottom }} /></Animated.View>}
      {art && <Animated.View style={[StyleSheet.absoluteFillObject, replyStyle]}><Image source={art} contentFit="contain" transition={0} style={{ position: 'absolute',
        ...replyLayout.image, top: replyLayout.image.top - layout.headingBottom }} /></Animated.View>}
    </View>}
    {!visitMode&&<AdventureReveal style={[s.headingPosition,{left:(width-columnWidth)/2,width:columnWidth}]}><Text accessibilityRole="header" adjustsFontSizeToFit numberOfLines={2} minimumFontScale={.8} maxFontSizeMultiplier={1.2} style={s.heading}>
      {heading ?? (friendName ? `You meet ${friendName}` : 'Adventure complete')}
    </Text></AdventureReveal>}
    {ready&&<AdventureReveal delay={180} style={[s.card,{left:inset,right:inset,height:layout.panelHeight,bottom:layout.panelBottom}]}>
      <FriendTextContext.Provider value={{size:fit?.size??sizing.size,width:columnWidth,height:panelHeight,hintHeight:fit?.hintHeight??44,maxFontSizeMultiplier:sizing.maxFontSizeMultiplier,heights:fit?.heights??{}}}>
        {ready&&children}
      </FriendTextContext.Provider>
    </AdventureReveal>}
    {commonPages.length>0&&<FriendTextMeasure pages={commonPages} width={columnWidth} height={height} fontScale={window.fontScale}
      onReady={next=>setFit({key:commonSignature,...next})}/>}
    {welcomePages.length>0&&<FriendTextMeasure pages={welcomePages} width={columnWidth} height={height} fontScale={window.fontScale}
      onReady={next=>setWelcomeFit({key:welcomeSignature,...next})}/>}
  </View>;
}
const s = StyleSheet.create({
  root: { flex: 1 },
  stage: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  headingPosition: { position: 'absolute', top: 16 },
  heading: { fontSize: 20, lineHeight: 28,
    fontWeight: '700', color: '#FFF9EF', textAlign: 'center' },
  card: { position: 'absolute', borderRadius: 26,
    backgroundColor: '#FFF8EC', borderBottomWidth: 5, borderBottomColor: '#D99B66', overflow: 'hidden' },
});
