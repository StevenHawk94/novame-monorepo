import {createContext,useContext,useEffect,useRef,useState} from 'react';
import {NavigationContainer,NavigationIndependentTree,useIsFocused,useNavigation} from '@react-navigation/native';
import {createNativeStackNavigator,type NativeStackNavigationProp,type NativeStackScreenProps} from '@react-navigation/native-stack';
import {router} from 'expo-router';
import {PairingCompletionPage} from './pairing-completion-page';
import {readPartnerConnection,consumePartnerConnection} from '@/lib/partner-pairing';
import {sessionEpoch,sessionUserId} from '@/lib/session-lifecycle';
import {registerOverlay} from '@/lib/overlay-presence';
import { View, Text } from 'react-native';
import { Pressable } from '@/components/ui/feedback-pressable';
import {NotificationPreferencesScreen} from '@/components/notifications/notification-preferences-screen';
import {completePairingNotificationReturn} from '@/lib/pairing-notification-return';
import {MAIN_CARD_OPTIONS} from '@/lib/main-navigation-options';

type PairingPages={success:undefined;preferences:{returnId:string}};
const Pages=createNativeStackNavigator<PairingPages>();
const SourceFocused=createContext(true);
function Preferences({navigation,route}:NativeStackScreenProps<PairingPages,'preferences'>){
  useEffect(()=>()=>completePairingNotificationReturn(route.params.returnId),[route.params.returnId]);
  return <NotificationPreferencesScreen onClose={()=>{if(navigation.isFocused())navigation.goBack();}}/>;
}

/** Also rendered inside the invitation route, so success never exposes Home. */
export function PartnerConnectedScreen(){
  const focused=useIsFocused();
  // An outer transparentModal owns a UIKit presentation. Pushing a sibling
  // card (even in the same stack) puts it BEHIND that modal. Keep the two-page
  // native card stack INSIDE its existing window. It has no linking, account
  // state or second preferences controller, and preserves native edge Back.
  return <SourceFocused.Provider value={focused}><NavigationIndependentTree><NavigationContainer><Pages.Navigator screenOptions={MAIN_CARD_OPTIONS}>
    <Pages.Screen name="success" component={PartnerConnectedContent}/><Pages.Screen name="preferences" component={Preferences}/>
  </Pages.Navigator></NavigationContainer></NavigationIndependentTree></SourceFocused.Provider>;
}
export function PartnerConnectedContent(){
  const navigation=useNavigation<NativeStackNavigationProp<PairingPages,'success'>>();
  const sourceFocused=useContext(SourceFocused);
  const receipt=readPartnerConnection(),leaving=useRef(false),[cancelled,setCancelled]=useState<ReturnType<typeof readPartnerConnection>>(null);
  const mounted=useRef(true),focused=useIsFocused(),active=useRef(focused);active.current=focused&&sourceFocused;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>sourceFocused?registerOverlay({}):undefined,[sourceFocused]);
  const close=()=>{if(router.canGoBack())router.back();else router.replace('/(main)/(tabs)');};
  useEffect(()=>{
    // Revocation can arrive while the personal preferences card has focus.
    // Never pop that card with an outer-router callback. Close this success
    // presentation only after its own source regains focus, without Paywall.
    if(!cancelled||cancelled!==receipt||readPartnerConnection()!==cancelled||!active.current||!receipt||receipt.ownerId!==sessionUserId()||receipt.epoch!==sessionEpoch()||leaving.current)return;
    leaving.current=true;
    try{close();consumePartnerConnection(receipt);}catch{leaving.current=false;}
  },[cancelled,focused,sourceFocused,receipt]);
  function continueToRoom(){
    // The authenticated pairing receipt already owns this static presentation.
    // Closing it neither reads private content nor needs another Home request.
    if(leaving.current||!receipt||receipt.epoch!==sessionEpoch()||receipt.ownerId!==sessionUserId()
      ||readPartnerConnection()!==receipt||!mounted.current||!active.current)return false;
    leaving.current=true;
    try{close();consumePartnerConnection(receipt);return true;}
    catch(error){leaving.current=false;throw error;}
  }
  if(!receipt||cancelled===receipt)return <View style={{flex:1,backgroundColor:'#572B1A',alignItems:'center',justifyContent:'center',gap:20}}><Text style={{color:'#FFF9EF'}}>Return to your burrow to view your current connection.</Text><Pressable onPress={close}><Text style={{color:'#FFF9EF'}}>Back to Home</Text></Pressable></View>;
  return <PairingCompletionPage enabled={sourceFocused} origin="main" confirmedPresentation={receipt.presentation} partner={receipt.partner} self={receipt.self} pairVersion={receipt.pairVersion}
    openPreferences={returnId=>{if(navigation.isFocused())navigation.push('preferences',{returnId});}}
    onInvalidated={()=>{if(mounted.current)setCancelled(receipt);}} onContinue={continueToRoom}/>;
}
