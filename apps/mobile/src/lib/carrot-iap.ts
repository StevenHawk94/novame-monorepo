import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { requestPurchase,finishTransaction,ErrorCode,type Purchase,type ExpoPurchaseError } from 'expo-iap';
import { apiClient } from './api';
import { refreshBurrowAfterCurrent,burrowClock } from './burrow-store';
import { sessionEpoch,sessionUserId,subscribeSessionIdentity } from './session-lifecycle';
import { withDeadline } from './async-lifecycle';
import { syncCoinWallet } from './coin-reward-store';
import type { CoinWallet,CoinWalletState } from './coin-reward-ledger';
import { iosCoinStore } from './coin-storekit';
import { storeFront, type StorefrontStamp } from './storefront-state';

import { CARROT_PRODUCTS } from './coin-store-prices';
export { CARROT_PRODUCTS } from './coin-store-prices';
export const isCarrotProduct = (id?:string) => CARROT_PRODUCTS.some(product=>product===id);
type Status = 'idle'|'purchasing'|'pending'|'unconfirmed'|'failed'|'success';
type State = {busy:boolean;message:string|null;status:Status;waitingForStore?:boolean};
let state:State={busy:false,message:null,status:'idle'};
let owner:string|null=null;
let activeProduct:string|null=null;
let operation=0;
let confirmingReceipt: { epoch:number; attempt:number; productId:string } | null = null;
let subscriptionBusy=()=>false;
type PurchaseReadiness={available:boolean;reason?:string};
const READINESS_FRESH_MS=30_000;
const READINESS_REFRESH_AHEAD_MS = 10_000;
const PURCHASE_PREPARATION_TIMEOUT_MS = 4_000;
const PURCHASE_PREPARATION_TIMEOUT_MESSAGE = 'The store is taking longer than expected. Please try again.';
const READINESS_REQUEST_TIMEOUT_MS = 10_000;
const RECEIPT_CONFIRMATION_TIMEOUT_MS = 15_000;
let readinessCache:{epoch:number;at:number;value:PurchaseReadiness}|null=null;
let readinessFlight: { epoch: number; controller: AbortController; promise: Promise<PurchaseReadiness> } | null = null;
const salesListeners = new Set<() => void>();
function notifySales() { salesListeners.forEach(listener => listener()); }

function clearReadiness() {
  readinessCache = null;
  readinessFlight?.controller.abort();
  readinessFlight = null;
  notifySales();
}

function currentReadiness(minimumLifetimeMs = 0): PurchaseReadiness | undefined {
  if (readinessCache?.epoch === sessionEpoch() &&
      Date.now() - readinessCache.at < READINESS_FRESH_MS - minimumLifetimeMs) {
    return readinessCache.value;
  }
}

function refreshPurchaseReadiness(): Promise<PurchaseReadiness> {
  const epoch = sessionEpoch();
  if (readinessFlight?.epoch === epoch) return readinessFlight.promise;

  const controller = new AbortController();
  const request = apiClient.get<PurchaseReadiness>(`/api/vnext/coins/verify?platform=${Platform.OS}&mode=sale`, {
    signal: controller.signal,
  });
  const promise = withDeadline(request, READINESS_REQUEST_TIMEOUT_MS).then(value => {
    if (readinessFlight?.controller === controller && sessionEpoch() === epoch) {
      readinessCache = { epoch, at: Date.now(), value };
      notifySales();
    }
    return value;
  }).finally(() => {
    controller.abort();
    if (readinessFlight?.controller === controller) readinessFlight = null;
  });
  readinessFlight = { epoch, controller, promise };
  return promise;
}

