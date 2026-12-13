import {useState} from 'react';
import {StyleSheet,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {ScreenOverlay} from '@/components/ui/screen-overlay';
import {Pressable} from '@/components/ui/feedback-pressable';
import type {StudioDesign} from '@/lib/studio-gifts';
import {StudioPlayer} from './studio-player';

export function StudioFullscreenPreview({design,photo,onClose}:{
  design:StudioDesign;photo:string;onClose:()=>void;
}){
  const insets=useSafeAreaInsets();
  const [visible,setVisible]=useState(false);
  const reveal=()=>setVisible(true);
  return <ScreenOverlay statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
    <View style={{flex:1}} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <View style={[StyleSheet.absoluteFill,{opacity:visible?1:0}]}>
        <StudioPlayer design={design} photo={photo} safeTop={insets.top+16} onReady={reveal} onFailure={reveal}/>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Close gift preview"
        style={StyleSheet.absoluteFill} onPress={onClose}/>
    </View>
  </ScreenOverlay>;
}
