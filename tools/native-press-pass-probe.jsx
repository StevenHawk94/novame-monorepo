import React from 'react';import {AppRegistry} from 'react-native';import {SafeAreaProvider} from 'react-native-safe-area-context';import * as SplashScreen from 'expo-splash-screen';
import {preparePressFont} from '../apps/mobile/src/lib/press-pass-font';
import {PressPassScreen} from '../apps/mobile/src/components/burrow/press-pass-screen';
function App(){const [ready,setReady]=React.useState(false);React.useEffect(()=>{void preparePressFont().then(()=>{setReady(true);void SplashScreen.hideAsync()})},[]);return ready?<SafeAreaProvider><PressPassScreen/></SafeAreaProvider>:null}
AppRegistry.registerComponent('main',()=>App);
