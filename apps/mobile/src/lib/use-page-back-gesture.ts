import { useLayoutEffect } from 'react';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { HORIZONTAL_EDGE_BACK_OPTIONS } from './page-edge-gesture';

/** Approved temporary exceptions only (recording/claim safety or active Tame
 * swiping). Ordinary modes inherit the global edge policy; do not disable
 * back throughout a nested page flow. */
export function usePageBackGesture(enabled: boolean) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  useLayoutEffect(() => {
    // Native-stack preloads are placeholder routes until promoted. They cannot
    // set options, and must not alter the visible source screen's gesture.
    if (!focused) return;
    navigation.setOptions({ ...HORIZONTAL_EDGE_BACK_OPTIONS, gestureEnabled: enabled });
  }, [navigation, enabled, focused]);
}
