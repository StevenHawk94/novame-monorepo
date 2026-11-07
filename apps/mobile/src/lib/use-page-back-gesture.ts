import { useLayoutEffect } from 'react';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { HORIZONTAL_EDGE_BACK_OPTIONS } from './page-edge-gesture';
import {Platform} from 'react-native';
import {useRoute} from '@react-navigation/native';
import {registerAndroidPageBackGuard} from './android-page-back';

/** Approved temporary exceptions only (recording/claim safety or active Tame
 * swiping). Ordinary modes inherit the global edge policy; do not disable
 * back throughout a nested page flow. */
export function usePageBackGesture(enabled: boolean) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const route=useRoute();
  useLayoutEffect(()=>{
    if(Platform.OS==='android'&&focused)return registerAndroidPageBackGuard(route.key,enabled);
  },[route.key,focused,enabled]);
  useLayoutEffect(() => {
    // Native-stack preloads are placeholder routes until promoted. They cannot
    // set options, and must not alter the visible source screen's gesture.
    if (!focused) return;
    navigation.setOptions({ ...HORIZONTAL_EDGE_BACK_OPTIONS, gestureEnabled: enabled });
  }, [navigation, enabled, focused]);
}
