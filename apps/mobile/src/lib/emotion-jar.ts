import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { randomUUID } from 'expo-crypto';
import { kEmotionJar } from '@/shared/storage/keys';
import { withDeadline } from './async-lifecycle';
import { apiClient } from './api';
import { useBurrowSelector, getBurrowSnapshot } from './burrow-store';
import { storage } from './storage';
import { sessionEpoch, sessionUserId, subscribeSessionIdentity } from './session-lifecycle';
import { emotionFor, type Emotion } from './emotion-palettes';

import {jarPrice, jarShapes, jarLids, starterJar, type JarLook, type JarInventory} from './jar-styles';
import {getCoinRewardSnapshot, projectCoinSpend, rejectCoinSpend, settleCoinSpend, type CoinResponse} from './coin-reward-store';

type Checkout = JarLook & {owner:string;action:'equip_jar';id:string;revision:number;total:number};
const spendKey=(order:Checkout)=>'shop-room:jar:'+order.id;
type Selection = {name: Emotion['name']; at: number};
type Intent = Selection & {owner:string; id:string; pairVersion:string|null};
type Snapshot = {owner:string; partnerId:string|null; pairVersion:string|null; mine:Selection|null; partner:Selection|null; jar?:JarInventory; partnerJar?:JarLook|null};
type Saved = {snapshot?:Snapshot; pending?:Intent; checkout?:Checkout; jarError?:string};
const empty:Saved = {};
const cache = new Map<string,Saved>();
const listeners = new Set<()=>void>();
const flights = new Map<string,Promise<void>>();
function emit(){ for(const fn of listeners) fn(); }
subscribeSessionIdentity(()=>{cache.clear(); flights.clear(); emit();});
function subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};}
function read(owner:string){
  if(!owner || sessionUserId()!==owner) return empty;
  if(!cache.has(owner)){
    let saved = empty;
    try { saved=JSON.parse(storage.getString(kEmotionJar.keyFor(owner))||'{}') || empty; } catch {}
    cache.set(owner,saved);
  }
  return cache.get(owner)!;
}
function save(owner:string,value:Saved){
  storage.set(kEmotionJar.keyFor(owner),JSON.stringify(value));
  cache.set(owner,value); emit();
}
const path='/api/vnext/moods';
function synchronize(owner:string):Promise<void>{
  if(!owner || owner!==sessionUserId()) return Promise.resolve();
  const running=flights.get(owner);
  if(running) return running;
  const epoch=sessionEpoch();
  const current=()=>owner===sessionUserId() && epoch===sessionEpoch();
  const run=async()=>{
    do {
      const saved=read(owner);
      const intent=saved.pending;
      const order=saved.checkout;
      if(order) projectCoinSpend(spendKey(order),order.total);
      if(!intent && order){
        let receipt:Snapshot & CoinResponse & {checkoutId:string;wallet?:{version:number;balance:number}};
        try {
          receipt=await withDeadline(apiClient.post<typeof receipt>(path,order));
        } catch(error){
          const code=(error as {body?:{error?:string}})?.body?.error;
          if(!current() || !code || !['insufficient_balance','price_changed','jar_changed','idempotency_conflict','invalid_selection'].includes(code)) throw error;
          save(owner,{...read(owner),checkout:undefined,jarError:code});
          rejectCoinSpend(spendKey(order));
          if(current()){
            const fresh=await withDeadline(apiClient.get<Snapshot>(path));
            if(current() && fresh.owner===owner) save(owner,{...read(owner),snapshot:fresh});
          }
          continue;
        }
        if(!current() || receipt.owner!==owner || receipt.checkoutId!==order.id || !receipt.jar
          || (order.total>0 && !Number.isSafeInteger(receipt.wallet?.version))) return;
        const {checkoutId,wallet,coinState,...snapshot}=receipt;
        settleCoinSpend(spendKey(order),coinState?.wallet??wallet,coinState);
        save(owner,{...read(owner),snapshot,checkout:undefined,jarError:undefined});
      } else {
        const result=await withDeadline(intent?apiClient.post<Snapshot>(path,intent):apiClient.get<Snapshot>(path));
        if(!current() || result.owner!==owner) return;
        const latest=read(owner);
        const next={...latest,snapshot:result,pending:latest.pending?.id===intent?.id?undefined:latest.pending};
        if(JSON.stringify(next)!==JSON.stringify(latest)) save(owner,next);
      }
    } while(current() && (read(owner).pending || read(owner).checkout));

  };
  const task=run().catch(()=>{/* A foreground retry reuses the exact saved selection. */}).finally(()=>{
    if(flights.get(owner)===task) flights.delete(owner);
  });
  flights.set(owner,task);
  return task;
}
export function chooseEmotion(name:Emotion['name']){
  const state=getBurrowSnapshot(),data=state.data,owner=data?.profile.id;
  if(!owner || owner!==sessionUserId() || !emotionFor(name)) throw new Error('Account unavailable');
  // Capture the relationship shown when the user taps, including on a cached
  // room. The write RPC verifies this exact generation under the pairing lock.
  // Only reading a partner's private mood needs fresh local authorization.
  const pairVersion=data.partner ? data.pairVersion??null:null;
  const previous=read(owner);
  const at=Math.max(Date.now(),(previous.pending?.at??0)+1,(previous.snapshot?.mine?.at??0)+1);
  save(owner,{...previous,pending:{owner,id:randomUUID(),pairVersion,name,at}});
  void synchronize(owner);
  return at;
}

