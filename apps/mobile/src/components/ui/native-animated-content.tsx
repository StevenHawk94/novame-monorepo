import { forwardRef, type ReactNode } from 'react';
import { Animated, Platform, View, type ViewProps } from 'react-native';
import {AndroidRetainedContent} from './android-retained-content';

/** RN 0.81 includes object-valued children in AnimatedProps identity. A fresh
 * React element can replace the native graph and restore the OLD transform.
 * Functions are excluded from that identity. Render current content inside the
 * forwarded native View, leaving the animation graph connected across updates.
 * This is not a content cache: navigation contexts and business props stay live. */
const ContentHost = forwardRef<View, ViewProps & { renderScene: () => ReactNode; androidSceneVisible?:boolean }>(
  function ContentHost({ renderScene, androidSceneVisible, ...props }, ref) {
    return <View {...props} ref={ref}>{Platform.OS==='android'&&androidSceneVisible!==undefined
      ?<AndroidRetainedContent visible={androidSceneVisible}>{renderScene()}</AndroidRetainedContent>:renderScene()}</View>;
  },
);

export const NativeAnimatedContent = Animated.createAnimatedComponent(ContentHost);
