import {useCallback,useEffect,useRef,useState} from 'react';
import {AppState,BackHandler,StyleSheet,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useIsFocused} from '@react-navigation/native';
import {Alert,Pressable} from '@/components/ui/feedback-pressable';
import sample from '../../../assets/surprise-studio/starter-iced-coffee.json';
import {StudioPlayer} from './studio-player';

const design={frame:'F-15',background:'BG-002',motion:'default',caption:
  require('../../../assets/surprise-studio/captions.json').find((row:{id:string})=>row.id==='MISS-01').text};

export function StarterGiftPreview({requested,onClose}:{requested:boolean;onClose:()=>void}){
  const [ready,setReady]=useState(false),[failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0),[foreground,setForeground]=useState(AppState.currentState!=='background');
  const focused=useIsFocused(),insets=useSafeAreaInsets();
  const close=useRef(onClose);close.current=onClose;
  const markReady=useCallback(()=>setReady(true),[]);
  const markFailed=useCallback(()=>setFailed(true),[]);
  useEffect(()=>{
    const listener=AppState.addEventListener('change',state=>setForeground(state==='active'));
    return ()=>listener.remove();
  },[]);
  useEffect(()=>{
    if(!focused||!foreground){setReady(false);close.current();return;}
  },[focused,foreground]);
  useEffect(()=>{
    if(!requested)return;
    const back=BackHandler.addEventListener('hardwareBackPress',()=>{close.current();return true;});
    const retry=()=>{
      close.current();setReady(false);setFailed(false);setAttempt(n=>n+1);
      Alert.alert('Could not open the preview','Tap the gift to try again.');
    };
    if(failed)retry();
    const timer=!ready&&!failed?setTimeout(retry,5000):undefined;
    return ()=>{back.remove();clearTimeout(timer);};
  },[requested,ready,failed]);
  const visible=requested&&ready&&foreground&&focused;
  return <View collapsable={false} pointerEvents={visible?'auto':'none'} accessibilityViewIsModal={visible}
    accessibilityElementsHidden={!visible} importantForAccessibility={visible?'yes':'no-hide-descendants'}
    onAccessibilityEscape={onClose} style={[StyleSheet.absoluteFill,{opacity:visible?1:0}]}>
    {focused&&foreground&&<StudioPlayer key={attempt} warmup={!visible} design={design} photo={sample.webp} safeTop={insets.top+16}
      onReady={markReady} onFailure={markFailed}/>}
    {visible&&<Pressable accessibilityRole="button" accessibilityLabel="Close gift preview" style={StyleSheet.absoluteFill} onPress={onClose}/>}
  </View>;
}
