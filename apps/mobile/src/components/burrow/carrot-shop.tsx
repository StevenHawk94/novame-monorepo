import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { userErrorMessage } from '@/lib/user-error-message';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/ui/feedback-pressable';
import {useAppViewport as useWindowDimensions} from '@/lib/app-viewport';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { CARROT_PRODUCTS, dismissPresentedCoinSuccess, clearMissingCoinPurchase, prewarmCarrotPurchase, purchaseCarrots, useCarrotPurchase, useCoinSalesStatus } from '@/lib/carrot-iap';
import { coinStorePrices, loadCoinPrices } from '@/lib/coin-store-prices';
import { checkPendingCoinPurchases, initIAP, isSubscriptionPurchaseBusy } from '@/lib/iap';
import { withDeadline } from '@/lib/async-lifecycle';
import { sessionEpoch } from '@/lib/session-lifecycle';
import { storeFront } from '@/lib/storefront-state';
import { haptics } from '@/lib/haptics';
import { CoinPackArt } from './coin-pack-art';

export function CarrotShop({ balance, hasPlus, onClose, onTryPlus, canStartPurchase }: {
  balance: number; hasPlus: boolean; onClose: () => void; onTryPlus: () => void; canStartPurchase: () => boolean;
}) {
  const { width, height } = useWindowDimensions();
  const compact = height < 700;
  // Keep the viewport square for both eager ImageRef and cold URI loads.
  const heroSize = compact ? 68 : 84;
  const paddingTop = compact ? 24 : 28;
  // 1000.webp has 46 transparent rows above the coins on a 300px canvas.
  const plusSpacing = hasPlus && { paddingBottom: paddingTop + Math.round(heroSize * 46 / 300) };
  const purchase = useCarrotPurchase();
  const sales = useCoinSalesStatus();
  const mounted = useRef(false);
  const checkout = useRef(false);
  const quote=useSyncExternalStore(coinStorePrices.subscribe,coinStorePrices.read,coinStorePrices.read);
  const prices=quote.pricing??{};
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkFeedback, setCheckFeedback] = useState<{ purchase: typeof purchase; message: string } | null>(null);

  async function load(force = false) {
    if (force) {
      setError(null);
      setCheckFeedback(null);
    }
    prewarmCarrotPurchase(force);
    try {
      await initIAP();
      await loadCoinPrices(force);
    } catch { /* Shared quote state exposes a settled failure; opening never waits. */ }
  }
  useEffect(() => {
    mounted.current = true;
    void load();
    const refreshReadiness = setInterval(() => {
      if (AppState.currentState === 'active') prewarmCarrotPurchase();
    }, 5_000);
    return () => {
      clearInterval(refreshReadiness);
      mounted.current = false;
    };
  }, []);
  useEffect(()=>{if(mounted.current&&quote.status==='idle')void load();},[quote.status]);

  const paymentBusy = starting || purchase.busy;
  const isPackUnavailable = (id: string) => quote.status === 'ready' && !prices[id];
  async function buy(id: typeof CARROT_PRODUCTS[number]) {
    if (checkout.current || paymentBusy || sales === 'unavailable' || isPackUnavailable(id)) return;
    const displayedPrice = prices[id];
    const latestPrice = coinStorePrices.read().pricing?.[id];
    if (displayedPrice && latestPrice && displayedPrice !== latestPrice) return;
    if (isSubscriptionPurchaseBusy()) { setError('Please finish your subscription purchase first.'); return; }
    checkout.current = true;
    const epoch = sessionEpoch();
    setStarting(true);
    setError(null);
    setCheckFeedback(null);
    void haptics.selection();
    try {
      await purchaseCarrots(id, () => mounted.current && canStartPurchase() && AppState.currentState === 'active', async () => {
        if (!coinStorePrices.read().pricing?.[id]) {
          await initIAP();
          await loadCoinPrices();
        }
        const price = coinStorePrices.read().pricing?.[id];
        const storefront = storeFront.read();
        if (!price || !storefront) throw new Error('The store could not load this coin pack. Please try again.');
        if (displayedPrice && displayedPrice !== price) throw new Error('The store price changed. Check the updated price and try again.');
        return { storefront, isCurrent: () => coinStorePrices.read().pricing?.[id] === price };
      });
    }
    catch (e) { if (mounted.current && epoch === sessionEpoch()) setError(userErrorMessage(e,'Couldn’t start this purchase. Please try again.')); }
    finally { checkout.current = false; if (mounted.current) setStarting(false); }
  }
  async function checkPending() {
    if (paymentBusy || checkout.current) return;
    checkout.current = true;
    const epoch = sessionEpoch();
    setStarting(true);
    setChecking(true);
    setError(null);
    setCheckFeedback(null);
    try {
      const result = await withDeadline(checkPendingCoinPurchases(), 10_000).catch(() => 'unavailable' as const);
      if (!mounted.current || epoch !== sessionEpoch()) return;
      if (result === 'empty') {
        clearMissingCoinPurchase(purchase);
      } else if (result === 'unavailable') {
        setCheckFeedback({ purchase, message: 'Couldn’t check purchases right now. Please try again.' });
      }
    } finally {
      checkout.current = false;
      if (mounted.current) {
        setStarting(false);
        setChecking(false);
      }
    }
  }

  // Store connection / handoff is a spinner-only transition. Terminal errors,
  // pending payments and verified outcomes remain visible and recoverable.
  const incompletePrices = CARROT_PRODUCTS.some(isPackUnavailable);
  const checkMessage = checkFeedback?.purchase === purchase ? checkFeedback.message : null;
  const saleMessage = sales === 'unavailable' ? 'Coin purchases are temporarily unavailable. Please try again later.' : null;
  const priceMessage = quote.status === 'error' ? 'The store is unavailable. Please try again.'
    : incompletePrices ? 'Some coin packs are unavailable in this store.' : null;
  const message = error || (purchase.waitingForStore && !checking ? purchase.message
    : !paymentBusy ? checkMessage || purchase.message || saleMessage || priceMessage : null);
  useEffect(()=>{
    if(purchase.status==='success' && purchase.message && message===purchase.message){
      return ()=>dismissPresentedCoinSuccess(purchase);
    }
  },[purchase,message]);
  const pendingRecovery = purchase.status === 'pending' || purchase.status === 'unconfirmed';
  const storeRecovery = !!error || purchase.status === 'failed' || !!priceMessage || !!saleMessage;
  return <View style={[s.card, { width: Math.min(width - 32, 520), maxHeight: '100%' }]} accessibilityViewIsModal>
    <Pressable accessibilityRole="button" accessibilityLabel="Close coin shop" hitSlop={8}
      onPress={() => { mounted.current = false; onClose(); }} style={s.close}><Feather name="x" size={28} color="#432A1B" /></Pressable>
    <ScrollView style={s.scroll} bounces={false} showsVerticalScrollIndicator={false}
      contentContainerStyle={[s.content, compact && s.compactContent, { paddingTop }, plusSpacing]}>
      <View style={{ width: heroSize, height: heroSize }}><CoinPackArt amount={1000} /></View>
      <Text style={[s.title, compact && { fontSize: 26 }]}>Burrow Coins</Text>
      <Text style={s.subtitle}>Complete quests to earn coins and unlock new items, gifts and games!</Text>
      <View style={s.packs}>
        {CARROT_PRODUCTS.map(id => {
          const amount = Number(id.split('.').pop()) as 200 | 400 | 1000;
          const unavailable = isPackUnavailable(id);
          const disabled = paymentBusy || sales === 'unavailable' || unavailable;
          return <Pressable key={id} accessibilityRole="button" accessibilityLabel={`Buy ${amount.toLocaleString()} coins${prices[id] ? ` for ${prices[id]}` : unavailable ? '. Store price unavailable' : ''}`}
            accessibilityState={{ disabled, busy: starting || purchase.busy }} disabled={disabled}
            onPress={() => void buy(id)} style={({ pressed }) => [s.pack, pressed && s.pressed, disabled && s.disabled]}>
            <View style={[s.packArt, compact && { width: 44, height: 44 }]}><CoinPackArt amount={amount} /></View>
            <Text style={s.amount} adjustsFontSizeToFit numberOfLines={1}>{amount.toLocaleString()}</Text>
            <Text style={s.price} adjustsFontSizeToFit numberOfLines={1}>{prices[id] || (unavailable ? 'Unavailable' : '—')}</Text>
          </Pressable>;
        })}
      </View>
      {balance < 0 && <Text style={s.notice}>New coins first cover the remaining refunded balance of {Math.abs(balance).toLocaleString()}.</Text>}
      {message && <View style={s.feedback}>
        <Text accessibilityLiveRegion="polite" style={s.notice}>{message}</Text>
        {!paymentBusy && (storeRecovery || pendingRecovery) && <View style={s.recovery}>
          {storeRecovery && <Pressable accessibilityRole="button" onPress={() => void load(true)} hitSlop={8}><Text style={s.link}>Retry store</Text></Pressable>}
          {pendingRecovery && <Pressable accessibilityRole="button" onPress={() => void checkPending()} hitSlop={8}><Text style={s.link}>Check pending purchases</Text></Pressable>}
        </View>}
      </View>}
      {!hasPlus && <>
        <Text style={s.plusCopy}>Get daily bonus coins with Plus.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Try Plus" disabled={paymentBusy} onPress={() => {
          if (checkout.current || paymentBusy) return;
          if (isSubscriptionPurchaseBusy()) { setError('Please finish your subscription purchase first.'); return; }
          void haptics.light(); onTryPlus();
        }} style={({ pressed }) => [s.plus, pressed && s.pressed, paymentBusy && s.disabled]}>
          <LinearGradient colors={['#64341D', '#3D2619']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.plusInner}>
            <MaterialCommunityIcons name="crown" size={26} color="#FFF8ED" /><Text style={s.plusText}>Try Plus</Text>
          </LinearGradient>
        </Pressable>
      </>}
    </ScrollView>
    {paymentBusy&&(!purchase.waitingForStore||checking)&&<View pointerEvents="none" style={s.paymentLoading} accessibilityRole="progressbar" accessibilityLabel={checking ? 'Checking purchases' : 'Processing purchase'}>
      <View style={s.spinner}><ActivityIndicator color="#70452C" size="large"/></View>
    </View>}
  </View>;
}

