import {useEffect} from 'react';
import {router,Stack,useLocalSearchParams} from 'expo-router';
import {NotificationPreferencesScreen} from '@/components/notifications/notification-preferences-screen';
import {completePairingNotificationReturn,pairingNotificationReturnValid} from '@/lib/pairing-notification-return';
import {MAIN_CARD_OPTIONS} from '@/lib/main-navigation-options';

/** Root card works during onboarding as well as Main; never enters Main just
 * to configure notifications. Native pop completion owns the continuation. */
export default function PairingNotificationSettings(){
  const {returnId=''}=useLocalSearchParams<{returnId:string}>();
  useEffect(()=>()=>completePairingNotificationReturn(returnId),[returnId]);
  return <><Stack.Screen options={MAIN_CARD_OPTIONS}/><NotificationPreferencesScreen onClose={()=>{
    if(router.canGoBack())router.back();
    else if(pairingNotificationReturnValid(returnId))completePairingNotificationReturn(returnId);
  }}/></>;
}