export function equipJar(owner:string,look:JarLook,expectedTotal:number){
  if(!owner || owner!==sessionUserId()) throw Error('session_changed');
  const saved=read(owner);
  const stock=saved.snapshot?.jar;
  if(!stock || saved.checkout) throw Error('jar_not_ready');
  if(!jarShapes.some(shape=>shape.id===look.shape) || !jarLids[look.lid]) throw Error('invalid_selection');
  const total=jarPrice(stock,look);
  if(total!==expectedTotal) throw Error('price_changed');
  if(stock.shape===look.shape && stock.lid===look.lid) return;
  if(total>(getCoinRewardSnapshot().balance??getBurrowSnapshot().data?.wallet.balance??0)) throw Error('insufficient_balance');
  const checkout:Checkout={action:'equip_jar',owner,id:randomUUID(),shape:look.shape,lid:look.lid,total,revision:stock.revision};
  save(owner,{...saved,checkout,jarError:undefined});
  projectCoinSpend(spendKey(checkout),total);
  void synchronize(owner);
}

export function useRoomMoods(refresh=true){
  const owner=useBurrowSelector(s=>s.data?.profile.id??'');
  const pair=useBurrowSelector(s=>!s.pairInvalidated && s.data?.pairAccessVerified && s.data.partner && s.data.pairVersion
    ? s.data.partner.id+':'+s.data.pairVersion:'');
  const saved=useSyncExternalStore(subscribe,()=>read(owner),()=>empty);
  const [peer,version]=pair.split(':');
  const snapshot=saved.snapshot;
  const matches=!!peer && snapshot?.owner===owner && snapshot.partnerId===peer && snapshot.pairVersion===version;
  // Drop the obsolete peer's cached emotion even when this screen stays mounted.
  useEffect(()=>{
    if(!owner || !refresh || owner!==sessionUserId()) return;
    const latest=read(owner);
    if((latest.snapshot?.partner || latest.snapshot?.partnerJar) && pair!==latest.snapshot.partnerId+':'+latest.snapshot.pairVersion)
      save(owner,{...latest,snapshot:{...latest.snapshot,partner:null,partnerJar:null}});
  },[owner,pair,refresh]);
  useFocusEffect(useCallback(()=>{
    if(!owner || !refresh) return;
    let timer:ReturnType<typeof setInterval>|undefined;
    const update=()=>{
      clearInterval(timer);
      if(AppState.currentState==='active'){
        void synchronize(owner);
        timer=setInterval(()=>void synchronize(owner),12000);
      }
    };
    update();
    const sub=AppState.addEventListener('change',update);
    return ()=>{clearInterval(timer);sub.remove();};
  },[owner,pair,refresh]));
  const stock=snapshot?.jar??starterJar;
  const jar=saved.checkout?{shape:saved.checkout.shape,lid:saved.checkout.lid}:stock;
  return {owner,peer,stock,jar,jarReady:!!snapshot?.jar,jarPending:!!saved.checkout,jarError:saved.jarError,
    partnerJar:matches?snapshot.partnerJar??starterJar:undefined,mine:saved.pending??snapshot?.mine??null,partner:matches?snapshot.partner:null};
}
