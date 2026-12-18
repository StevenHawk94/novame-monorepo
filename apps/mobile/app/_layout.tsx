import {cancelBurrowPageEntry} from '@/lib/burrow-page-entry';
import {prioritizeSystemNotification} from '@/lib/system-notification-open';

import { watchGrowthOpens } from '@/lib/growth-opens';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, View,StyleSheet,type AppStateStatus } from 'react-native';
import {PagePerformance} from '@/components/main/page-performance';
import { Stack, router } from 'expo-router';
import { AppStatusBar } from '@/components/layout/app-status-bar';
import * as Sentry from '@sentry/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { uiWorkPriority } from '@/lib/ui-work-priority';
import { recordTouchStart, recordTouchRelease } from '@/lib/interaction-timing';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AdaptiveAppFrame } from '@/components/layout/adaptive-app-frame';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import * as Font from 'expo-font';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  Inter_900Black,
} from '@expo-google-fonts/inter';

import { ThemeProvider } from '@/theme';
import { supabase } from '@/lib/supabase';
import { getCurrentSession } from '@/lib/auth';
import { deferAccountRestoreNavigation } from '@/lib/account-restore-handoff';
import { observeSessionIdentity,sessionUserId } from '@/lib/session-lifecycle';
import { hasSeenIntro, isAnonymousOnboardingAuthHandoffActive } from '@/lib/onboarding';
import { initIAP, cleanupIAP, reconcileAvailablePurchases } from '@/lib/iap';
import { prewarmCarrotPurchase } from '@/lib/carrot-iap';
import {prepareStoreSubscriptionPricing,refreshStoreSubscriptionPricing} from '@/lib/store-subscription-pricing';
import { fetchSubscriptionTier } from '@/lib/subscription';
import {
  resumeSubscriptionRealtime,
  startSubscriptionRealtime,
  stopSubscriptionRealtime,
} from '@/lib/subscription-realtime';
import {
  resumePairingRealtime,
  startPairingRealtime,
  stopPairingRealtime,
} from '@/lib/pairing-realtime';
import { fetchMeStats } from '@/lib/me-stats';
import { fetchAppConfig } from '@/lib/app-config-api';
import { clearSkinUnlockQueue } from '@/lib/skin-unlock-store';
import {prepareLaunchNotices,launchDeadline,type LaunchNotices} from '@/lib/launch-notices';
import {BurrowLaunchScreen} from '@/components/main/burrow-launch-screen';
import { ForceUpdateGate } from '@/components/main/force-update-gate';
import {AnnouncementLaunchGate} from '@/components/main/announcement-launch-gate';
import {OnboardingAnnouncementGate} from '@/components/main/onboarding-announcement-gate';
import {registerOverlay} from '@/lib/overlay-presence';
import { AppDialogHost } from '@/components/ui/app-dialog';
import { ErrorBoundary } from '@/components/main/error-boundary';
import { hideSplashOnce } from '@/lib/splash';
import { BURROW_LAUNCH_BACKGROUND } from '@/lib/burrow-onboarding-design';
import { beginHomeEntry, observeHomeEntryAppState,recordLaunchPoint,beginColdLaunchBudget,launchBudgetRemainingMs } from '@/lib/home-entry-readiness';
import { openPreparedBurrow } from '@/lib/burrow-page-entry';
import { getBurrowSnapshot,observeBurrowAppState,scheduleBurrowRefresh } from '@/lib/burrow-store';
import {notifyPlushieTouchSignal} from '@/lib/plushie-touch-signals';
import {systemNotificationDestination} from '@/lib/system-notification-routing';
import { captureAnalysisLaunchInactivity } from '@/lib/analysis-refresh-policy';
import { touchActivity } from '@/lib/activity';
import { checkContentVersionInBackground } from '@/lib/content-version';
import {
  pauseDownloadQueue,
  resumeDownloadQueue,
} from '@/lib/download-queue';
import {
  assertAllKeysRegistered,
  purgeLegacyKeys,
  clearOnSignIn,
  clearOnSignOut,
  debugAccountKeysRemaining,
} from '@/shared/storage';
import {
  reconcileDailyReminderSchedule,
  syncRemoteNotificationRegistration,
} from '@/lib/notification-settings';
import {foregroundNotificationPresentation} from '@/lib/notification-presentation';
import {syncNotificationPreferences} from '@/lib/notification-preferences';
import {NotificationInvitationGate} from '@/components/notifications/notification-invitation-gate';
import {NOTIFICATION_EVENT_CATEGORY} from '@novame/domain';
import { emitHomeRefresh } from '@/lib/home-refresh-signal';
import { MetaPrivacyProvider } from '@/components/privacy/meta-privacy-provider';
import { stageForegroundJobs } from '@/lib/ui-idle';
import { CoinRewardBanner,CoinWalletProvider } from '@/components/burrow/coin-reward-banner';
import { CoinPurchaseHost } from '@/components/burrow/coin-purchase-host';

