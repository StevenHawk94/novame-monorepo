import {PlusWelcome} from '@/components/paywall/plus-welcome';
import {verifiedWelcome,welcomeCurrent,handoffPlusBonus} from '@/lib/plus-welcome-flow';
import { useEffect, useState, useRef } from 'react';
import { userErrorMessage } from '@/lib/user-error-message';
import { Platform, Linking } from 'react-native';
import { promptPlusAccountSafety } from '@/components/paywall/plus-account-safety';
import {showRecoveryIssue} from '@/components/paywall/subscription-recovery';
import { sessionEpoch,sessionUserId } from '@/lib/session-lifecycle';
import { appAlert } from '@/components/ui/app-dialog';
import {useNavigation} from '@react-navigation/native';
import { router } from 'expo-router';
import { showManageSubscriptionsIOS } from 'expo-iap';

import { haptics } from '@/lib/haptics';
import {
  checkoutSubscription, recoveryFromError, type RecoveryResult,
  recoverSubscription,
  onPurchaseComplete,
  onPurchaseError,
} from '@/lib/iap';
import { useBurrowSelector } from '@/lib/burrow-store';
import { useSubscriptionTier } from '@/lib/use-subscription-tier';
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
  const mounted=useRef(true);
  const action=useRef(false);
  const planVisit=useRef(0);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const navigation=useNavigation();
  function finishWelcome(popping=false){
    if(!welcome||!welcomeCurrent(welcome)||leaving.current)return;
    leaving.current=true;
    handoffPlusBonus(welcome,()=>promptPlusAccountSafety(welcome.owner,()=>welcomeCurrent(welcome)));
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
      const recovery=recoveryFromError(err);
      if(recovery){presentRecovery(recovery);return;}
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
    leaving.current=true;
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

  function presentRecovery(result:RecoveryResult){
    if(!mounted.current||leaving.current)return;
    if(result.restored&&result.tier==='plus'){
      verifiedWelcome();
      emitHomeRefresh();
      const epoch=sessionEpoch();
      appAlert(isPaid?'Subscription Verified':'Restored',
        isPaid?'Your Plus subscription is active.':'Your Plus subscription is now active.',
        [{text:'OK',onPress:()=>{if(epoch===sessionEpoch()&&mounted.current&&router.canGoBack())router.back();}}]);
    }else showRecoveryIssue(result,()=>void handleRestore(false));
  }
  async function handleRestore(sync=true){
    if(action.current||!mounted.current||leaving.current)return;
    action.current=true;
    const epoch=sessionEpoch();
    void haptics.light();
    setBusy('restoring');
    try {
      const result=await recoverSubscription(sync);
      if(epoch!==sessionEpoch())return;
      void retryPrices();
      presentRecovery(result);
    } catch {
      if(epoch===sessionEpoch())presentRecovery({restored:false,error:'Check your connection and try again.'});
    } finally {
      action.current=false;
      if(mounted.current)setBusy('idle');
    }
  }

  const handleSubscribe = async () => {
    if (busy !== 'idle'||action.current) return;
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
    action.current=true;
    const epoch=sessionEpoch();
    const visit=planVisit.current;
    setBusy('purchasing');
    try {
      const outcome = await checkoutSubscription(
        plan === 'yearly' ? 'novame.plus.yearly' : 'novame.plus.monthly',
        ()=>mounted.current&&!leaving.current&&visit===planVisit.current&&(!pricingIsCurrent||pricingIsCurrent()),
      );
      if(epoch!==sessionEpoch()||!mounted.current)return;
      if(outcome.kind==='recovery'){
        setBusy('idle');
        presentRecovery(outcome.result);
        return;
      }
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
      if(epoch!==sessionEpoch()||!mounted.current)return;
      setBusy('idle');
      const recovery=recoveryFromError(e);
      if(recovery){presentRecovery(recovery);return;}
      appAlert('Purchase Failed', e instanceof Error ? e.message : 'Please try again.');
    }finally{action.current=false;}
  };

  if(welcome&&welcomeCurrent(welcome))return <PlusWelcome onDone={finishWelcome}/>;
  return <BurrowPaywallPage phase={phase} partnerName={partnerName} pricing={pricing} priceError={priceStatus === 'error'}
    plan={plan} onSelectPlan={value => { void haptics.light(); setPlan(value); }}
    onClose={handleClose} onBack={() => {planVisit.current++;setPhase('benefits');}}
    onContinue={() => void handleOpenPlans()} onPurchase={() => void handleSubscribe()}
    onRestore={() => void handleRestore()} onRetry={() => void retryPrices()}
    openingPlans={openingPlans} purchasing={busy === 'purchasing'} restoring={busy === 'restoring'} isPaid={isPaid}/>;
}
