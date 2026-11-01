import {useCallback,useRef} from 'react';
import {AppState} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {monsterSlaps} from './monster-sounds';
import {getInteractionPreferences,subscribeInteractionPreferences} from './interaction-preferences';
import {privateAudioFocused,subscribePrivateAudioFocus} from './burrow-audio-focus';
import {sessionEpoch,subscribeSessionIdentity} from './session-lifecycle';

/** Prepared only while Release Room is visible, never part of Splash or a hit. */
export function useMonsterAttackSound(){
  const owner=useRef({}),focused=useRef(false),epoch=useRef(sessionEpoch());
  useFocusEffect(useCallback(()=>{
    focused.current=true;epoch.current=sessionEpoch();
    const update=()=>{
      if(focused.current&&epoch.current===sessionEpoch()&&AppState.currentState==='active'&&getInteractionPreferences().sound&&!privateAudioFocused())void monsterSlaps.prepare(owner.current);
      else monsterSlaps.release(owner.current);
    };
    update();
    const app=AppState.addEventListener('change',update),preference=subscribeInteractionPreferences(update),audio=subscribePrivateAudioFocus(update),identity=subscribeSessionIdentity(update);
    return()=>{focused.current=false;app.remove();preference();audio();identity();monsterSlaps.release(owner.current);};
  },[]));
  return useCallback(()=>focused.current&&epoch.current===sessionEpoch()&&monsterSlaps.hit(owner.current),[]);
}
