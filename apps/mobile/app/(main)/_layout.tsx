import {PlusBonusHandoff} from '@/components/paywall/plus-bonus-handoff';
import {TameGate} from '@/components/burrow/tame-gate';
import {PressPassGate} from '@/components/burrow/press-pass-gate';
import {DoodleInvitationBanner} from '@/components/burrow/doodle-invitation-banner';
import {GIFT_ROOM_BACKGROUND} from '@/lib/burrow-map-model';
import {startStarterDelivery} from '@/lib/onboarding-gift-delivery';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { Stack } from 'expo-router';
import { BurrowToastHost } from '@/components/burrow/burrow-toast-host';
import { ratingNavigationListeners, resetNavigationTransitions } from '@/lib/rating-navigation';

import { OfficialRatingGate } from '@/components/rating/official-rating-gate';
import { HomeEntryGate } from '@/components/main/home-entry-gate';
import { BurrowEnvironmentGate } from '@/components/burrow/burrow-environment-gate';
import { useReflectSettlementRecovery } from '@/lib/use-reflect-settlement-recovery';
import { AndroidCompactTypographyProvider } from '@/components/ui/android-compact-typography';
import {androidInteractiveScreenLayout} from '@/components/main/android-interactive-card';
import { AndroidPageBackBoundary } from '@/components/main/android-page-back-boundary';
import { getCurrentSession } from '@/lib/auth';
import { syncOnboardingCompanion, syncOnboardingProfile } from '@/lib/onboarding';
import { syncProfileAvatar } from '@/lib/avatar-upload-queue';
import {syncLocalProfileAvatar,onProfileAvatarCommitted} from '@/lib/profile-avatar-local';
import { syncAccountProfile } from '@/lib/account-profile-local';
import {sessionUserId} from '@/lib/session-lifecycle';
import {invalidateMeStats,fetchMeStats} from '@/lib/me-stats';
import {scheduleBurrowRefresh,getBurrowSnapshot} from '@/lib/burrow-store';
import {unreadBurrowUpdateIds} from '@/lib/burrow-attention';
import { BurrowMusicGate } from '@/components/burrow/burrow-music';
import { useSceneSoundPreparation } from '@/lib/use-scene-sounds';
import { GalleryReceiveGate } from '@/components/burrow/gallery-receive-gate';
import { AdventureArrivalGate } from '@/components/burrow/adventure-arrival-gate';
import { BurrowSyncGate } from '@/components/burrow/burrow-sync-gate';
import {BurrowNotificationLaunchGate} from '@/components/burrow/burrow-notification-launch-gate';
import { PartnerConnectionGate } from '@/components/main/partner-connection-gate';
import { GameSyncGate } from '@/components/burrow/game-sync-gate';
import {PlushieTouchSyncGate} from '@/components/burrow/plushie-touch-sync-gate';
import { BurrowPageEntryOverlay } from '@/components/burrow/burrow-page-entry-overlay';
import { SurpriseArrivalGate } from '@/components/burrow/surprise-arrival-gate';
import { MAIN_CARD_OPTIONS, MAIN_ADVENTURE_INPUT_OPTIONS, MAIN_TAB_OPTIONS, burrowDetailOptions,roomInteractionOptions,mainCardContentStyle } from '@/lib/main-navigation-options';
import { useMajorUpdateEnabled } from '@/lib/use-major-update';
import {burrowDestinationId} from '@/lib/burrow-destination-model';

/**
 * Authenticated app layout.
 *
 * useStudyClaimDetector() went with the willpower system (D5).
 *
 * Burrow cards retain their existing navigation and durable-input policies.
 * Retired links forward without mounting a legacy screen or transition.
 */
