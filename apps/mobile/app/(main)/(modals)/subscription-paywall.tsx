import {PlusWelcome} from '@/components/paywall/plus-welcome';
import {verifiedWelcome,welcomeCurrent,handoffPlusBonus} from '@/lib/plus-welcome-flow';
import { useEffect, useState, useRef } from 'react';
import { userErrorMessage } from '@/lib/user-error-message';
import { Platform, Linking } from 'react-native';
import { showAccountSafety } from '@/components/auth/account-connection-dialogs';
import { sessionEpoch, sessionUserId } from '@/lib/session-lifecycle';
import { appAlert } from '@/components/ui/app-dialog';
import {useNavigation} from '@react-navigation/native';
import { router } from 'expo-router';
import { showManageSubscriptionsIOS } from 'expo-iap';

import { haptics } from '@/lib/haptics';
import {
  purchaseSubscription,
  restoreSubscriptions,
  onPurchaseComplete,
  onPurchaseError,
} from '@/lib/iap';
import { useBurrowSelector } from '@/lib/burrow-store';
import { useSubscriptionTier } from '@/lib/use-subscription-tier';
import { supabase } from '@/lib/supabase';
import { emitHomeRefresh } from '@/lib/home-refresh-signal';
import { BurrowPaywallPage } from '@/components/paywall/burrow-paywall-page';
import { useStoreSubscriptionPricing } from '@/hooks/use-store-subscription-pricing';

/**
 * One shared two-step presentation for every entry, including onboarding
 * and historical promotion routes. Monthly/yearly store products unchanged.
 *
 * Behaviors preserved from the previous paywall: global purchase listeners
 * (complete → welcome → bonus → account safety;
 * error → alert), restore purchases (App Store requirement), dismiss →
 * home refresh, already-subscribed → Apple's manage-subscriptions page,
 * 'scheduled' outcomes explained (the one alert that must stay).
 */
type Phase = 'benefits' | 'plans';

