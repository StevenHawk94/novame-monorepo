const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,flush}=require('./lifecycle-test-utils.cjs');
test('preparing Home below Splash cannot show consent or start measurement before the version boundary',async()=>{
 const h=hooks(),calls=[],jsx=(type,props)=>({type,props});
 const api=load('apps/mobile/src/components/privacy/meta-privacy-provider.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{Linking:{openURL:async()=>{}},Pressable:'Button',Text:'Text',View:'View',StyleSheet:{create:x=>x}},
  'expo-image':{Image:'Image'},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},'@expo/vector-icons':{MaterialIcons:'Icon'},
  '@/components/ui/screen-overlay':{ScreenOverlay:'Overlay'},'@/components/ui/grid-background':{GridBackground:'Grid'},
  '@/lib/ad-measurement':{initializeAdMeasurement:()=>calls.push('initialize'),disableAdMeasurement:()=>calls.push('disable')},
  '@/lib/onboarding':{hasSeenIntro:()=>true},'@/lib/splash':{hideSplashOnce(){}},
  '@/lib/storage':{storage:{getString:()=>null,set:(...args)=>calls.push(args)}},'@/shared/storage/keys':{kAdsPrivacyChoice:{name:'ads-choice'}},
 },{__DEV__:true,process:{env:{EXPO_PUBLIC_ADS_PRIVACY_REGION_OVERRIDE:'eea_uk'}}});
 let tree=h.render(()=>api.MetaPrivacyProvider({startupReady:false,children:'cached-home'}));await flush();
 assert.equal(calls.length,0);assert.equal(tree.props.children.props.children[0],'cached-home');
 assert.equal(tree.props.children.props.children[1].props.visible,false);
 h.render(()=>api.MetaPrivacyProvider({startupReady:true,children:'cached-home'}));await flush();
 tree=h.render(()=>api.MetaPrivacyProvider({startupReady:true,children:'cached-home'}));
 assert.equal(tree.props.children.type.name,'ConsentSurface','original confirmed EEA consent still blocks entry');
 assert.equal(calls.length,0,'no ad initialization before consent');
 tree.props.children.props.onDeny();h.render(()=>api.MetaPrivacyProvider({startupReady:true,children:'cached-home'}));
 assert.ok(calls.includes('disable'));assert.ok(!calls.includes('initialize'));h.unmount();
});
