import {requireOptionalNativeModule} from 'expo';
import type {LiveTouchBeat} from '@novame/domain';
import {getInteractionPreferences} from './interaction-preferences';
import {haptics} from './haptics';
import {Platform} from 'react-native';
import {storage} from './storage';
import {kTouchVibrationVerified} from '../shared/storage/keys';
export type TouchCapabilities={availableBytes:number;lowMemory:boolean;hasVibrator:boolean;systemHaptics:'enabled'|'disabled'|'unknown'};
const native=requireOptionalNativeModule<{
 capabilities:()=>Promise<TouchCapabilities>;
 prepareLiveHaptics?:()=>Promise<void>;
 playLiveHaptic?:(scope:number,cue:string,requestedAt:number)=>Promise<void>;
 stopLiveHaptics?:(scope:number)=>Promise<void>;
}>('TouchRuntime');

let nextHapticScope=0;
export function createLiveTouchHaptics() {
 const scope=++nextHapticScope;
 const custom=(Platform.OS==='ios'||Platform.OS==='android')&&typeof native?.playLiveHaptic==='function';
 function playAction(action:LiveTouchBeat[1],strength:LiveTouchBeat[2]=0,useCustom=true,requestedAt=Date.now()){
  if(!getInteractionPreferences().haptics)return;
  if(custom&&useCustom) {
   const cue=action===0?(strength===1?'holdTap':'tap'):action===1?'rub':action===2?'squeeze':'bonk';
   void native?.playLiveHaptic?.(scope,cue,requestedAt).catch(()=>{});
  } else {
   void haptics.touchTimeline(action===0?(strength===1?'light':'medium'):action===1?'light':'soft');
  }
 }
 return {
  custom,
  playAction,
  prepare() {
   if(custom&&getInteractionPreferences().haptics)void native?.prepareLiveHaptics?.().catch(()=>{});
  },
  play([,action,strength]:LiveTouchBeat, useCustom=true, requestedAt=Date.now()) {
   playAction(action,strength,useCustom,requestedAt);
  },
  stop() {
   if(custom)void native?.stopLiveHaptics?.(scope).catch(()=>{});
  },
 };
}
export const touchVibrationVerified=(user:string|undefined)=>{try{return !!user&&storage.getString(kTouchVibrationVerified.name)===user;}catch{return false;}};
export const confirmTouchVibration=(user:string|undefined)=>{if(user)storage.set(kTouchVibrationVerified.name,user);};
export const touchVisualOnly=(value:TouchCapabilities|null)=>Platform.OS==='ios'&&Platform.isPad||value?.hasVibrator===false;
export async function touchCapabilities():Promise<TouchCapabilities|null>{try{return native?await native.capabilities():null;}catch{return null;}}
export function touchInitialQuality(value:TouchCapabilities|null,reduced=false):'full'|'standard'{
 return !reduced&&value&&!value.lowMemory&&Number.isFinite(value.availableBytes)&&value.availableBytes>=96*1024*1024?'full':'standard';
}
export async function testTouchVibration(){
 if(!getInteractionPreferences().haptics)return false;
 return haptics.touchPulse();
}