/** Refresh early while checkout is likely. A valid result remains usable during the refresh. */
export function prewarmCarrotPurchase(force=false):void{
  if(!['ios','android'].includes(Platform.OS))return;
  if (!force && currentReadiness(READINESS_REFRESH_AHEAD_MS)) return;
  notifySales();
  void refreshPurchaseReadiness().catch(() => {});
}
// Inject the owner check from the existing IAP listener without a circular import.
export function setSubscriptionPurchaseGuard(check:()=>boolean) {subscriptionBusy=check;}
let timeout:ReturnType<typeof setTimeout>|null=null;
let storeWaitTimer:ReturnType<typeof setTimeout>|null=null;
const listeners=new Set<()=>void>();
function publish(patch:Partial<State>) {state={...state,...patch};listeners.forEach(fn=>{try{fn();}catch(error){console.warn('[coins] observer failed:',error);}});}
function finish(message:string|null,status:Status='idle') {
  operation++;
  if(timeout)clearTimeout(timeout);
  if(storeWaitTimer)clearTimeout(storeWaitTimer);
  timeout=null;storeWaitTimer=null;owner=null;activeProduct=null;
  if (status !== 'unconfirmed') confirmingReceipt = null;
  publish({busy:false,message,status,waitingForStore:false});
}
function finishCurrent(epoch:number,attempt:number,message:string|null,status:Status='idle') {
  if(epoch===sessionEpoch()&&attempt===operation)finish(message,status);
}
const cancelled=(error:unknown)=>!!error&&typeof error==='object'&&'code' in error&&error.code===ErrorCode.UserCancelled;
function storeFailure(error:unknown):{message:string;status:Status}{
  const code=error&&typeof error==='object'&&'code' in error?error.code:null;
  if(code===ErrorCode.Pending||code===ErrorCode.DeferredPayment)return{
    message:'Payment is pending approval. Coins will arrive after the store confirms it.',status:'pending'};
  const rejected=[ErrorCode.ItemUnavailable,ErrorCode.SkuNotFound,ErrorCode.BillingUnavailable,
    ErrorCode.IapNotAvailable,ErrorCode.DeveloperError,ErrorCode.UserError].filter(Boolean);
  if(code&&rejected.includes(code as ErrorCode))return{
    message:'The store could not start this purchase. Please try again.',status:'failed'};
  if(typeof __DEV__!=='undefined'&&__DEV__)console.info('[coins] Store did not confirm checkout',{
    platform:Platform.OS,productId:activeProduct,code:typeof code==='string'?code:'unknown',
  });
  return{message:'The store didn’t confirm the purchase result. If you were charged, check pending purchases before buying again.',status:'unconfirmed'};
}
subscribeSessionIdentity(() => {
  clearReadiness();
  finish(null);
});
export const coinPurchaseBusy=()=>state.busy;
export const useCarrotPurchase=()=>useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn);};},()=>state,()=>state);
export function coinSalesStatus() {
  const ready = currentReadiness();
  return ready ? (ready.available ? 'ready' : 'unavailable') : 'preparing';
}
function subscribeCoinSales(listener: () => void) {
  salesListeners.add(listener);
  return () => salesListeners.delete(listener);
}
export const useCoinSalesStatus = () => useSyncExternalStore(subscribeCoinSales, coinSalesStatus, coinSalesStatus);
export function dismissPresentedCoinSuccess(expected:State) {
  if(state===expected && state.status==='success') publish({message:null});
}
export function clearMissingCoinPurchase(expected: State): void {
  if (state !== expected || state.busy) return;
  if (state.status === 'pending' || state.status === 'unconfirmed') finish(null);
}
type CheckoutQuote = { storefront: StorefrontStamp; isCurrent: () => boolean };

