// Isolated simulator host. Uses the Gallery screen with fixture identity and a private local album.
import React from 'react';
import {AppRegistry,Settings,View} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import {warmGallery} from '../apps/mobile/src/lib/gallery-warm';
import {GalleryScreen} from '../apps/mobile/src/components/burrow/gallery-screen';
import {prepareGalleryFixtures} from './native-gallery-state';
import {GalleryVisitorSprite} from '../apps/mobile/src/components/burrow/gallery-visitor-sprite';
function App(){
 const [ready,setReady]=React.useState(false);
 React.useEffect(()=>{prepareGalleryFixtures().then(()=>warmGallery('00000000-0000-4000-8000-000000000001',1)).then(()=>{setReady(true);void SplashScreen.hideAsync();});},[]);
 if(ready&&Settings.get('GalleryProbeCase')==='tails')return <View style={{flex:1,justifyContent:'center',backgroundColor:'#ba7846'}}>
  {[0,1,4,8,10,12,14].map(index=><View key={index} style={{flexDirection:'row',justifyContent:'space-evenly'}}>
   {[0,1,2].map(pose=><GalleryVisitorSprite key={pose} index={index} pose={pose} scale={1.8}/>)}
  </View>)}
 </View>;
 return ready?<SafeAreaProvider><GalleryScreen/></SafeAreaProvider>:null;
}
AppRegistry.registerComponent('main',()=>App);