Notifications.setNotificationHandler({
  handleNotification: async () => foregroundNotificationPresentation(),
});
const coldLaunchBudget=beginColdLaunchBudget();

// Per expo-splash-screen official docs: call preventAutoHideAsync in
// the global scope of the module that owns the root component, NOT
// inside a React effect. Doing it inside an effect can run too late
// (after the splash has already auto-hidden when the first component
// mounted), defeating the purpose.
SplashScreen.preventAutoHideAsync().catch(() => {
  // Silent — if it returns false the splash was already hidden, which
  // is fine; we just skip the manual hide path.
});

// Dev-only. Fails loudly if MMKV holds a key that was never declared in
// src/shared/storage/keys.ts. An undeclared key has no scope, which means
// nothing will ever clear it on sign-out -- the exact shape of P0-1.
purgeLegacyKeys();
assertAllKeysRegistered();

// Session routing safety net; it is capped by the shared launch deadline.
const PREWARM_TIMEOUT_MS = 3000;

function isWidgetFriendsUrl(url: string | null | undefined): boolean {
  return /^novame:\/\/friends(?:[/?#]|$)/i.test(url ?? '');
}

/**
 * Root layout for @novame/mobile.
 *
 * Provider tree (outer to inner) — D7 decision A (minimum set):
 *   GestureHandlerRootView    — gesture root (must be outermost)
 *   SafeAreaProvider          — safe area inset calculation
 *   ThemeProvider             — day/night theme via @novame/ui-tokens
 *   <Stack />                 — expo-router file-based routes
 *
 * Stage 4 will add QueryClientProvider for optimistic updates.
 * Stage 3 may add expo-splash-screen prevent/hide control (B14).
 *
 * The global.css import is required by NativeWind v5 — it loads
 * Tailwind utilities and the @theme block defined in mobile root.
 *
 * ----
 * Stage 3.4 — Auth state lifecycle:
 *
 * 1. AppState listener:
 *    - When app comes to foreground → supabase.auth.startAutoRefresh()
 *    - When app goes background → supabase.auth.stopAutoRefresh()
 *    - This is the Supabase-recommended pattern for React Native;
 *      it prevents token refreshes from running while the app is
 *      backgrounded (saves battery, avoids stale state on resume).
 *
 * 2. onAuthStateChange listener (global lifecycle):
 *    - SIGNED_IN with a different UUID → route into the new account, except
 *      an anonymous UUID prepared while onboarding is still in progress.
 *      Recovery of the same UUID must not reset caches or the current page.
 *    - SIGNED_OUT → router.replace to /(auth)/sign-in
 *    - This is what makes sign-out from any screen (e.g. Me page)
 *      automatically navigate back to auth. Individual screens do
 *      not call router themselves on auth changes.
 *    - INITIAL_SESSION records ownership without navigating;
 *      app/index.tsx handles startup redirect explicitly
 *      via getCurrentSession() (avoids race between this listener
 *      and the initial Redirect).
 */
// Crash reporting: enabled only when a DSN is configured (EAS env /
// .env.local EXPO_PUBLIC_SENTRY_DSN) and never in dev sessions.
const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
Sentry.init({
  dsn: SENTRY_DSN,
  enabled: !!SENTRY_DSN && !__DEV__,
  tracesSampleRate: 0.1,
});

function RootLayout() {
  // Must run before AppState/prewarm effects can overwrite the previous-use
  // timestamp; internally guarded so Strict Mode renders are harmless.
  captureAnalysisLaunchInactivity();
  // Only local fonts/session routing hold the initial root mount, within the
  // shared absolute deadline. Home mounts/prepares beneath one matching cover
  // while the lightweight version/announcement check runs in parallel. Tier,
  // stats and optional resources are never extra first-paint gates.
  //
  // Sign-in flow is unaffected: that path goes through
  // /(auth)/signing-in which does its own prewarm. This gate only
  // covers cold starts (process launch), where INITIAL_SESSION is
  // a no-op on the onAuthStateChange listener.
  const [isReady, setIsReady] = useState(false);
  const handledNotificationResponses = useRef(new Set<string>());

  // A bounded launch check runs behind the continuous cover. A confirmed
  // required update replaces navigation entirely; only compatible installs
  // prepare announcement art.
  const [launchNotices,setLaunchNotices]=useState<LaunchNotices|null>(null);
  const launchOverlay=useRef<(()=>void)|null>(null);
  function closeLaunchAnnouncement(){
    setLaunchNotices(value=>value?{...value,announcement:null}:value);
    requestAnimationFrame(()=>{launchOverlay.current?.();launchOverlay.current=null;});
  }
  useEffect(watchGrowthOpens, []);
  useEffect(() => {
    let active = true;
    // Reserve before Main mounts: bonus/connection popups cannot overtake the
    // lightweight check while the actual Home prepares underneath.
    launchOverlay.current=registerOverlay({});
    void prepareLaunchNotices(coldLaunchBudget).catch(()=>({update:{required:false,message:null},announcement:null,userId:null})).then(result=>{
      if(!active)return;
      recordLaunchPoint('notices');
      setLaunchNotices(result);
      if(!result.announcement)requestAnimationFrame(()=>{
        if(active){launchOverlay.current?.();launchOverlay.current=null;}
      });
    });
    return () => {
      active = false;
      launchOverlay.current?.();launchOverlay.current=null;
    };
  }, []);

  // Stage 6 follow-up (commit 31 + commit 33): load Inter font
  // family at startup using expo-font's imperative Font.loadAsync,
  // NOT @expo-google-fonts's useFonts hook.
  //
  // Why not useFonts: pnpm pulled in a duplicate React 18.3.1 copy
  // for @expo-google-fonts/inter@0.4.2 (whose package.json declares
  // no react peerDependency), and React refuses to share fiber state
  // across two React copies. The result was a hard crash on every
  // app launch ("Invalid hook call: useState of null") because
  // useFonts's internal useState was being called against the wrong
  // React instance. Font.loadAsync is a pure function not bound to
  // any React internals, so it sidesteps the dual-React issue.
  //
  // The codebase has 100+ usages of fontFamily: 'Inter_*' across all
  // screens. Before this load, iOS silently fell back to SF Pro for
  // every reference -- explaining why the AI insight UI looked
  // "thinner than the design intends" even with Inter_900Black
  // declared. After this load, every existing fontFamily declaration
  // renders the real Inter glyphs.
  const [fontsLoaded, setFontsLoaded] = useState(false);
  useEffect(() => {
    let active=true;
    void launchDeadline(Font.loadAsync({
      Inter_400Regular,
      Inter_500Medium,
      Inter_600SemiBold,
      Inter_700Bold,
      Inter_800ExtraBold,
      Inter_900Black,
    }),launchBudgetRemainingMs(coldLaunchBudget),undefined)
      .then(() => {if(active){recordLaunchPoint('fonts');setFontsLoaded(true);}})
      .catch((err) => {
        // Graceful degradation: if font load fails (offline, asset
        // corrupted, etc), unblock the app so users still get a
        // working UI with iOS system-font fallback. The dev console
        // captures the error for triage.
        console.warn('[_layout] Font.loadAsync failed:', err);
        if(active)setFontsLoaded(true);
      });
    return()=>{active=false;};
  }, []);

  useEffect(()=>{if(isReady)prioritizeSystemNotification(Notifications.getLastNotificationResponse()?.notification.request.content.data);},[isReady]);
  useEffect(() => {
    if (!isReady || !fontsLoaded) return;
    let active = true;
    const openNotification = (response: Notifications.NotificationResponse | null) => {
      if (!active || !response) return;
      const data = response.notification.request.content.data as { type?: unknown; route?: unknown; reflectId?: unknown; sessionId?: unknown;surpriseId?:unknown;recipientUserId?:unknown } | null;
      if(data?.recipientUserId&&data.recipientUserId!==sessionUserId())return;
      const destination=systemNotificationDestination(data);
      if(destination){
        const id=response.notification.request.identifier;
        if(handledNotificationResponses.current.has(id))return;
        handledNotificationResponses.current.add(id);
        cancelBurrowPageEntry();prioritizeSystemNotification(data);
        setTimeout(()=>{if(active)router.navigate(destination as never);},0);
        Notifications.clearLastNotificationResponse();return;
      }
      if (['game_ready','game_invite'].includes(String(data?.type)) && typeof data?.sessionId === 'string') {
        const responseId = response.notification.request.identifier;
        if (handledNotificationResponses.current.has(responseId)) return;
        handledNotificationResponses.current.add(responseId);
        setTimeout(() => { if (active) openPreparedBurrow({ pathname: '/(main)/game-room', params: { sessionId: data.sessionId as string,...(data.type==='game_ready'?{result:'1'}:{}) } } as never); }, 0);
        Notifications.clearLastNotificationResponse();
        return;
      }
      if (data?.type !== 'partner_reflect') return;
      const responseId = response.notification.request.identifier;
      if (handledNotificationResponses.current.has(responseId)) return;
      handledNotificationResponses.current.add(responseId);
      // Cover the destination before invalidating its cached feed. Home now
      // releases this gate only after the forced partner-feed/bubble read and
      // its final native visual layout are both ready.
      beginHomeEntry({ target: 'home', forceHomeData: true });
      emitHomeRefresh();
      // Let expo-router finish mounting its root navigator on a cold launch,
      // then select Home. The pending refresh pulse survives if Home has not
      // mounted yet and forces a network read as soon as it does.
      setTimeout(() => {
        if (active) router.navigate('/(main)/(tabs)' as never);
      }, 0);
      Notifications.clearLastNotificationResponse();
    };

    openNotification(Notifications.getLastNotificationResponse());
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(openNotification);
    const receivedSubscription = Notifications.addNotificationReceivedListener(notification => {
      const data=notification.request.content.data;
      if(AppState.currentState!=='active'||!sessionUserId()||!Object.hasOwn(NOTIFICATION_EVENT_CATEGORY,String(data?.type))||(data?.recipientUserId&&data.recipientUserId!==sessionUserId()))return;
      // Hint only. Authenticated bootstrap and preparation still own unread /
      // openability. Receipt never navigates, marks read, or plays feedback.
      if(data.type==='plushie_touch'&&(data.touchLive===true||data.note7===true)){notifyPlushieTouchSignal(sessionUserId()!);return;}
      scheduleBurrowRefresh();
    });
    return () => {
      active = false;
      responseSubscription.remove();
      receivedSubscription.remove();
    };
  }, [fontsLoaded, isReady]);

  useEffect(() => {
    if (!isReady || !fontsLoaded) return;
    let lastHandledAt = 0;
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (!isWidgetFriendsUrl(url)) return;
      const now = Date.now();
      if (now - lastHandledAt < 750) return;
      lastHandledAt = now;
      // Native widgets point to Paired. Keep its cached page mounted under the
      // cover while pairing + reflection feed are force-revalidated.
      beginHomeEntry({ target: 'friends', forceHomeData: true });
      router.navigate('/(main)/(tabs)/friends' as never);
    });
    return () => subscription.remove();
  }, [fontsLoaded, isReady]);

  // Cold start restores the local session, then renders immediately. Remote
  // caches refresh in the background under their own lazy TTLs, so a slow
  // network can never hold the native splash screen open.
  useEffect(() => {
    let cancelled = false;
    let prewarmReleased = false;
    let cancelWarmup:(()=>void)|undefined;

    const finish = () => {
      if (!cancelled && !prewarmReleased) {
        prewarmReleased = true;
        setIsReady(true);
      }
    };

    const timeoutId = setTimeout(() => {
      if (!cancelled) {
        console.warn('[layout] cold-start prewarm timeout, hiding splash anyway');
      }
      finish();
    }, Math.min(PREWARM_TIMEOUT_MS,launchBudgetRemainingMs(coldLaunchBudget)));

    void (async () => {
      try {
        const [initialUrl,session] = await Promise.all([
          launchDeadline(Linking.getInitialURL(),Math.min(500,launchBudgetRemainingMs(coldLaunchBudget)),null),
          getCurrentSession('launch'),
        ]);
        if(cancelled||prewarmReleased)return;
        recordLaunchPoint('auth');
        const initialNotification = Notifications.getLastNotificationResponse();
        const initialNotificationData = initialNotification?.notification.request.content.data as { type?: unknown; reflectId?: unknown } | null;
        if (initialNotificationData?.type === 'partner_reflect') {
          beginHomeEntry({ target: 'home', forceHomeData: true });
        } else if (isWidgetFriendsUrl(initialUrl)) {
          beginHomeEntry({ target: 'friends', forceHomeData: true });
        }
        const userId = session?.user?.id;
        // Keep entitlement and signed launch checks immediate. Content pointers
        // and profile statistics are optional display reads, never entry gates.
        if(userId)void fetchSubscriptionTier(userId).catch(()=>{});
        else void fetchAppConfig();
        cancelWarmup=stageForegroundJobs([
          {delayMs:450,run:()=>{void checkContentVersionInBackground();}},
          {delayMs:800,run:()=>{if(userId && sessionUserId()===userId)void fetchMeStats(userId).catch(()=>{});}},
        ]);
      } catch (e) {
        console.warn('[layout] cold-start prewarm error:', e);
      } finally {
        clearTimeout(timeoutId);
        finish();
      }
    })();

    return () => {
      cancelled = true;
      cancelWarmup?.();
      clearTimeout(timeoutId);
    };
  }, []);

  // Hide the native splash once we're ready. Separate effect from
  // the prewarm itself so React re-renders the JSX (return <Stack />)
  // before hideAsync triggers — avoids a 1-frame blank window between
  // splash hide and first paint.
  // Splash is no longer hidden here on prewarm completion. Industry-
  // standard pattern: the native splash stays up until the first real
  // destination screen has actually painted its initial content, then
  // calls hideSplashOnce() — guaranteeing no blank/placeholder frame
  // between splash and content. Each destination hides it from its own
  // "content is painted" signal, not on mere layout:
  //   - home:       the character VideoView's onFirstFrameRender (the
  //                 first frame is painted, so no black gap on hand-off).
  //   - onboarding: the page <Image>'s onLoad.
  //   - auth:       its root onLayout.
  //
  // This effect is only a defensive fallback: if no destination screen
  // ever signals (unexpected error, navigation edge case, or a signal
  // that never fires), force the splash to hide after 10s so the user is
  // never stuck on it.
  useEffect(() => {
    const fallback = setTimeout(() => {
      hideSplashOnce();
    }, 10000);
    return () => clearTimeout(fallback);
  }, []);

  useEffect(() => {
    // ---- AppState: control auto-refresh based on foreground/background ----
    let cancelForegroundJobs: (() => void) | null = null;
    let previousState = AppState.currentState;
    let isInitialPass = true;
    const handleAppStateChange = (state: AppStateStatus) => {
      const becameActive = state === 'active' && previousState !== 'active';
      const returnedFromBackground=state==='active'&&previousState==='background';
      const shouldCheckContentVersion = !isInitialPass && becameActive;
      isInitialPass = false;
      previousState = state;
      observeBurrowAppState(state);
      if (state !== 'active') uiWorkPriority.reset();
      observeHomeEntryAppState(state);
      cancelForegroundJobs?.();
      cancelForegroundJobs = null;
      if (state === 'active') {
        supabase.auth.startAutoRefresh();
        // No splash/navigation dependency. Refresh storefront display data on
        // a real return, not every page focus or every native permission sheet.
        if(returnedFromBackground)void refreshStoreSubscriptionPricing();
        // Cache is already paintable. Stagger recovery work after the first
        // interaction frame instead of starting seven native/network jobs at
        // once while Home or the current tab is becoming visible.
        cancelForegroundJobs = stageForegroundJobs([
          { delayMs: 0, run: () => { void touchActivity(); } },
          { delayMs: 80, run: () => {
            void resumeSubscriptionRealtime().catch((error) => {
              console.warn('[layout] entitlement realtime resume failed:', error);
            });
          } },
          { delayMs: 180, run: () => {
            void resumePairingRealtime().catch((error) => {
              console.warn('[layout] pairing realtime resume failed:', error);
            });
          } },
          // Google Play can complete a pending purchase in the background.
          { delayMs: 420, run: () => { void reconcileAvailablePurchases(); } },
          { delayMs: 500, run: () => { if (sessionUserId()) prewarmCarrotPurchase(); } },
          { delayMs: 650, run: () => { void syncNotificationPreferences();void syncRemoteNotificationRegistration(); } },
          { delayMs: 900, run: () => { void reconcileDailyReminderSchedule(); } },
          // Cold start already launches this probe above. Only a genuine
          // background -> foreground transition should launch another one.
          ...(shouldCheckContentVersion
            ? [{ delayMs: 1_150, run: () => { void checkContentVersionInBackground(); } }]
            : []),
          // R2 work is file-only/idle on Android, but starting its native task
          // inventory after recovery prevents competition with the first tab.
          { delayMs: Platform.OS === 'android' ? 3_800 : 1_350, run: resumeDownloadQueue },
        ]);
      } else {
        supabase.auth.stopAutoRefresh();
        pauseDownloadQueue();
        void stopSubscriptionRealtime().catch((error) => {
          console.warn('[layout] entitlement realtime stop failed:', error);
        });
        void stopPairingRealtime().catch((error) => {
          console.warn('[layout] pairing realtime stop failed:', error);
        });
      }
    };
    // Run once on mount to set the initial state correctly.
    handleAppStateChange(AppState.currentState);
    // Stage 5.IAP.2: register global StoreKit 2 purchase listener.
    void initIAP().then(()=>prepareStoreSubscriptionPricing());

    const appStateSub = AppState.addEventListener('change', handleAppStateChange);

    // ---- onAuthStateChange: drive navigation on sign-in / sign-out ----
    const {
      data: { subscription: authSub },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') {
        observeSessionIdentity(session?.user?.id ?? null);
        if (session?.user?.id) setTimeout(() => {
          if (sessionUserId() === session.user.id && AppState.currentState === 'active') prewarmCarrotPurchase();
          void reconcileAvailablePurchases();
          void syncRemoteNotificationRegistration();
        }, 0);
        return;
      }
      if (event === 'SIGNED_IN') {
        const previousUserId = sessionUserId();
        const sameIdentity = observeSessionIdentity(session?.user?.id ?? null);
        if (session?.user?.id) setTimeout(() => {
          if (!sameIdentity && sessionUserId() === session.user.id && AppState.currentState === 'active') prewarmCarrotPurchase();
          void reconcileAvailablePurchases();
          void syncRemoteNotificationRegistration({ force: true });
        }, 0);
        if (sameIdentity) return;
        const isAnonymous =
          (session?.user as { is_anonymous?: boolean } | undefined)?.is_anonymous ?? false;

        // The onboarding paywall prepares its anonymous UUID before opening
        // StoreKit / Play Billing. That auth event is identity preparation,
        // not onboarding completion: keep the current screen mounted so the
        // user can finish the store sheet and the remaining onboarding steps.
        // A deliberate sign-in to an existing Apple/Google/email account is
        // non-anonymous and still follows the normal signing-in route below.
        if (isAnonymous && (!hasSeenIntro() || isAnonymousOnboardingAuthHandoffActive())) {
          if (session?.user?.id) {
            void startSubscriptionRealtime(session.user.id).catch((error) => {
              console.warn('[layout] onboarding entitlement realtime start failed:', error);
            });
            void startPairingRealtime(session.user.id).catch((error) => {
              console.warn('[layout] onboarding pairing realtime start failed:', error);
            });
          }
          return;
        }

        // Only a DIFFERENT identity reaches this point. Supabase also emits
        // SIGNED_IN when recovering the same session; that must not clear
        // caches or replace a page the user is currently interacting with.
        // Switching to an existing Apple/Google/email account still scrubs
        // the outgoing owner's caches even without a preceding SIGNED_OUT.
        //
        // Every 'user'-scoped key goes, not the four this handler happened to
        // name. Which keys those are is decided in shared/storage/keys.ts, once,
        // rather than remembered here every time someone adds a cache.
        //
        // 'preauth' is deliberately spared. novame_onboarding_state holds
        // answers the *arriving* user typed minutes ago, and
        // syncOnboardingIfPending() below reads MMKV on its first synchronous
        // line -- clear it here and pendingSync reads false, the sync never
        // runs, and their aspire words never reach the server. The old comment
        // that used to sit here got the conclusion right for the wrong reason.
        //
        // novame.shipping is NOT spared, despite what that comment claimed. It
        // is the previous user's home address, and it renders straight into
        // the next user's shipping form.
        try {
          clearOnSignIn();
        } catch (e) {
          console.warn('[layout] sign-in cache clear failed:', e);
        }
        // Dev-only. Only registered preauth/device keys should survive here;
        // anything user-scoped is a key that outlived its owner.
        debugAccountKeysRemaining('SIGNED_IN');
        if (session?.user?.id) {
          void startSubscriptionRealtime(session.user.id).catch((error) => {
            console.warn('[layout] entitlement realtime start failed:', error);
          });
          void startPairingRealtime(session.user.id).catch((error) => {
            console.warn('[layout] pairing realtime start failed:', error);
          });
        }

        // Fire-and-forget onboarding sync if there is pending mmkv data
        // from a fresh onboarding completion. Errors are logged and
        // swallowed inside syncOnboardingIfPending so navigation never
        // blocks. Stage 3.5 (B40) deferred this from 3.4 step 5.
        // Stage 5.WR.2 (Bug 2 fix): route through signing-in screen
        // so it can prewarm character-state / subscription / me-stats
        // before home renders. Avoids the "Loading..." speech bubble
        // and missing Me page header on first frame after sign-in.
        const continueSignIn = () => router.replace('/(auth)/signing-in');
        if (!isAnonymous && session?.user?.id &&
          deferAccountRestoreNavigation(previousUserId, session.user.id, continueSignIn)) return;
        continueSignIn();
      } else if (event === 'SIGNED_OUT') {
        observeSessionIdentity(null);
        void stopSubscriptionRealtime().catch((error) => {
          console.warn('[layout] entitlement realtime sign-out failed:', error);
        });
        void stopPairingRealtime().catch((error) => {
          console.warn('[layout] pairing realtime sign-out failed:', error);
        });
        // Stage 5.IAP.5 (Bug #5): clear all per-user MMKV caches so
        // the next user (or fresh sign-in) does not see stale data
        // from the previous user. Per Supabase official guidance for
        // SIGNED_OUT: 'Use this to clean up any local storage your
        // application has associated with the user.'
        try {
          // 'user' + 'preauth'. The onboarding draft belonged to the account
          // that is leaving, and every cache derived from an authenticated
          // request goes with it -- including the pointer to an unpublished
          // voice recording, whose .m4a is deleted by that key's onClear hook.
          //
          // novame_app_config is no longer cleared. It is 'device' scoped:
          // pricing and unlock thresholds are properties of the app, not of
          // the account. The old handler cleared it "defensively", which bought
          // nothing and cost a refetch on every sign-out.
          clearOnSignOut();
          // An in-memory queue, not MMKV. The registry cannot see it, so it
          // still has to be drained by hand: leftover unlock modals from the
          // prior session would otherwise flash on the next sign-in.
          clearSkinUnlockQueue();
        } catch (e) {
          console.warn('[layout] sign-out cache clear failed:', e);
        }
        // Dev-only. Should print zero survivors. Whatever it does print is
        // what the next user to sign in on this phone would have read.
        debugAccountKeysRemaining('SIGNED_OUT');
        router.replace('/(auth)/sign-in');
      }
      // TOKEN_REFRESHED / USER_UPDATED do not navigate or clear caches.
    });

    return () => {
      cancelForegroundJobs?.();
      appStateSub.remove();
      authSub.unsubscribe();
      void stopSubscriptionRealtime().catch((error) => {
        console.warn('[layout] entitlement realtime cleanup failed:', error);
      });
      void stopPairingRealtime().catch((error) => {
        console.warn('[layout] pairing realtime cleanup failed:', error);
      });
      void cleanupIAP();
    };
  }, []);

  // While prewarm runs, return null so React doesn't render the
  // app tree. The native splash (kept visible by preventAutoHideAsync)
  // remains on screen. Per expo-splash-screen official example, this
  // is the canonical pattern.
  // Do not paint destination screens with a system-font fallback and then
  // swap to Inter after the first interaction. Besides visible typography
  // flicker, that changed the Onboarding hero from regular to bold only after
  // tapping Start. Both gates are local and fail open, so this cannot turn a
  // network delay into a blocked launch.
  if (!isReady || !fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}
      onTouchStart={event => { recordTouchStart();uiWorkPriority.touch(event.nativeEvent.touches.length); }}
      onTouchMove={event => uiWorkPriority.touch(event.nativeEvent.touches.length)}
      onTouchEnd={event => { recordTouchRelease(); uiWorkPriority.touch(event.nativeEvent.touches.length); }}
      onTouchCancel={() => uiWorkPriority.touch(0)}>
      <AdaptiveAppFrame>
        <BottomSheetModalProvider>
          <SafeAreaProvider>
            <ThemeProvider>
              <ErrorBoundary>
                {launchNotices?.update.required?<ForceUpdateGate message={launchNotices.update.message}/>:<MetaPrivacyProvider startupReady={!!launchNotices}>
                  <CoinWalletProvider>
                  <PagePerformance/>
                  <Stack
                    screenOptions={{
                      // Match the launch/entry cover. Destination screens paint
                      // their own backgrounds, while any native-to-JS redirect
                      // gap stays the same brown as the shared launch logo.
                      headerShown: false,
                      contentStyle: { backgroundColor: BURROW_LAUNCH_BACKGROUND },
                      animation: 'none',
                      gestureEnabled: false,
                      fullScreenGestureEnabled: false,
                    }}
                  />
                  {launchNotices?.announcement&&launchNotices.userId?<AnnouncementLaunchGate announcement={launchNotices.announcement} userId={launchNotices.userId} onClose={closeLaunchAnnouncement}/>:null}
                  <OnboardingAnnouncementGate/>
                  <AppStatusBar />
                  <AppDialogHost />
                  <CoinRewardBanner />
                  <CoinPurchaseHost />
                  <NotificationInvitationGate />
                  {!launchNotices?<View style={[StyleSheet.absoluteFillObject,{zIndex:10001,elevation:10001}]} accessibilityViewIsModal onLayout={hideSplashOnce}><BurrowLaunchScreen/></View>:null}
                  </CoinWalletProvider>
                </MetaPrivacyProvider>}
              </ErrorBoundary>
            </ThemeProvider>
          </SafeAreaProvider>
        </BottomSheetModalProvider>
      </AdaptiveAppFrame>
    </GestureHandlerRootView>
  );
}

export default Sentry.wrap(RootLayout);