const s = StyleSheet.create({
  card: { backgroundColor: '#FFF7EC', borderRadius: 24, overflow: 'hidden', borderWidth: 1, borderColor: '#FFFCF6',
    shadowColor: '#1B0D06', shadowOpacity: .24, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { padding: 20, alignItems: 'center', gap: 12 }, compactContent: { padding: 16, gap: 10 },
  close: { position: 'absolute', top: 10, left: 10, zIndex: 2, width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  title: { color: '#432A1B', fontSize: 28, lineHeight: 34, fontWeight: '800', textAlign: 'center' },
  subtitle: { color: '#4E3626', fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 8 },
  packs: { flexDirection: 'row', gap: 8, alignSelf: 'stretch' },
  pack: { flex: 1, minWidth: 0, borderWidth: 1.5, borderColor: '#D9C5AE', borderRadius: 15, paddingHorizontal: 5,
    paddingVertical: 10, gap: 4, alignItems: 'center', backgroundColor: '#FFF9F0' },
  packArt: { width: 48, height: 48 }, amount: { color: '#432A1B', fontSize: 25, lineHeight: 30, fontWeight: '700' },
  price: { color: '#4E3626', fontSize: 16, lineHeight: 20 }, pressed: { opacity: .8, transform: [{ scale: .98 }] }, disabled: { opacity: .55 },
  plusCopy: { color: '#4E3626', fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 4 },
  plus: { alignSelf: 'stretch', overflow: 'hidden', borderRadius: 14 },
  plusInner: { minHeight: 54, padding: 12, gap: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  plusText: { color: '#FFF8ED', fontSize: 22, fontWeight: '700' },
  feedback: { alignSelf: 'stretch', gap: 10, alignItems: 'center' },
  paymentLoading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  spinner: { width: 76, height: 76, borderRadius: 20, backgroundColor: '#FFF7ECF2', alignItems: 'center', justifyContent: 'center' },
  notice: { color: '#70452C', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  recovery: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16 },
  link: { color: '#70452C', fontSize: 12, textDecorationLine: 'underline', paddingVertical: 5 },
});