export default function MainLayout() {
  const majorUpdate = useMajorUpdateEnabled();
  useSceneSoundPreparation(majorUpdate);
  useEffect(()=>majorUpdate?startStarterDelivery():undefined,[majorUpdate]);
  useReflectSettlementRecovery();
  useEffect(() => {
    let active = true;
    const resumePendingOnboarding = (force = false) => {
      void getCurrentSession().then((session) => {
        if (!active || !session?.user?.id) return;
        void syncOnboardingCompanion(session.user.id, { force });
        void syncOnboardingProfile(session.user.id, { force });
        void syncProfileAvatar(session.user.id, { force });
        void syncLocalProfileAvatar();
        void syncAccountProfile();
      }).catch(() => {});
    };
    // A cold returning launch goes directly to Main instead of signing-in.
    // Force one attempt on mount so a task survives process termination.
    resumePendingOnboarding(true);
    const avatarChanged=onProfileAvatarCommitted(()=>{
      const owner=sessionUserId();if(!owner)return;
      invalidateMeStats();void fetchMeStats(owner,{force:true}).catch(()=>{});scheduleBurrowRefresh();
    });
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') resumePendingOnboarding();
      else resetNavigationTransitions();
    });
    return () => { active = false; subscription.remove();avatarChanged(); resetNavigationTransitions(); };
  }, []);
  return (
    <AndroidCompactTypographyProvider><AndroidPageBackBoundary>
      <HomeEntryGate>
        <BurrowEnvironmentGate enabled={majorUpdate}>
        <Stack
          screenLayout={androidInteractiveScreenLayout}
          screenListeners={ratingNavigationListeners}
          screenOptions={MAIN_CARD_OPTIONS}
        >
          <Stack.Screen
            name="(tabs)"
            options={MAIN_TAB_OPTIONS}
          />
          <Stack.Screen name="room-interaction" options={({route})=>{
            const data=getBurrowSnapshot().data;
            return roomInteractionOptions(route.params as Record<string,unknown>|undefined,!data||unreadBurrowUpdateIds(data,'letters').length>0);
          }} />
          <Stack.Screen name="plushie-touch" options={{ contentStyle: mainCardContentStyle('#502B1E') }} />
          <Stack.Screen name="love-note-history" options={{ contentStyle: mainCardContentStyle('#FFFAF2') }} />
          <Stack.Screen name="love-note-detail" options={{ contentStyle: mainCardContentStyle('#FFFAF2') }} />
          <Stack.Screen name="gift-library" options={{ contentStyle: mainCardContentStyle('#874727') }} />
          <Stack.Screen name="gift-preview" options={{ contentStyle: mainCardContentStyle('#FFF8EC') }} />
          <Stack.Screen name="music-player" options={{ contentStyle: mainCardContentStyle('#24150F') }} />
          <Stack.Screen name="menu" options={{
            ...MAIN_CARD_OPTIONS,
            contentStyle: mainCardContentStyle('#FFF9F0'),
          }} />
          <Stack.Screen name="toy-collection" options={{ fullScreenGestureEnabled: false, contentStyle: mainCardContentStyle('#FFFAF2') }} />
          <Stack.Screen name="toy-shop" options={{ fullScreenGestureEnabled: false, contentStyle: mainCardContentStyle('#FFFAF2') }} />
          <Stack.Screen name="coin-shop" options={{ presentation: 'transparentModal', animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }} />
          <Stack.Screen name="insufficient-coins" options={{ presentation: 'transparentModal', animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }} />
          <Stack.Screen name="pair-partner" options={{ presentation: 'transparentModal', animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }} />
          <Stack.Screen name="partner-connected" options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: '#572B1A' } }} />
          <Stack.Screen name="pairing-notification-settings" options={MAIN_CARD_OPTIONS} />
          <Stack.Screen name="burrow-detail" dangerouslySingular={burrowDestinationId} options={({ route }) => burrowDetailOptions(route.params as Record<string, unknown>)} />
          <Stack.Screen name="affection-detail" options={{ contentStyle: mainCardContentStyle('#ED8390') }} />
          <Stack.Screen name="game-room" />
          <Stack.Screen name="press-pass" options={{ contentStyle:mainCardContentStyle('#fffaf1') }} />
          <Stack.Screen name="date-ideas" options={{ contentStyle:mainCardContentStyle('#482715') }} />
          <Stack.Screen name="date-list" options={{ contentStyle:mainCardContentStyle('#482715') }} />
          <Stack.Screen name="doodle-room" options={{ contentStyle:mainCardContentStyle('transparent') }} />
          <Stack.Screen name="doodle-history" options={{ contentStyle:mainCardContentStyle('#502B1E') }} />
          <Stack.Screen name="jar-shop" options={{ contentStyle:mainCardContentStyle('#503c61') }} />
          <Stack.Screen name="moods" options={{ contentStyle:mainCardContentStyle('#e6cfb9') }} />
          <Stack.Screen name="surprise-window" options={{ contentStyle:mainCardContentStyle('#4A291E') }} />
          <Stack.Screen name="surprise-room" options={({route})=>(route.params as {receive?:string}|undefined)?.receive==='1'
            ? {presentation:'transparentModal',animation:(route.params as {giftCenter?:string})?.giftCenter||(route.params as {studio?:string})?.studio==='1'?'none':'fade',gestureEnabled:false,contentStyle:{backgroundColor:'transparent'}}
            : {contentStyle:mainCardContentStyle(GIFT_ROOM_BACKGROUND)}}/>
          <Stack.Screen name="moment-detail" />
          <Stack.Screen name="shop-detail" />
          {/* This group contains settings/detail pages, not a sheet. Actual
              sheets and protected input tasks have explicit options below. */}
          <Stack.Screen name="(modals)" />
          <Stack.Screen
            name="ai-consent"
            options={{ presentation: 'transparentModal', animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }}
          />
          {['item-sheet','companion-sheet','quiet-wins','new-lens','true-north','friend-add','friends-list',
            'friend-profile','their-patterns','friend-detail','my-logs','reflect-detail','friend-reflect-detail',
            'guess','guesses'].map(name => <Stack.Screen key={name} name={name}
              options={{animation:'none',gestureEnabled:false,contentStyle:{backgroundColor:'transparent'}}} />)}
          <Stack.Screen name="tame-enemy" options={MAIN_CARD_OPTIONS} />
          <Stack.Screen name="visit-master" options={majorUpdate ? { animation: 'none', gestureEnabled: false } : MAIN_CARD_OPTIONS} />
          {['quest-custom', 'quest-pick', 'quest-write-own'].map(name => <Stack.Screen key={name} name={name} options={majorUpdate ? { animation: 'none', gestureEnabled: false } : MAIN_CARD_OPTIONS} />)}
          <Stack.Screen
            name="reflect"
            options={{
              presentation: 'card',
              animation: 'slide_from_bottom',
              animationDuration: 250,
              gestureEnabled: false,
              // The bundled sunset art can take one frame to decode on its
              // first visit. Match that art instead of exposing the stack's
              // shared deep-brown fallback during the transition.
              contentStyle: { backgroundColor: '#FE6F79' },
            }}
          />
          <Stack.Screen name="reflect-typing" options={majorUpdate ? MAIN_ADVENTURE_INPUT_OPTIONS
            : { presentation: 'fullScreenModal', animation: 'slide_from_bottom', gestureEnabled: false }} />
          <Stack.Screen name="reflect-guided" options={majorUpdate ? MAIN_ADVENTURE_INPUT_OPTIONS
            : { presentation: 'fullScreenModal', animation: 'slide_from_bottom', gestureEnabled: false }} />
          <Stack.Screen name="shared-memory-create" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', gestureEnabled: false }} />
          <Stack.Screen
            name="thump"
            options={{
              presentation: 'card',
              animation: 'none',
              animationDuration: 250,
              gestureEnabled: false,
              // Retired route: reveal the existing tabs, never paint an alias.
              contentStyle: { backgroundColor: 'transparent' },
            }}
          />
        </Stack>
        <PlusBonusHandoff />
        <OfficialRatingGate />
        <BurrowMusicGate />
        <AdventureArrivalGate />
        {majorUpdate&&<><PressPassGate/><TameGate/><GalleryReceiveGate /></>}
        <SurpriseArrivalGate />
        <BurrowSyncGate />
        {majorUpdate&&<DoodleInvitationBanner/>}
        {majorUpdate&&<BurrowNotificationLaunchGate/>}
        <GameSyncGate />
        {majorUpdate&&<PlushieTouchSyncGate/>}
        {majorUpdate && <PartnerConnectionGate />}
        {majorUpdate && <BurrowPageEntryOverlay />}
        <BurrowToastHost />
        </BurrowEnvironmentGate>
      </HomeEntryGate>
    </AndroidPageBackBoundary></AndroidCompactTypographyProvider>
  );
}