export async function purchaseCarrots(
  productId: string,
  canStart = () => true,
  prepareQuote?: () => Promise<CheckoutQuote>,
) {
  if(subscriptionBusy())throw new Error('Please finish your subscription purchase first.');
  if(state.busy||!isCarrotProduct(productId))throw new Error('A purchase is already in progress.');
  if (state.status === 'unconfirmed' && confirmingReceipt?.productId === productId) {
    throw new Error('Please check pending purchases before buying this pack again.');
  }
  const previous = state;
  const epoch=sessionEpoch();
  const attempt=++operation;
  const startedAt=Date.now();
  activeProduct=productId;
  // Own checkout before any async work so two screens cannot both preflight.
  publish({busy:true,message:null,status:'purchasing'});
  let dispatched=false;
  try {
    const user = sessionUserId();
    if (!user) throw new Error('We couldn’t reconnect to your account. Please try again.');
    const checkSales = (ready?: PurchaseReadiness) => {
      if (ready?.reason==='sandbox_account_conflict') throw new Error('This account contains test coins. Use a separate live account for real purchases.');
      if (ready?.reason==='production_account_conflict') throw new Error('This account has live purchases. Use a separate test account for sandbox testing.');
      if (!ready?.available) throw new Error('Coin purchases are temporarily unavailable. Please try again later.');
    };
    const cachedSales = currentReadiness();
    if (cachedSales) checkSales(cachedSales);
    const prepareProduct = async () => {
      const quote = await prepareQuote?.();
      const storefront = quote?.storefront ?? (iosCoinStore ? storeFront.read() : null);
      if (iosCoinStore) {
        const nativePrices = storefront ? await iosCoinStore.prepare(storefront.id) : null;
        if (!nativePrices?.[productId]) throw new Error('The store could not load this coin pack. Please try again.');
      }
      return { quote, storefront };
    };
    const prepareRequest = async () => Platform.OS === 'ios'
      ? { apple: { sku: productId, quantity: 1, appAccountToken: user, andDangerouslyFinishTransactionAutomatically: false } }
      : { google: {
          skus: [productId], obfuscatedProfileId: user,
          obfuscatedAccountId: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `novame:${user}`),
        } };
    // End this tap's wait without cancelling the shared sales and product work.
    // Only the foreground continuation below can hand off to the store.
    const [{ quote, storefront }, request] = await withDeadline(Promise.all([
      prepareProduct(),
      prepareRequest(),
      cachedSales ? undefined : refreshPurchaseReadiness().then(checkSales),
    ]), Math.max(0, PURCHASE_PREPARATION_TIMEOUT_MS - (Date.now() - startedAt))).catch(error => {
      if (error?.message === 'Operation timed out') {
        throw new Error(PURCHASE_PREPARATION_TIMEOUT_MESSAGE);
      }
      throw error;
    });
    if(epoch!==sessionEpoch()||attempt!==operation)throw new Error('Your account changed. Please reopen the shop.');
    if (!canStart()) { finishCurrent(epoch, attempt, previous.message, previous.status); return; }
    if (Date.now() - startedAt >= PURCHASE_PREPARATION_TIMEOUT_MS) throw new Error(PURCHASE_PREPARATION_TIMEOUT_MESSAGE);
    if ((storefront && storefront !== storeFront.read()) || (quote && !quote.isCurrent())) {
      throw new Error('The store price changed. Check the updated price and try again.');
    }
    if(subscriptionBusy())throw new Error('Please finish your subscription purchase first.');
    checkSales(currentReadiness());
    publish({message:'Waiting for the store…'});
    owner=user;
    timeout=setTimeout(()=>finishCurrent(epoch,attempt,'Still waiting for the store. Use Check pending purchases before trying again.','unconfirmed'),120000);
    if(Platform.OS==='ios')storeWaitTimer=setTimeout(()=>{
      if(epoch===sessionEpoch()&&attempt===operation)publish({waitingForStore:true,message:'Waiting for Apple to respond…'});
    },3000);
    if(typeof __DEV__!=='undefined'&&__DEV__)console.info('[coins] Native payment requested',{
      platform:Platform.OS,productId,preparationMs:Date.now()-startedAt,presenter:iosCoinStore?'active-window':'expo-iap',
    });
    dispatched=true;
    if (iosCoinStore && storefront) {
      const result = await iosCoinStore.purchase(productId,user,storefront.id);
      if(result.state==='purchased'){
        if(epoch!==sessionEpoch())return;
        if(attempt===operation){
          if(storeWaitTimer)clearTimeout(storeWaitTimer);
          storeWaitTimer=null;
          confirmingReceipt = { epoch, attempt, productId };
          publish({waitingForStore:true,message:'Confirming your coin purchase…'});
          void withDeadline(handleCarrotPurchase(result.purchase, attempt), RECEIPT_CONFIRMATION_TIMEOUT_MS)
            .catch(() => finishCurrent(epoch, attempt, 'Your coin purchase hasn’t been credited yet. Check pending purchases to retry safely.', 'unconfirmed'));
        } else {
          void handleCarrotPurchase(result.purchase);
        }
        return;
      }
      if(epoch!==sessionEpoch()||attempt!==operation)return;
      switch (result.state) {
        case 'cancelled': finishCurrent(epoch,attempt,null); break;
        case 'pending': finishCurrent(epoch,attempt,'Payment is pending approval. Coins will arrive after the store confirms it.','pending'); break;
        case 'unavailable': finishCurrent(epoch,attempt,'The store could not start this purchase. Please try again.','failed'); break;
        case 'busy': finishCurrent(epoch,attempt,'Apple is still handling the previous payment. Please wait for the store to respond.','unconfirmed'); break;
        case 'unverified': finishCurrent(epoch,attempt,storeFailure(null).message,'unconfirmed'); break;
      }
      return;
    }
    const result = await requestPurchase({ type: 'in-app', request });
    // StoreKit returns the signed transaction directly as well as through the
    // bridge listener. Use it if that listener hasn't already settled checkout.
    if (Platform.OS === 'ios' && epoch === sessionEpoch() && attempt === operation) {
      const purchase = Array.isArray(result) ? result.find(item => item.productId === productId) : result;
      if (purchase?.productId === productId) void handleCarrotPurchase(purchase);
    }
  } catch(error) {
    // Listener may already have completed/cancelled this exact attempt.
    if(epoch!==sessionEpoch()||attempt!==operation){if(dispatched)return;throw error;}
    if (!dispatched && !canStart()) { finishCurrent(epoch, attempt, previous.message, previous.status); return; }
    if(cancelled(error)){finishCurrent(epoch,attempt,null);return;}
    if(dispatched){const failure=storeFailure(error);finishCurrent(epoch,attempt,failure.message,failure.status);return;}
    if (previous.status === 'pending' || previous.status === 'unconfirmed') {
      finishCurrent(epoch, attempt, previous.message, previous.status);
    } else {
      finishCurrent(epoch,attempt,'Couldn’t start this purchase. Please try again.','failed');
    }
    throw error;
  }
}
export function handleCarrotError(error:ExpoPurchaseError) {
  // A subscription error must reach the subscription listener, even while a
  // coin request is waiting. A replay for another SKU cannot clear this checkout.
  if(error.productId&&!isCarrotProduct(error.productId))return false;
  if(iosCoinStore)return isCarrotProduct(error.productId);
  if(!isCarrotProduct(error.productId)&&!state.busy)return false;
  if(!state.busy)return true;
  if(error.productId&&activeProduct&&error.productId!==activeProduct)return true;
  if(error.code===ErrorCode.UserCancelled)finish(null);
  else {const failure=storeFailure(error);finish(failure.message,failure.status);}
  return true;
}
const flights=new Map<string,Promise<boolean>>();
export async function handleCarrotPurchase(purchase:Purchase, directAttempt?:number):Promise<boolean> {
  if(!isCarrotProduct(purchase.productId))return false;
  const epoch=sessionEpoch(),attempt=operation;
  const update=(message:string,status:Status='unconfirmed')=>{
    if (activeProduct && activeProduct !== purchase.productId) return;
    if (status === 'success' && epoch === sessionEpoch() && operation === attempt + 1 &&
      state.status === 'unconfirmed' && confirmingReceipt?.attempt === attempt &&
      confirmingReceipt.epoch === epoch && confirmingReceipt.productId === purchase.productId) {
      finish(message, status);
    } else {
      finishCurrent(epoch,attempt,message,status);
    }
  };
  const user = sessionUserId();
  const mismatchedOwner = Platform.OS === 'ios' && 'appAccountToken' in purchase && purchase.appAccountToken
    && purchase.appAccountToken.toLowerCase() !== user?.toLowerCase();
  if (!user || (owner && owner !== user) || mismatchedOwner) {
    if (directAttempt === attempt) {
      if (mismatchedOwner && user) update('This purchase belongs to a different account. Open that account to check it.', 'failed');
      else update('We couldn’t reconnect to your account. Check pending purchases to retry safely.');
    }
    return false;
  }
  if(purchase.purchaseState==='pending'){update('Payment is pending approval. Coins will arrive after the store confirms it.','pending');return false;}
  const credential=purchase.purchaseToken;
  if(!credential){update('The store receipt is unavailable. Please check pending purchases.');return false;}
  const key=`${epoch}:${Platform.OS}:${credential}`;
  const running=flights.get(key);if(running)return running;
  const task=(async()=>{
    const result=await apiClient.post<{success:boolean;error?:string;environment?:string;wallet?:string;balance?:number;roomWallet?:CoinWallet;coinState?:CoinWalletState}>('/api/vnext/coins/verify',{platform:Platform.OS,productId:purchase.productId,purchaseToken:credential});
    if(!result.success||result.error)throw new Error('Receipt verification is pending.');
    const creditedAt=burrowClock();
    const roomCredit=result.environment!=='sandbox'||result.wallet==='room';
    if(roomCredit&&epoch===sessionEpoch()&&(result.coinState?.wallet||result.roomWallet)) {
      try{syncCoinWallet(result.coinState?.wallet??result.roomWallet!,result.coinState,creditedAt);}
      catch(error){console.warn('[coins] credited wallet application needs refresh:',error);}
    }
    // Google consumption happens on the server AFTER credit. Apple must finish
    // only after that same durable credit; failures remain recoverable on launch.
    if(epoch===sessionEpoch()){
      if(result.environment==='sandbox'&&result.wallet!=='room')update(`Sandbox purchase verified. Test balance: ${Number(result.balance??0).toLocaleString()} coins. Room balance unchanged.`,'success');
      else{
        update('Coins added to your balance.','success');
        // Supplementary reads cannot delay checkout success or turn a committed
        // credit into a payment failure. The receipt already updates Home.
        void refreshBurrowAfterCurrent({silent:true,after:creditedAt}).catch(()=>{});
      }
    }
    // Receipt committed: acknowledge independently, never downgrade success.
    // A failed finish remains in StoreKit for the next idempotent recovery.
    if(Platform.OS==='ios'){
      try{await finishTransaction({purchase,isConsumable:true});}
      catch(error){console.warn('[coins] credited transaction finish pending:',error);}
    }
    return true;
  })().catch(error=>{
    const code = error?.body?.error;
    if(typeof __DEV__!=='undefined'&&__DEV__)console.info('[coins] Receipt verification not confirmed',{
      platform:Platform.OS,productId:purchase.productId,status:typeof error?.status==='number'?error.status:undefined,
    });
    if(error?.status===409&&['purchase_account_conflict','sandbox_account_conflict','production_account_conflict'].includes(code)){
      if(activeProduct||state.status==='pending'||state.status==='unconfirmed'){
        update(code==='purchase_account_conflict'
          ? 'This purchase belongs to a different account. Open that account to check it.'
          : 'This purchase can’t be credited in the current store environment. Check your store account before trying again.', 'failed');
      }
      return false;
    }
    update('Your coin purchase hasn’t been credited yet. Check pending purchases to retry safely.');return false;
  }).finally(()=>flights.delete(key));
  flights.set(key,task);return task;
}
