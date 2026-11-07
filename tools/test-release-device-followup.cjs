const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const {mergeAdventureTeam,teamStateFor}=load('apps/mobile/src/lib/cooperative-adventure.ts');
const team={id:'party',version:4,ruleVersion:5,leaderId:'B',followerId:'A',partnerId:'A',pairVersion:'pair',plus:false};
const dto=(patch={})=>({profile:{id:'A'},partner:{id:'B'},pairVersion:'pair',activeAdventure:{id:'trip'},...patch});
const state={userId:'A',partnerId:'B',pairVersion:'pair',adventureId:'trip',team,joinable:null,nudgeAvailable:false};
test('optional team timeout retains both heads on the same trip; explicit solo and new scopes still revoke',()=>{
 const before=dto({adventureTeam:state}),missing=dto(),merged=mergeAdventureTeam(before,missing);
 assert.equal(teamStateFor(merged).team,team);assert.equal(missing.adventureTeam,undefined,'input is immutable');
 for(const patch of [{profile:{id:'C'}},{partner:null},{partner:{id:'C'}},{pairVersion:'next'},{activeAdventure:null},{activeAdventure:{id:'new'}}]){
  const next=dto(patch);assert.equal(mergeAdventureTeam(before,next),next);
 }
 const solo=dto({adventureTeam:{...state,team:null}});assert.equal(mergeAdventureTeam(before,solo),solo);
});
test('a stale team revision cannot remove the confirmed follower or undo Plus timing',()=>{
 const before=dto({adventureTeam:{...state,team:{...team,plus:true}}});
 const stale=dto({adventureTeam:{...state,team:{...team,version:3,followerId:null,plus:false}}});
 assert.equal(teamStateFor(mergeAdventureTeam(before,stale)).team,before.adventureTeam.team);
 const fresh=dto({adventureTeam:{...state,team:{...team,version:5,followerId:null}}});assert.equal(mergeAdventureTeam(before,fresh),fresh);
});
test('Android edge callbacks use current route exit and cannot bypass recording/claim guards or stale cleanup',()=>{
 const api=load('apps/mobile/src/lib/android-page-back.ts'),calls=[];
 const old=api.registerAndroidPageBack('route',()=>calls.push('old'));
 const newer=api.registerAndroidPageBack('route',()=>calls.push('discard'));
 api.androidPageBackAction('route')();assert.deepEqual(calls,['discard']);
 const guard=api.registerAndroidPageBackGuard('route',false);assert.equal(api.androidPageBackAction('route'),undefined);
 const allowed=api.registerAndroidPageBackGuard('route',true);assert.equal(api.androidPageBackAction('route'),undefined,'later enable cannot override an active safety guard');
 assert.equal(api.androidPageBackAction('other'),undefined);old();guard();api.androidPageBackAction('route')();assert.deepEqual(calls,['discard','discard']);
 newer();allowed();assert.equal(api.androidPageBackAction('route'),undefined);
});
test('Android autolinking cache tracks actual workspace lock and patch bytes; generation is idempotent and fails closed on template changes',()=>{
 const {updateAutolinkInputs}=require('../apps/mobile/plugins/with-android-autolink-inputs');
 const template='if (x) { ex.autolinkLibrariesFromCommand() } else {\n    ex.autolinkLibrariesFromCommand(expoAutolinking.rnConfigCommand)\n}';
 const patches=['patches/react-native-svg@15.12.1.patch'],result=updateAutolinkInputs(template,patches);
 for(const input of ['../../pnpm-lock.yaml','../../package.json','../../'+patches[0]])assert.ok(result.includes(input));
 assert.equal(updateAutolinkInputs(result,patches),result);assert.throws(()=>updateAutolinkInputs('new upstream template',patches));
 assert.ok(JSON.parse(fs.readFileSync('apps/mobile/app.json')).expo.plugins.includes('./plugins/with-android-autolink-inputs'));
});
test('Android page actions remain route scoped; protected modes veto the gesture without changing button callbacks',()=>{
 const api=load('apps/mobile/src/lib/android-page-back.ts');let old=0,next=0;
 const unregister=api.registerAndroidPageBack('detail',()=>old++);const unnew=api.registerAndroidPageBack('next',()=>next++);
 api.androidPageBackAction('detail')();assert.equal(old,1);assert.equal(next,0);
 const guard=api.registerAndroidPageBackGuard('detail',false);assert.equal(api.androidPageBackAction('detail'),undefined);assert.equal(typeof api.androidPageBackAction('next'),'function');guard();
 unregister();assert.equal(api.androidPageBackAction('detail'),undefined);unnew();
});
function surpriseUI(platform,uri){
 const h=hooks(),jsx=(type,props)=>({type,props});let resolutions=0,loops=0,stops=0;
 const recording=require('../apps/mobile/assets/animations/recording.json');
 const api=load('apps/mobile/src/components/burrow/surprise-composer-ui.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Platform:{OS:platform},Image:{resolveAssetSource:()=>{resolutions++;return{uri};}},
   View:'View',Text:'Text',StyleSheet:{create:x=>x,absoluteFill:{}},Animated:{View:'AnimatedView',Value:class{setValue(){}interpolate(){return{};}},
    timing:()=>({}),sequence:()=>({}),loop:()=>{loops++;return{start(){},stop(){stops++;}};}},Easing:{inOut:x=>x,sin:()=>{}}},
  'lottie-react-native':{default:'Lottie'},'./burrow-image':{Image:'Image'},'@/components/ui/native-animated-content':{NativeAnimatedContent:'StableHost'},
  '@/lib/metro-asset-uri':load('apps/mobile/src/lib/metro-asset-uri.ts',{}, {URL,URLSearchParams}),
  '../../../assets/animations/recording.json':recording,
  '../../../assets/burrow-webp/surprise-room/giftbox.webp':72,
 });return{h,api,recording,resolutions:()=>resolutions,loops:()=>loops,stops:()=>stops};
}
test('recording uses the same embedded vector composition on Android and iOS without a Metro/archive read',()=>{
 for(const platform of ['android','ios']){
  const h=surpriseUI(platform,'unused'),tree=h.h.render(()=>h.api.RecordingOrb({running:false})),source=tree.props.children[0].props.source;
  assert.equal(source,h.recording);assert.equal(h.resolutions(),0);
  assert.ok(source.layers.length>0);assert.ok(source.assets.every(asset=>!asset.p),'no external bitmap resources');
  assert.equal(tree.props.children[0].props.autoPlay,false);
  const active=h.h.render(()=>h.api.RecordingOrb({running:true}));assert.equal(active.props.children[0].props.source,source);
  assert.equal(active.props.children[0].props.autoPlay,true);h.h.unmount();
 }
});
test('gift loop retains the exact interpolation and animation through unrelated React updates on Android; iOS keeps its existing host',()=>{
 for(const platform of ['android','ios']){
  const h=surpriseUI(platform,'embedded'),first=h.h.render(()=>h.api.SurpriseGiftbox({wobble:true}));
  const next=h.h.render(()=>h.api.SurpriseGiftbox({wobble:true}));assert.equal(h.loops(),1);
  assert.equal(first.props.style.transform[0].rotate,next.props.style.transform[0].rotate);
  assert.equal(next.type,platform==='android'?'StableHost':'AnimatedView');h.h.unmount();
 }
});

test('gift wobble stops when hidden and releases its native loop on unmount on both platforms',()=>{
 for(const platform of ['android','ios']){
  const h=surpriseUI(platform,'embedded');h.h.render(()=>h.api.SurpriseGiftbox({wobble:true}));assert.equal(h.loops(),1);
  h.h.render(()=>h.api.SurpriseGiftbox({wobble:false}));assert.equal(h.stops(),1);
  h.h.render(()=>h.api.SurpriseGiftbox({wobble:true}));assert.equal(h.loops(),2);
  h.h.unmount();assert.equal(h.stops(),2);
 }
});
