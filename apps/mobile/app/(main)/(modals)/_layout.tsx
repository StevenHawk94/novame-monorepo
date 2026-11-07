import {androidInteractiveScreenLayout} from '@/components/main/android-interactive-card';
import { Stack } from 'expo-router';
import { MAIN_CARD_OPTIONS } from '@/lib/main-navigation-options';

/** Historical group name; settings/detail routes follow the same edge-back
 * card hierarchy as Menu. Inline bottom sheets own their own presentation. */
export default function ModalsLayout() {
  return <Stack screenLayout={androidInteractiveScreenLayout} screenOptions={MAIN_CARD_OPTIONS}>
    <Stack.Screen name="notification-settings" options={MAIN_CARD_OPTIONS}/>
  </Stack>;
}
