// Isolated layout probe. No store connection, account or payment simulation.
import React from 'react';
import {AppRegistry,Text} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import {PlusWelcome} from '../apps/mobile/src/components/paywall/plus-welcome';
function App(){
 const [done,setDone]=React.useState(false);
 React.useEffect(()=>{void SplashScreen.hideAsync();},[]);
 return <SafeAreaProvider>{done?<Text>Welcome closed</Text>:<PlusWelcome onDone={()=>setDone(true)}/>}</SafeAreaProvider>;
}
AppRegistry.registerComponent('main',()=>App);
