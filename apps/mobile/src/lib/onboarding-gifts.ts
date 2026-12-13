import type {MajorUpdateBootstrap} from './app-major-update-api';
import type {SurpriseDraft} from './surprise-api';
import {kOnboardingGifts} from '../shared/storage/keys';
import {sessionUserId} from './session-lifecycle';
import {storage} from './storage';

type Photo = MajorUpdateBootstrap['roomPhotos'][number];
export interface StarterGift {
  toyId: string;
  confirmed?: boolean;
  photo?: Photo;
  photoKey?: string;
  surprise?: SurpriseDraft;
  studio?: import('./studio-gifts').StudioRow;
  submitted?: boolean;
  delivered?: boolean;
  destination?: {partner:string; version:string};
}
export function readStarter(owner:string):StarterGift|null {
  const raw=storage.getString(kOnboardingGifts.keyFor(owner));
  if(!raw)return null;
  try {return JSON.parse(raw);} catch {return null;}
}
const appearanceListeners=new Set<(owner:string)=>void>();
export function subscribeStarterAppearance(listener:(owner:string)=>void) {
  appearanceListeners.add(listener);
  return ()=>appearanceListeners.delete(listener);
}
export function writeStarter(owner:string,patch:Partial<StarterGift>) {
  if(owner!==sessionUserId())throw Error('session_changed');
  const previous=readStarter(owner);
  const value={...previous,...patch};
  if(!value.toyId)throw Error('starter_missing');
  storage.set(kOnboardingGifts.keyFor(owner),JSON.stringify(value));
  if(previous?.toyId!==value.toyId || previous?.photo?.id!==value.photo?.id || previous?.photo?.updatedAt!==value.photo?.updatedAt) {
    for(const listener of appearanceListeners) {
      try { listener(owner); } catch { console.warn('[onboarding/plushie]','room_refresh_failed'); }
    }
  }
}
export function projectStarter(data:MajorUpdateBootstrap):MajorUpdateBootstrap {
  if(data.profile.id!==sessionUserId())return data;
  const gift=readStarter(data.profile.id);
  if(!gift)return data;
  const owner=data.profile.id;
  const existing=data.loadouts?.find(row=>row.owner_id===owner&&row.room_type==='home'&&row.slot==='couple_doll');
  const owned=data.inventory?.some(row=>row.owner_id===owner&&row.item_id===gift.toyId);
  if(!owned&&(!existing||existing.item_id==='placeholder_couple_dolls_01')){
    data={...data,loadouts:[...data.loadouts.filter(row=>row!==existing),{owner_id:owner,room_type:'home',slot:'couple_doll',item_id:gift.toyId}]};
  }
  if(!owned&&!gift.confirmed){
    data={...data,inventory:[...data.inventory,{id:'local-starter-'+owner,owner_id:owner,item_id:gift.toyId,source:'starter'}]};
  }
  if(gift.photo&&!data.roomPhotos.some(p=>p.kind==='doll'&&p.ownerId===owner&&p.toyId===gift.toyId)){
    data={...data,roomPhotos:[...data.roomPhotos,gift.photo]};
  }
  return data;
}
