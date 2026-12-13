import { useEffect, useRef, type ReactNode } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import * as StoreReview from 'expo-store-review';
import { useAppViewport } from '@/lib/app-viewport';
import { withDeadline } from '@/lib/async-lifecycle';
import { onboardingBunnyAndReviewTitle } from '@/lib/burrow-onboarding-design';
import { OnboardingImage, useOnboardingPageVisibleInForeground } from './onboarding-pager';

const REVIEWS = [
  {
    name: 'Charlotte',
    photo: require('../../../assets/burrow-webp/onboarding-pages/1.webp'),
    quote: 'It’s so much fun, and it really eases the pain of missing my bf every time I open the app!',
  },
  {
    name: 'Amelia',
    photo: require('../../../assets/burrow-webp/onboarding-pages/2.webp'),
    quote: 'I like this app because it gives us a place to interact virtually and send so much love to each other.',
  },
  {
    name: 'Eliana',
    photo: require('../../../assets/burrow-webp/onboarding-pages/3.webp'),
    quote: 'Very cute concept! I enjoyed using the app with my bf during our LDR, and when he came back, we were still using it because it’s lovely!',
  },
] as const;

const WHEAT_LEFT = require('../../../assets/burrow-webp/onboarding-pages/4.webp');
const WHEAT_RIGHT = require('../../../assets/burrow-webp/onboarding-pages/5.webp');

export const ONBOARDING_REVIEW_IMAGE_COUNT = REVIEWS.length + 2;
export const ONBOARDING_REVIEW_CREAM = '#FBF8EF';
const gold = '#FFB500';

function Stars({ size, decorative = false }: { size: number; decorative?: boolean }) {
  return <View
    accessible={!decorative}
    accessibilityLabel={decorative ? undefined : '5 out of 5 stars'}
    accessibilityElementsHidden={decorative}
    importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
    style={styles.stars}
  >
    {Array.from({ length: 5 }, (_, index) => <MaterialIcons key={index} name="star" color={gold} size={size}/>)}
  </View>;
}

export function OnboardingReview({ active, children }: { active: boolean; children: ReactNode }) {
  const { width, height } = useAppViewport();
  const visible = useOnboardingPageVisibleInForeground();
  const focused = useIsFocused();
  const attempted = useRef(false);
  const eligible = active && visible && focused;
  useEffect(() => {
    if (!eligible || attempted.current) return;
    let current = true;
    const frame = requestAnimationFrame(() => {
      void withDeadline(StoreReview.isAvailableAsync(), 2_000).then(available => {
        if (!current || AppState.currentState !== 'active') return;
        attempted.current = true;
        if (available) return StoreReview.requestReview();
      }).catch(() => { if (current) attempted.current = true; });
    });
    return () => { current = false; cancelAnimationFrame(frame); };
  }, [eligible]);

  const scale = Math.min(width / 900, .55);
  const title = onboardingBunnyAndReviewTitle(width, height);
  const wheatSize = { width: 182 * scale / 3, height: 182 * scale };
  const quoteSize = Math.max(14, 31 * scale);
  return <View style={styles.page}>
    <ScrollView
      style={styles.scroll}
      automaticallyAdjustContentInsets={false}
      contentInsetAdjustmentBehavior="never"
      showsVerticalScrollIndicator={false}
      removeClippedSubviews={false}
      contentContainerStyle={[styles.content, { paddingHorizontal: Math.max(24, width * .081), paddingTop: title.top, paddingBottom: 44 * scale }]}
    >
      <Text accessibilityRole="header" style={[styles.title, { fontSize: title.fontSize }]}>Laugh, Play, Love</Text>
      <Text style={[styles.subtitle, { fontSize: Math.max(15, 38 * scale), marginTop: 24 * scale }]}>Your support means a lot to us</Text>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[styles.emblem, { marginTop: 38 * scale, marginBottom: 36 * scale, gap: 35 * scale }]}>
        <OnboardingImage source={WHEAT_LEFT} contentFit="contain" style={wheatSize}/>
        <Stars size={74 * scale} decorative/>
        <OnboardingImage source={WHEAT_RIGHT} contentFit="contain" style={wheatSize}/>
      </View>
      <View style={{ gap: 25 * scale }}>
        {REVIEWS.map(({ name, photo, quote }) => <View key={name} style={[styles.card, { padding: 44 * scale, borderRadius: 33 * scale }]}>
          <View style={[styles.cardHeader, { gap: 15 * scale }]}>
            <OnboardingImage source={photo} contentFit="cover" style={{ width: 76 * scale, height: 76 * scale, borderRadius: 38 * scale }}/>
            <Text style={[styles.name, { fontSize: Math.max(12, 25 * scale) }]}>{name}</Text>
            <Stars size={33 * scale}/>
          </View>
          <Text style={[styles.quote, { fontSize: quoteSize, lineHeight: quoteSize * 1.43, marginTop: 25 * scale }]}>{`“${quote}”`}</Text>
        </View>)}
      </View>
    </ScrollView>
    {children}
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: ONBOARDING_REVIEW_CREAM },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 550, alignSelf: 'center' },
  title: { color: '#49270F', textAlign: 'center', fontFamily: 'Inter_800ExtraBold' },
  subtitle: { color: '#111111', textAlign: 'center', fontFamily: 'Inter_400Regular' },
  emblem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  stars: { flexDirection: 'row' },
  card: { backgroundColor: '#FFFFFF' },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  name: { flex: 1, color: '#111111', fontFamily: 'Inter_700Bold' },
  quote: { color: '#111111', fontFamily: 'Inter_400Regular' },
});
