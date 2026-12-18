import { useEffect, useState } from 'react';
import { BurrowLaunchScreen } from '@/components/main/burrow-launch-screen';
import { Redirect } from 'expo-router';

import { getCurrentSession } from '@/lib/auth';
import { hasSeenIntro } from '@/lib/onboarding';
import { beginHomeEntry, getHomeEntryState,releaseColdLaunchBudget,coldLaunchRemainingMs } from '@/lib/home-entry-readiness';

/**
 * Entry router. Home mounts beneath a short paint hand-off; image/network
 * callbacks never gate the destination or the rest of the remote library.
 *
 * GUEST MODE (2026-07-26): the app never forces a login. A signed-in (or
 * anonymous) completed session goes home; a fresh install goes to onboarding.
 * Onboarding may create its ANONYMOUS session before purchase, so an anonymous
 * session does not bypass onboarding until the local completion marker exists.
 * A returning session-less launch silently re-establishes an anonymous session
 * and goes home. The classic sign-in screen only appears when anonymous auth is
 * unavailable, or via "Already have an account? Log in".
 *
 * While the local route resolves, iOS shows the bundled full-screen splash.
 * Android keeps its native solid-colour + centred-icon splash visible until
 * the destination paints, avoiding a second full-screen splash transition.
 * No remote asset download is awaited here.
 */
type Route = 'main' | 'friends' | 'onboarding' | 'bootstrap' | 'signin';

// Supabase normally restores the persisted session from AsyncStorage almost
// instantly. On a few Android process restarts the auth storage lock can take
// an unbounded amount of time, though. Never let that keep the JS splash on
// screen forever: the bootstrap route can finish/retry auth independently.
const SESSION_RESTORE_TIMEOUT_MS = 2000;

async function getLaunchSession() {
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([
    getCurrentSession('launch'),
    new Promise<null>((resolve) => {timer=setTimeout(() => resolve(null), Math.min(SESSION_RESTORE_TIMEOUT_MS,coldLaunchRemainingMs()));}),
  ]);}finally{if(timer!==undefined)clearTimeout(timer);}
}

export default function Index() {
  const [route, setRoute] = useState<Route | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const session = await getLaunchSession();
      if (cancelled) return;
      const introSeen = hasSeenIntro();
      const isAnonymous =
        (session?.user as { is_anonymous?: boolean } | undefined)?.is_anonymous ?? false;
      if (session && (!isAnonymous || introSeen)) {
        const pendingEntry = getHomeEntryState();
        if (pendingEntry.pending && pendingEntry.target === 'friends') {
          setRoute('friends');
        } else {
          beginHomeEntry({ target: 'home', forceHomeData: true, returning: !pendingEntry.pending });
          setRoute('main');
        }
      } else if (!introSeen) {
        setRoute('onboarding');
      } else {
        // Never perform a network auth mutation while the full-screen entry
        // splash is mounted. Bootstrap owns the bounded anonymous-session
        // recovery and always releases its UI within a few seconds.
        setRoute('bootstrap');
      }
      // Home has adopted the cold budget (or onboarding owns a later, fresh
      // entry). Never leave a stale reservation for a future navigation.
      releaseColdLaunchBudget();
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (route === null) {
    // Keep the native launch screen above this neutral fallback until the
    // resolved destination has mounted its own first-paint cover. Hiding it
    // from this intermediate redirect route exposed the navigator background
    // for one frame on iOS. Home/Paired, onboarding and auth each own their
    // final hideSplashOnce() hand-off.
    return <BurrowLaunchScreen />;
  }
  if (route === 'main') return <Redirect href="/(main)/(tabs)" />;
  if (route === 'friends') return <Redirect href="/(main)/(tabs)/friends" />;
  if (route === 'onboarding') return <Redirect href="/(onboarding)" />;
  if (route === 'bootstrap') return <Redirect href="/(auth)/signing-in" />;
  return <Redirect href="/(auth)/sign-in" />;
}