export default function SubscriptionPaywallModal({ onContinue, onClose }: { onContinue?: () => void; onClose?: () => void } = {}) {
  const partnerName = useBurrowSelector(({data, pairInvalidated}) => {
    if (pairInvalidated || !data?.pairAccessVerified || data.profile.id !== sessionUserId()) return undefined;
    return data.partner ? data.partner.display_name?.trim() || 'your partner' : null;
  });
  const isPaid = useSubscriptionTier() !== 'free';

  const [phase, setPhase] = useState<Phase>('benefits');
  const [plan, setPlan] = useState<'yearly' | 'monthly'>('yearly');
  const [busy, setBusy] = useState<'idle' | 'purchasing' | 'restoring'>('idle');
  const openingPlans = false;
  const {
    pricing,
    status: priceStatus,
    load: loadPrices,
    retry: retryPrices,
    isCurrent: pricingIsCurrent,
  } = useStoreSubscriptionPricing(true);

  const [welcome,setWelcome]=useState<ReturnType<typeof verifiedWelcome>>(null);
  const leaving=useRef(false);
  const navigation=useNavigation();
  function finishWelcome(popping=false){
    if(!welcome||!welcomeCurrent(welcome)||leaving.current)return;
    leaving.current=true;
    const {owner,epoch}=welcome;
    handoffPlusBonus(welcome,()=>{
      const isCurrent = () => sessionUserId() === owner && sessionEpoch() === epoch;
      void supabase.auth.getUser().then(({ data }) => {
        const user = data.user;
        if (!isCurrent() || user?.id !== owner || user.is_anonymous !== true) return;
        setTimeout(() => {
          if (!isCurrent()) return;
          showAccountSafety(() => {
            if (!isCurrent()) return;
            void haptics.pageOpen();
            router.push({
              pathname: '/(main)/(modals)/connect-account',
              params: { source: 'post-purchase' },
            } as never);
          });
        }, 450);
      }).catch(() => {
        console.warn('[paywall] account safety check failed');
      });
    });
    if(!popping&&router.canGoBack())router.back();
  }
  useEffect(()=>{
    if(welcome)return navigation.addListener('beforeRemove',()=>finishWelcome(true));
  },[navigation,welcome]);
  useEffect(() => {
    const offComplete = onPurchaseComplete(({tier}) => {
      setBusy('idle');
      if(tier!=='plus')return;
      setWelcome(verifiedWelcome());
      emitHomeRefresh();
    });
    const offError = onPurchaseError((err) => {
      setBusy('idle');
      appAlert(
        err.code === 'pending' ? 'Payment Pending' : 'Purchase Failed',
        userErrorMessage(err,'Couldn’t finish the purchase. Please try again.'),
      );
    });
    return () => {
      offComplete();
      offError();
    };
  }, []);

  const handleClose = () => {
    onClose?.();
    void haptics.light();
    emitHomeRefresh();
    router.back();
  };

  const handleOpenPlans = () => {
    void haptics.pageOpen();
    onContinue?.();
    setPhase('plans');
    if(!pricing)void loadPrices();
  };

  const handleRestore = async () => {
    if (busy !== 'idle') return;
    void haptics.light();
    setBusy('restoring');
    try {
      const result = await restoreSubscriptions();
      void retryPrices();
      setBusy('idle');
      if (result.restored && result.tier) {
        if(result.tier==='plus')verifiedWelcome();
        appAlert(
          isPaid ? 'Subscription Verified' : 'Restored',
          isPaid ? 'Your Plus subscription is active.' : 'Your Plus subscription is now active.',
          [
            {
              text: 'OK',
              onPress: () => {
                emitHomeRefresh();
                if (router.canGoBack()) router.back();
              },
            },
          ],
        );
      } else if (result.ownershipConflict) {
        appAlert('Purchase Linked to Another Account', result.ownershipConflict.message);
      } else if (result.pending) {
        appAlert(
          'Payment Pending',
          Platform.OS === 'ios'
            ? result.error ?? 'Burrow is still confirming your Apple purchase.'
            : 'Google Play is still processing your payment. Plus will activate automatically after Google confirms it.',
        );
      } else if (result.error) {
        appAlert('Restore Not Finished', result.error);
      } else {
        appAlert(
          'Nothing to Restore',
          Platform.OS === 'android'
            ? 'We did not find any prior subscription on this Google Play account.'
            : 'Apple did not return an active subscription or an unfinished purchase to restore.',
        );
      }
    } catch (e) {
      setBusy('idle');
      appAlert('Restore Failed', e instanceof Error ? e.message : 'Please try again.');
    }
  };

  const handleSubscribe = async () => {
    if (busy !== 'idle') return;
    if (isPaid) {
      void haptics.pageOpen();
      if (Platform.OS === 'android') {
        void Linking.openURL('https://play.google.com/store/account/subscriptions');
      } else {
        try {
          await showManageSubscriptionsIOS();
        } catch {
          await Linking.openURL('https://apps.apple.com/account/subscriptions');
        }
      }
      return;
    }
    if (!pricing || pricingIsCurrent && !pricingIsCurrent()) {
      appAlert(
        'Prices unavailable',
        `We couldn’t load prices from ${Platform.OS === 'android' ? 'Google Play' : 'the App Store'}. Please retry before subscribing.`,
      );
      void retryPrices();
      return;
    }
    void haptics.medium();
    setBusy('purchasing');
    try {
      const outcome = await purchaseSubscription(
        plan === 'yearly' ? 'novame.plus.yearly' : 'novame.plus.monthly',
      );
      if (outcome.kind === 'cancelled') {
        setBusy('idle');
        return;
      }
      if (outcome.kind === 'scheduled') {
        // Downgrade/crossgrade: no new transaction; lands at period end.
        setBusy('idle');
        appAlert(
          'Change Scheduled',
          'Your plan change takes effect at the end of the current billing period.',
          [{ text: 'OK', onPress: () => { if (router.canGoBack()) router.back(); } }],
        );
      }
      // 'completed' resolves through the global listener above.
    } catch (e) {
      setBusy('idle');
      appAlert('Purchase Failed', e instanceof Error ? e.message : 'Please try again.');
    }
  };

  if(welcome&&welcomeCurrent(welcome))return <PlusWelcome onDone={finishWelcome}/>;
  return <BurrowPaywallPage phase={phase} partnerName={partnerName} pricing={pricing} priceError={priceStatus === 'error'}
    plan={plan} onSelectPlan={value => { void haptics.light(); setPlan(value); }}
    onClose={handleClose} onBack={() => setPhase('benefits')}
    onContinue={() => void handleOpenPlans()} onPurchase={() => void handleSubscribe()}
    onRestore={() => void handleRestore()} onRetry={() => void retryPrices()}
    openingPlans={openingPlans} purchasing={busy === 'purchasing'} restoring={busy === 'restoring'} isPaid={isPaid}/>;
}
