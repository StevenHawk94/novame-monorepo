import {PlusWelcome} from '@/components/paywall/plus-welcome';
import {verifiedWelcome,welcomeCurrent} from '@/lib/plus-welcome-flow';
import { userErrorMessage } from '@/lib/user-error-message';
import {armHomeRoomGuide,clearHomeRoomGuide} from '@/lib/home-room-guide';
import {queueBunnySelection,syncBunnyIdentity,syncPendingBunnySelection,bunnyVariant,type BunnyVariant} from '@/lib/bunny-identity';
import { BurrowLaunchScreen } from '@/components/main/burrow-launch-screen';
import { showAccountSafety } from '@/components/auth/account-connection-dialogs';
import { useAccountConnection } from '@/hooks/use-account-connection';
import { ConnectAccountView } from '@/components/auth/connect-account-view';
import { useEffect, useRef, useState } from 'react';
import { PROFILE_NAME_MAX_LENGTH } from '@novame/domain';
import {partnerConnectionPresented} from '@/lib/partner-connection-presented';
import {sessionEpoch,sessionUserId} from '@/lib/session-lifecycle';
import { AppState, Keyboard, Platform, Share, StyleSheet, Text, TextInput } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { appAlert } from '@/components/ui/app-dialog';
import { BurrowOnboardingPages, OnboardingButton } from '@/components/onboarding/burrow-onboarding-pages';
import { ONBOARDING_FLOW as FLOW, ONBOARDING_INK, type OnboardingStep as Step } from '@/lib/burrow-onboarding-design';
import { haptics } from '../../src/lib/haptics';
import { beginHomeEntry, homeEntryRemainingMs } from '../../src/lib/home-entry-readiness';
import {
  beginAnonymousOnboardingAuthHandoff, markIntroSeen, endAnonymousOnboardingAuthHandoff,
  bindGuestSelections, queueGuestBunny, setBunnyName, setChosenCompanion, queueOnboardingProfile, syncOnboardingCompanion, syncOnboardingProfile,
} from '../../src/lib/onboarding';
import { logOnboardingCompleted } from '../../src/lib/ad-measurement';
import { useMetaPrivacy } from '../../src/components/privacy/meta-privacy-provider';
import { ensureSession } from '../../src/lib/auth';
import { supabase } from '../../src/lib/supabase';
import { updateDisplayName } from '../../src/lib/account-api';
import { queueProfileAvatar, avatarPickerPending, markAvatarPicker } from '../../src/lib/avatar-upload-queue';
import { addFriend, fetchFriends, fetchPairing, getCachedFriends, readConfirmedPair, type FriendsStatus } from '../../src/lib/friends-api';
import { withDeadline } from '../../src/lib/async-lifecycle';
import {showRecoveryIssue} from '@/components/paywall/subscription-recovery';
import { initIAP, onPurchaseComplete, onPurchaseError, checkoutSubscription, recoverSubscription, recoveryFromError, type RecoveryResult } from '../../src/lib/iap';
import { useStoreSubscriptionPricing } from '../../src/hooks/use-store-subscription-pricing';
import { prepareHomeArt } from '@/lib/home-art-preparation';
import { burrowClock, getBurrowSnapshot, refreshBurrow, refreshBurrowAfterCurrent } from '@/lib/burrow-store';
import { afterUiSettles } from '@/lib/ui-idle';
import {capturePairingPresentationScope,type PairingPresentationScope} from '@/lib/pairing-presentation-scope';
/** Artwork is packaged locally; profile/photo sync stays durable and pairing remains server-validated. */
export default function OnboardingScreen() {
  const { ensureConsentBeforeHome } = useMetaPrivacy();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [idx, setIdx] = useState(0);
  const [bunny,setBunny]=useState<BunnyVariant>(()=>bunnyVariant());
  const [firstName, setFirstName] = useState('');
  const [pickedPhoto, setPickedPhoto] = useState<{ uri: string } | null>(null);
  const photoProcessingVersion = useRef(0);
  const [avatarUserId,setAvatarUserId]=useState<string|null>(null);
  const identity = useRef<Promise<string | null> | null>(null);
  const invitePreparation = useRef<Promise<FriendsStatus> | null>(null);
  const onboardingMounted = useRef(true);
  const openingPairingLock = useRef(false);
  const inviteDeferred=useRef(false);
  const [openingPairing, setOpeningPairing] = useState(false);
  const [pairingStatus, setPairingStatus] = useState<FriendsStatus>({ inviteCode: null, friends: [], pending: [], sent: [] });
  const [pairCodeOpen, setPairCodeOpen] = useState(false);
  const [pairCode, setPairCode] = useState('');
  const [pairingNow, setPairingNow] = useState(false);
  const pairingLock = useRef(false);
  const [copiedPairCode, setCopiedPairCode] = useState(false);
  const [resolvedPartner, setResolvedPartner] = useState<{ userId?: string; name: string; avatarUrl?: string; isDefaultAvatar?: boolean } | null>(null);
  const [pairingPresentation,setPairingPresentation]=useState<PairingPresentationScope|null>(null);
  const [plan, setPlan] = useState<'yearly' | 'monthly'>('yearly');
  const [purchasing, setPurchasing] = useState(false);
  const openingPlans = false;
  const [restoring, setRestoring] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const finishingRef = useRef(false);
  const [welcome,setWelcome]=useState<ReturnType<typeof verifiedWelcome>>(null);
  const finishRef = useRef<(verified?: boolean) => Promise<void>>(async () => {});
  const purchaseHandled=useRef(false);
  const boundAccount=useRef<{owner:string;epoch:number}|null>(null);
  const restoredExistingAccount=useRef(false);
  const purchaseExpected = useRef(false);
  const planVisit=useRef(0);
  const restoreNavigation = useRef<(() => void) | null>(null);
  const connection = useAccountConnection((result, continueRestore) => {
    if (result.mode === 'signedIn') {
      restoredExistingAccount.current = true;
      restoreNavigation.current = continueRestore;
    }
    finishPurchasedOnboarding();
  });
  const { email: linkEmail, setEmail: setLinkEmail, code: linkCode, setCode: setLinkCode,
    challenge, busy: linking, completed, onProvider, onEmail, onVerifyCode } = connection;
  const linkPhase = challenge ? 'verify' : 'enter';
  const step: Step = idx >= FLOW.length ? 'connect' : FLOW[idx];
  useEffect(()=>{
    if(step!=='pairing-success')return;
    const {startStarterDelivery}=require('@/lib/onboarding-gift-delivery') as typeof import('@/lib/onboarding-gift-delivery');
    return startStarterDelivery();
  },[step]);
  useEffect(()=>{
    if(step==='choose-bunny')void ensureOnboardingIdentity().then(()=>syncBunnyIdentity()).catch(()=>{});
  },[step]);
  useEffect(()=>afterUiSettles(()=>{
    // Starter visuals need no identity/network. Do not issue completion writes
    // early; only read the room after the profile/pairing checkpoints.
    void prepareHomeArt(getBurrowSnapshot().data).catch(()=>{});
    if(['paywall','plans','connect'].includes(step))void ensureOnboardingIdentity().then(async userId=>{
      if(!userId||!onboardingMounted.current)return;
      await refreshBurrow({silent:true});
      if(onboardingMounted.current)await prepareHomeArt(getBurrowSnapshot().data);
    }).catch(()=>{});
  },{delayMs:250}),[step]);
  const { pricing, status: priceStatus, load: loadPrices, retry: retryPrices, isCurrent: pricingIsCurrent } =
    useStoreSubscriptionPricing(step === 'paywall' || step === 'plans');

  useEffect(() => {
    const offComplete = onPurchaseComplete(({tier}) => {
      if (!purchaseExpected.current) return;
      purchaseExpected.current = false;
      setPurchasing(false);
      if(tier==='plus')setWelcome(verifiedWelcome());
    });
    const offError = onPurchaseError((error) => {
      if (!purchaseExpected.current) return;
      purchaseExpected.current = false;
      setPurchasing(false);
      const recovery=recoveryFromError(error);
      if(recovery){void presentRecovery(recovery);return;}
      appAlert(error.code === 'pending' ? 'Payment Pending' : 'Purchase didn’t go through',
        userErrorMessage(error, 'You can subscribe anytime from the app.'));
    });
    return () => { offComplete(); offError(); };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android' || step !== 'profile-photo' || !avatarUserId || !avatarPickerPending(avatarUserId)) return;
    let active = true;
    void ImagePicker.getPendingResultAsync().then((pending) => {
      if (!active || !pending || sessionUserId() !== avatarUserId) return;
      markAvatarPicker(avatarUserId, false);
      if ('code' in pending || pending.canceled) return;
      const uri = pending.assets[0]?.uri;
      if (uri) void processPickedPhoto(uri, avatarUserId).catch(() => appAlert('Could not use photo', 'Choose another photo and try again.'));
    }).catch(error => console.warn('[onboarding] picker recovery failed:', error));
    return () => { active = false; };
  }, [step, avatarUserId]);

  useEffect(() => {
    onboardingMounted.current = true;
    return () => { onboardingMounted.current = false; };
  }, []);

  useEffect(() => {
    // Allocate the stable server-owned ID during the welcome/features, not
    // after opening Invite. Retry at natural checkpoints if the phone was offline.
    if (!['start', 'self-info', 'profile-photo'].includes(step)) return;
    void prepareInvite().catch(error => console.warn('[onboarding] invite preparation will retry:', error));
  }, [step]);

  useEffect(() => {
    if (step !== 'pairing') return;
    let active = true, checking = false, generation = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let channel: ReturnType<typeof supabase.channel> | undefined, again = false;
    const foreground = () => AppState.currentState === 'active';
    // The inviter also reaches Connected when their partner enters the code.
    // No polling survives Skip, a hidden app, or an unmounted onboarding flow.
    async function checkPartner() {
      if (!active || !foreground()) return;
      if (checking) { again = true; return; }
      clearTimeout(timer);
      checking = true;
      const requestGeneration = generation;
      try {
        const userId = await ensureOnboardingIdentity();
        if (!userId || !active || requestGeneration !== generation) return;
        const requestEpoch=sessionEpoch();
        const receipt = await readConfirmedPair(userId);
        const legacyStarted=Date.now();
        const legacy = receipt === undefined ? await withDeadline(fetchPairing({force:true}), 12_000) : null;
        if (!active || requestGeneration !== generation || requestEpoch!==sessionEpoch() || !foreground() || sessionUserId() !== userId || pairingLock.current) return;
        const partner = receipt?.partner ?? (legacy?.paired&&(legacy.fetchedAt??0)>=legacyStarted ? legacy.partner : null);
        if (!partner) return;
        setPairingPresentation(capturePairingPresentationScope(userId,partner.userId,receipt?.pairVersion));
        setResolvedPartner({ userId: partner.userId, name: partner.displayName || 'Partner', avatarUrl: partner.avatarUrl, isDefaultAvatar: partner.isDefaultAvatar });
        partnerConnectionPresented.mark(userId,partner.userId,receipt?.pairVersion);
        Keyboard.dismiss(); setPairCodeOpen(false); void haptics.success(); go('pairing-success');
      } catch {
        // Offline invitations remain shareable; only Pair Now shows errors.
      } finally {
        checking = false;
        if (active && foreground()) { const delay = again ? 0 : 5_000; again = false; timer = setTimeout(() => void checkPartner(), delay); }
      }
    }
    const subscription = AppState.addEventListener('change', () => {
      generation++; clearTimeout(timer);
      if (foreground()) void checkPartner();
    });
    void checkPartner();
    void ensureOnboardingIdentity().then(async owner => {
      const {data} = await supabase.auth.getSession();
      if (!active || !owner || data.session?.user.id !== owner) return;
      await supabase.realtime.setAuth(data.session.access_token);
      if (!active || sessionUserId() !== owner) return;
      channel = supabase.channel(`burrow:${owner}`, {config:{private:true}})
        .on('broadcast',{event:'pair_changed'},()=>{
          if (sessionUserId()===owner) { generation++; void checkPartner(); }
        })
        .subscribe();
    }).catch(()=>{});
    return () => { active = false; generation++; clearTimeout(timer); subscription.remove(); if (channel) void supabase.removeChannel(channel); };
  }, [step]);

  function prepareInvite(): Promise<FriendsStatus> {
    if (invitePreparation.current) return invitePreparation.current;
    const request = withDeadline((async () => {
      const userId = await ensureOnboardingIdentity();
      if (!userId) throw new Error('Could not prepare your account.');
      const cached = getCachedFriends();
      // Codes are stable, so a cached code needs no force-refresh on entry.
      const status = cached.inviteCode ? cached : await fetchFriends();
      const { data } = await supabase.auth.getSession();
      if (data.session?.user?.id !== userId) throw new Error('Account changed.');
      if (!status.inviteCode) throw new Error('Could not prepare your invite code.');
      return status;
    })(), 12_000).then(status => {
      if (onboardingMounted.current) setPairingStatus(status);
      return status;
    });
    invitePreparation.current = request;
    void request.catch(() => { if (invitePreparation.current === request) invitePreparation.current = null; });
    return request;
  }

  function next() { void haptics.light(); setIdx(current => current === idx ? Math.min(FLOW.length - 1, idx + 1) : current); }
  function go(target: Step) {
    planVisit.current++;
    const targetIndex = FLOW.indexOf(target);
    if (targetIndex >= 0) { void haptics.light(); setIdx(targetIndex); }
  }
  function ensureOnboardingIdentity(): Promise<string | null> {
    if (identity.current) return identity.current;
    beginAnonymousOnboardingAuthHandoff();
    const request = (async () => {
      try {
        const ok = await ensureSession();
        const { data } = await supabase.auth.getSession();
        const user=data.session?.user;
        if(ok && user && user.id===sessionUserId()){
          boundAccount.current=user.is_anonymous===false?{owner:user.id,epoch:sessionEpoch()}:null;
          bindGuestSelections(user.id,user.is_anonymous===true);
        }
        return ok ? user?.id ?? null : null;
      } finally { setTimeout(endAnonymousOnboardingAuthHandoff, 2_000); }
    })();
    identity.current = request;
    void request.then(userId => { if (!userId) identity.current = null; else if(onboardingMounted.current)setAvatarUserId(userId); })
      .catch(() => { identity.current = null; });
    return request;
  }
  function startPendingProfileSync() {
    void ensureOnboardingIdentity().then(userId => {
      if (userId) void syncOnboardingProfile(userId, { force: true });
    }).catch(error => console.warn('[onboarding] profile sync queued for retry:', error));
  }
  function saveSelfInfo() {
    const trimmedName = firstName.trim().slice(0, PROFILE_NAME_MAX_LENGTH);
    if (!trimmedName) return;
    Keyboard.dismiss();
    setFirstName(trimmedName); setBunnyName(trimmedName);
    queueOnboardingProfile({ displayName: trimmedName });
    go('profile-photo');
    startPendingProfileSync();
  }
  function saveProfilePhoto() {
    if (!pickedPhoto) {
      queueOnboardingProfile({ displayName: firstName });
      startPendingProfileSync();
    }
    go('intro-surprise');
  }
  async function continueBunny() {
    if (openingPairingLock.current) return;
    inviteDeferred.current=false;
    openingPairingLock.current = true;
    setOpeningPairing(true);
    startPendingProfileSync();
    try {
      const localOwner=sessionUserId();
      if(localOwner)queueBunnySelection(bunny);
      else queueGuestBunny(bunny);
      const preparedOwner=await ensureOnboardingIdentity();
      if(!preparedOwner || preparedOwner!==sessionUserId() || (localOwner && preparedOwner!==localOwner))throw Error('session_changed');
      void syncBunnyIdentity().catch(()=>{});
      await prepareInvite();
      // Never reveal an empty code card; the previous page stays usable-looking
      // with explicit preparation feedback in the exceptional slow-network case.
      if (onboardingMounted.current && !inviteDeferred.current) go('pairing');
    } catch {
      if (onboardingMounted.current && !inviteDeferred.current) appAlert('Could not prepare invite',
        'Check your connection and try again. You can also invite your partner later.', [
          { text: 'Try again', onPress: () => { void continueBunny(); } },
          { text: 'Invite later', onPress: () => go('review') },
        ]);
    } finally {
      openingPairingLock.current = false;
      if (onboardingMounted.current) setOpeningPairing(false);
    }
  }
  async function processPickedPhoto(uri: string, userId: string) {
    if (sessionUserId() !== userId) throw Error('session_changed');
    const version = ++photoProcessingVersion.current;
    // Paint the user's crop immediately; compression and upload continue in
    // the background and never hold the Next button.
    setPickedPhoto({ uri });
    void haptics.success();
    const processed = await manipulateAsync(
      uri,
      [{ resize: { width: 512, height: 512 } }],
      { compress: 0.72, format: SaveFormat.JPEG },
    );
    if (version !== photoProcessingVersion.current) return;
    if (userId !== sessionUserId() || version !== photoProcessingVersion.current) throw Error('session_changed');
    const durableUri = await queueProfileAvatar(processed.uri, userId);
    if (version !== photoProcessingVersion.current) return;
    setPickedPhoto({ uri: durableUri });

  }

  async function chooseProfilePhoto() {
    const owner = avatarUserId ?? await ensureOnboardingIdentity();
    if (!owner || owner !== sessionUserId()) return;
    try {
      if (Platform.OS === 'android') markAvatarPicker(owner, true);
      // The system image-only picker handles access itself on both iOS and
      // Android. An eager permission request is unnecessary and could crash an
      // older native build that did not yet contain expo-image-picker.
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
        base64: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.uri) throw new Error('The picker returned no image');
      await processPickedPhoto(asset.uri, owner);
    } catch (error) {
      console.warn('[onboarding] photo selection failed:', error);
      appAlert('Could not use photo', 'Choose another photo and try again.');
    } finally {
      if (Platform.OS === 'android') markAvatarPicker(owner, false);
    }
  }


  async function connectDuringOnboarding() {
    const normalized = pairCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (normalized.length !== 6 || pairingLock.current) return;
    Keyboard.dismiss();
    pairingLock.current = true; setPairingNow(true);
    try {
      const owner=await ensureOnboardingIdentity();
      if (!owner) throw new Error('Could not prepare your account.');
      const requestEpoch=sessionEpoch();
      await syncPendingBunnySelection();
      if(owner!==sessionUserId()||requestEpoch!==sessionEpoch()||!onboardingMounted.current)return;
      const result = await addFriend(normalized, {
        relationship: 'Partner', deferRefresh:true,
      });
      if (!result.ok) {
        if (result.error === 'unconfirmed' || result.error === 'network') appAlert('Could not confirm yet', 'Check your connection and try again.');
        else appAlert('Could not connect', 'Double-check your partner’s Burrow code and try again.');
        return;
      }
      if(owner!==sessionUserId()||requestEpoch!==sessionEpoch()||!onboardingMounted.current)return;
      setPairingPresentation(capturePairingPresentationScope(owner,result.partner?.userId,result.pairVersion));
      setResolvedPartner({ userId: result.partner?.userId,
        name: result.partner?.displayName || result.pairedName || 'Partner',
        avatarUrl: result.partner?.avatarUrl, isDefaultAvatar: result.partner?.isDefaultAvatar });
      if(result.partner?.userId&&sessionUserId())partnerConnectionPresented.mark(sessionUserId()!,result.partner.userId,result.pairVersion);
      setPairCodeOpen(false); void haptics.success();
      // addFriend atomically pairs both accounts. No second approval/polling screen.
      go('pairing-success');
    } catch (error) {
      appAlert('Could not connect', userErrorMessage(error, 'Check your connection and try again.'));
    } finally { pairingLock.current = false; setPairingNow(false); }
  }
  async function copyCode() {
    if (!pairingStatus.inviteCode) return;
    await Clipboard.setStringAsync(pairingStatus.inviteCode);
    setCopiedPairCode(true); void haptics.success();
    setTimeout(() => setCopiedPairCode(false), 2_000);
  }
  async function shareCode() {
    if (!pairingStatus.inviteCode) return;
    try {
      // Keep this a named static import: Metro's dynamic namespace import
      // evaluates unrelated RN getters, including unsupported PushNotificationIOS.
      await Share.share({ message: `Join my Burrow. Enter my code ${pairingStatus.inviteCode} and we’ll be connected right away.` });
    } catch (error) {
      console.warn('[onboarding] invite sharing failed:', error);
      appAlert('Could not share invite', 'Please try again, or copy your Burrow code and send it to your partner.');
    }
  }
  function onTryFree() {
    go('plans');
    if(!pricing)void loadPrices();
  }
  const recoveryBusy=useRef(false);
  async function presentRecovery(result:RecoveryResult){
    if(!onboardingMounted.current)return;
    if(result.restored&&result.tier==='plus'){
      verifiedWelcome();
      await finishRef.current(true);
    }else showRecoveryIssue(result,()=>void restore(false));
  }
  async function onStartPlan() {
    if (purchasing || restoring || recoveryBusy.current) return;
    if (!pricing || pricingIsCurrent && !pricingIsCurrent()) { void retryPrices(); return; }
    recoveryBusy.current=true;
    const visit=planVisit.current;
    setPurchasing(true); purchaseExpected.current = true;
    try {
      const [userId] = await Promise.all([ensureOnboardingIdentity(), initIAP()]);
      if (!userId) throw new Error('We couldn’t prepare your account for purchase.');
      const epoch=sessionEpoch();
      const outcome=await checkoutSubscription(plan === 'yearly' ? 'novame.plus.yearly' : 'novame.plus.monthly',
        ()=>onboardingMounted.current&&purchaseExpected.current&&visit===planVisit.current&&(!pricingIsCurrent||pricingIsCurrent()));
      if(epoch!==sessionEpoch()||!onboardingMounted.current)return;
      if(outcome.kind==='recovery'){
        purchaseExpected.current=false;setPurchasing(false);await presentRecovery(outcome.result);return;
      }
      if (outcome.kind === 'cancelled' || outcome.kind === 'scheduled') {
        purchaseExpected.current = false; setPurchasing(false);
        if (outcome.kind === 'scheduled') void finishRef.current();
      }
      // Only onPurchaseComplete, after server verification, grants purchased flow.
    } catch (error) {
      purchaseExpected.current = false; setPurchasing(false);
      const recovery=recoveryFromError(error);
      if(recovery){await presentRecovery(recovery);return;}
      appAlert('Purchase didn’t go through', userErrorMessage(error, 'Try again later.'));
    } finally {recoveryBusy.current=false;}
  }
  async function restore(sync=true) {
    if(recoveryBusy.current||purchaseExpected.current||!onboardingMounted.current)return;
    recoveryBusy.current=true;
    setRestoring(true);
    try {
      if (!await ensureOnboardingIdentity()) throw new Error('Could not prepare your account.');
      const epoch=sessionEpoch();
      const result=await recoverSubscription(sync);
      if(epoch===sessionEpoch())await presentRecovery(result);
    } catch (error) { appAlert('Could not restore', userErrorMessage(error, 'Please try again.')); }
    finally {recoveryBusy.current=false;setRestoring(false);}
  }
  function finishPurchasedOnboarding() {
    void finishRef.current();
  }
  function confirmSkipPurchasedAccountConnection() {
    if (completed) finishPurchasedOnboarding();
    else if (!linking) showAccountSafety(undefined, finishPurchasedOnboarding);
  }
  async function finish(verifiedPurchase = false) {
    if (finishingRef.current) return;
    if (verifiedPurchase) {
      if (purchaseHandled.current) return;
      purchaseHandled.current = true;
      // Reuse the account checked during setup. Never make guests wait for
      // a new network request between Welcome and Connect.
      if (!boundAccount.current || !welcomeCurrent(boundAccount.current)) {
        setIdx(FLOW.length);
        return;
      }
    } else if (purchasing || restoring) return;
    finishingRef.current = true; setFinishing(true); void haptics.medium();
    let leaving=false;
    try {
      await ensureConsentBeforeHome();
      beginHomeEntry();
      if(restoredExistingAccount.current){
        // Signing into an existing account must never apply the guest's name,
        // companion or relationship setup to that recovered account.
        clearHomeRoomGuide();logOnboardingCompleted();markIntroSeen();
        leaving=true;restoreNavigation.current?.();return;
      }
      armHomeRoomGuide();setChosenCompanion('pet1'); setBunnyName(firstName.trim());
      beginAnonymousOnboardingAuthHandoff();
      const ok = await withDeadline(ensureSession(), homeEntryRemainingMs()).catch(()=>null);
      if(!onboardingMounted.current)return;
      if (ok === false) {
        clearHomeRoomGuide();
        finishingRef.current = false; endAnonymousOnboardingAuthHandoff();
        leaving=true;router.replace('/(auth)/sign-in'); return;
      }
      // Reliable local setup stays queued. Network failure/timeout releases
      // Splash; it does not discard setup or imply a failed store purchase.
      if(ok)await withDeadline((async()=>{
        const {data:{session}}=await supabase.auth.getSession();
        const uid=session?.user?.id;if(!uid)throw Error('Could not prepare your account.');
        const [companion,profile]=await Promise.all([
          syncOnboardingCompanion(uid,{force:true}),syncOnboardingProfile(uid,{force:true}),
          firstName.trim()?updateDisplayName(uid,firstName.trim().slice(0,PROFILE_NAME_MAX_LENGTH)):null,
        ]);
        if(!companion||!profile)throw Error('Could not sync your setup. Please try again.');
        await syncBunnyIdentity(true);
        await refreshBurrowAfterCurrent({silent:true,after:burrowClock()});
        const snapshot=getBurrowSnapshot();
        if(snapshot.syncError||!snapshot.data||snapshot.data.profile.id!==uid)throw Error('Could not prepare your room. Please try again.');
        await prepareHomeArt(snapshot.data);
      })(),homeEntryRemainingMs()).catch(()=>{
        console.warn('[onboarding] setup still pending; continuing with local Home');
      });
      if(!onboardingMounted.current)return;
      logOnboardingCompleted();markIntroSeen();
      leaving=true;
      router.replace('/(auth)/signing-in');
      setTimeout(endAnonymousOnboardingAuthHandoff, 2_000);
    } catch (error) {
      finishingRef.current = false; endAnonymousOnboardingAuthHandoff();
      appAlert('Could not continue', userErrorMessage(error, 'Please try again.'));
    } finally { if(!leaving)setFinishing(false); }
  }
  finishRef.current = finish;
  const connectAccount = <ConnectAccountView onClose={confirmSkipPurchasedAccountConnection} busy={linking && !completed} connectedAs={completed ? completed.user.email ?? 'your account' : null}
    onProvider={provider => { void onProvider(provider); }}>
    <TextInput accessibilityLabel={linkPhase === 'enter' ? 'Email address' : 'Email verification code'} style={styles.accountInput}
      value={linkPhase === 'enter' ? linkEmail : linkCode} placeholder={linkPhase === 'enter' ? 'you@example.com' : '6-digit code'}
      onChangeText={linkPhase === 'enter' ? setLinkEmail : value => setLinkCode(value.replace(/[^0-9]/g, '').slice(0, 6))}
      keyboardType={linkPhase === 'enter' ? 'email-address' : 'number-pad'} autoCapitalize="none" returnKeyType="done"
      onSubmitEditing={() => void (linkPhase === 'enter' ? onEmail() : onVerifyCode())}/>
    {linkPhase === 'verify' && <Text style={styles.accountBody}>We sent a code to {challenge?.address}.</Text>}
    <OnboardingButton label={linkPhase === 'enter' ? 'Connect with Email' : 'Verify & Continue'}
      onPress={() => void (linkPhase === 'enter' ? onEmail() : onVerifyCode())} busy={linking}
      disabled={linkPhase === 'enter' ? !linkEmail.includes('@') : linkCode.length !== 6}/>
  </ConnectAccountView>;

  const prepareSurprise=step==='profile-photo'||step==='intro-surprise';
  const experience=step==='starter'||prepareSurprise
    ? require('@/components/onboarding/starter-experience') as typeof import('@/components/onboarding/starter-experience') : null;
  if(welcome&&welcomeCurrent(welcome))return <PlusWelcome onDone={()=>{
    if(!welcomeCurrent(welcome))return;
    setWelcome(null);
    void finishRef.current(true);
  }}/>;
  if(finishing)return <BurrowLaunchScreen />;
  return <BurrowOnboardingPages step={step} next={next} go={go}
    bunny={bunny} setBunny={setBunny} continueBunny={continueBunny} deferInvite={()=>{inviteDeferred.current=true;setOpeningPairing(false);go('review');}} continueReview={()=>go('paywall')}
    starter={experience && step==='starter' && <experience.StarterExperience owner={avatarUserId} identity={ensureOnboardingIdentity} done={()=>go('self-info')}/>}
    surprise={experience && prepareSurprise && <experience.IntroSurprise active={step==='intro-surprise'} owner={avatarUserId} done={()=>go('choose-bunny')}/>}
    firstName={firstName} setFirstName={setFirstName}
    validInfo={Boolean(firstName.trim())} saveInfo={saveSelfInfo}
    photoUri={pickedPhoto?.uri} selfUserId={avatarUserId} choosePhoto={() => void chooseProfilePhoto()} savePhoto={saveProfilePhoto} openingPairing={openingPairing}
    inviteCode={pairingStatus.inviteCode} copied={copiedPairCode} copyCode={() => void copyCode()} shareCode={() => void shareCode()}
    pairCodeOpen={pairCodeOpen} openCode={() => setPairCodeOpen(true)} closeCode={() => { Keyboard.dismiss(); setPairCodeOpen(false); }}
    pairCode={pairCode} setPairCode={value => setPairCode(value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6))}
    pairing={pairingNow} pair={() => void connectDuringOnboarding()} partner={resolvedPartner} pairingPresentation={pairingPresentation}
    finish={() => void finish()} finishing={finishing || purchasing || restoring}
    pricing={pricing} priceError={priceStatus === 'error'} retryPrices={() => void retryPrices()}
    tryFree={() => void onTryFree()} openingPlans={openingPlans} plan={plan} setPlan={setPlan}
    purchase={() => void onStartPlan()} purchasing={purchasing} restore={() => void restore()} restoring={restoring}
    connectAccount={connectAccount}/>;
}

const styles = StyleSheet.create({
  accountBody: { fontSize: 17, textAlign: 'center', color: ONBOARDING_INK, marginBottom: 20 },
  accountInput: { borderRadius: 12, borderWidth: 1, borderColor: '#A18369', padding: 18, fontSize: 17, marginVertical: 12 },
});
