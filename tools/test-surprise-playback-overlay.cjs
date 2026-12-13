const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const jsx=(type,props)=>({type,props}),nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
const overlay=load('apps/mobile/src/components/burrow/surprise-playback-overlay.tsx',{
 'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Text:'Text',Pressable:'Button',View:'View',StyleSheet:{create:x=>x}},
 '@/components/ui/feedback-pressable':{Pressable:'Button'},
 '@expo/vector-icons':{Feather:'Icon'},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:59,bottom:34})},
 '@/components/ui/screen-overlay':{ScreenOverlay:'ScreenOverlay'},'./surprise-rain':{SurpriseRain:'Rain'},
 '@/lib/surprise-scene-picture':load('apps/mobile/src/lib/surprise-scene-picture.ts',{
  '@shopify/react-native-skia':{},'react-native':{},
  './surprise-canvas-context':{},'./surprise-collection-colors':{},'./surprise-collection-draw':{},
  './surprise-love-context':{},'./surprise-love-paths':{},'./surprise-seasonal-data':{},'./surprise-seasonal-vectors':{},
  './surprise-seasonal-draw':load('apps/mobile/src/lib/surprise-seasonal-draw.ts',{'./surprise-seasonal-data':{},'./surprise-seasonal-vectors':{}}),
  '@novame/domain':load('packages/domain/src/surprise-collection.ts'),
  './surprise-love-collection-draw':load('apps/mobile/src/lib/surprise-love-collection-draw.ts'),
 }),
});
test('new animation playback uses one opaque per-scene background, raw head and shared clock',()=>{
 let closed=0;
 for(const uri of [undefined,'draft-photo.jpg','received-photo.jpg']){
  const tree=overlay.SurprisePlaybackSurface({frame:'head_bedazzled',animationId:10,uri,playing:true,onClose:()=>closed++,children:jsx('Audio',{})});
  assert.equal(tree.props.style[1].backgroundColor,'#342044');assert.equal(tree.props.accessibilityViewIsModal,true);
  const rain=nodes(tree).find(n=>n.type==='Rain');assert.equal(rain.props.transparent,true);assert.equal(rain.props.uri,uri);
  assert.equal(nodes(tree).filter(n=>Array.isArray(n.props.style)&&n.props.style[1]?.backgroundColor).length,1);
  const close=nodes(tree).find(n=>n.props?.accessibilityLabel==='Close surprise');assert.equal(close.props.style[1].top,71);close.props.onPress();
 }
 assert.equal(closed,3);
});
test('preview is a full-window overlay with native close; Home receive surface keeps its prepared background while waiting for private media',()=>{
 const close=()=>{};
 const tree=overlay.SurprisePlaybackOverlay({visible:true,frame:'head_bedazzled',animationId:10,playing:true,onClose:close,allowImplicitDismiss:true});
 assert.equal(tree.type,'ScreenOverlay');assert.equal(tree.props.transparent,true);assert.equal(tree.props.visible,true);
 assert.equal(tree.props.statusBarTranslucent,true);assert.equal(tree.props.navigationBarTranslucent,true);assert.equal(tree.props.onRequestClose,close);
 const loading=overlay.SurprisePlaybackSurface({frame:'head_bedazzled',animationId:10,playing:false,showRain:false,onClose:close});
 assert.equal(nodes(loading).some(n=>n.type==='Rain'),false);assert.equal(loading.props.style[1].backgroundColor,'#342044');
 const loadingLove=overlay.SurprisePlaybackSurface({frame:'head_stealing_my_heart',animationId:41,playing:false,showRain:false,onClose:close});
 assert.equal(loadingLove.props.style[1].backgroundColor,'#233f40');
});

test('Window preparation keeps one concealed scene and exposes only its pending controls',()=>{
 const props={frame:'head_bedazzled',animationId:10,uri:'cached.webp',session:3,onClose(){},onReady(){},playing:true,children:jsx('Audio',{})};
 const waiting=overlay.SurprisePlaybackSurface({...props,concealed:true,pending:jsx('Cancel',{})});
 const visible=overlay.SurprisePlaybackSurface({...props,concealed:false});
 const scene=tree=>tree.props.children[0];
 assert.equal(waiting.props.style.backgroundColor,undefined);
 assert.equal(scene(waiting).props.style[2].opacity,0);assert.equal(scene(waiting).props.accessibilityElementsHidden,true);
 assert.equal(scene(visible).props.style[2],false);
 const rain=tree=>nodes(tree).find(node=>node.type==='Rain').props;
 assert.equal(rain(waiting).playing,false);
 assert.equal(rain(visible).playing,true);assert.equal(rain(waiting).uri,rain(visible).uri);assert.equal(rain(waiting).replay,rain(visible).replay);
 assert.ok(nodes(waiting).some(node=>node.type==='Cancel'));
 assert.ok(!nodes(waiting).some(node=>node.type==='Audio'||node.props.accessibilityLabel==='Close surprise'));
});

test('cold animation preview paints the selected scene color at the native overlay boundary',()=>{
 const collection=load('packages/domain/src/surprise-collection.ts').SURPRISE_COLLECTION;
 for(const animation of collection){
  const props={frame:animation.frame,animationId:animation.id,playing:true,onClose:()=>{}};
  const window=overlay.SurprisePlaybackOverlay({visible:true,...props});
  const surface=overlay.SurprisePlaybackSurface(props);
  assert.equal(window.props.backdropColor,surface.props.style[1].backgroundColor,animation.name);
 }
 for(const [animationId,openingColor] of [[54,'#fee8b6'],[55,'#dab4e7'],[56,'#7176bb'],[57,'#fd975a'],[58,'#ffc882']]){
  const window=overlay.SurprisePlaybackOverlay({visible:true,frame:'',animationId,playing:true,onClose:()=>{}});
  assert.equal(window.props.backdropColor,openingColor);
 }
});

test('all scenes omit names and preserve controls; only previews expose a backdrop close target',()=>{
 const collection=load('packages/domain/src/surprise-collection.ts').SURPRISE_COLLECTION;
 for(const animation of collection){for(const [uri,allowImplicitDismiss] of [['bundled-head.webp',true],['sender-head.webp',true],['received-head.webp',false]]){
  let closed=0;const controls=jsx('Controls',{});
  const props={frame:animation.frame,animationId:animation.id,uri,playing:true,onClose:()=>closed++,children:controls,allowImplicitDismiss};
  const tree=overlay.SurprisePlaybackSurface(props);
  assert.equal(nodes(tree).some(n=>n.type==='Text'),false,animation.name);
  assert.ok(nodes(tree).includes(controls));
  const rain=nodes(tree).find(n=>n.type==='Rain');assert.equal(rain.props.animationId,animation.id);assert.equal(rain.props.playing,true);
  const backdrop=nodes(tree).find(n=>n.props?.accessibilityLabel==='Close animation');
  assert.equal(!!backdrop,allowImplicitDismiss);
  backdrop?.props.onPress();
  overlay.SurprisePlaybackOverlay({visible:true,...props}).props.onRequestClose();
  assert.equal(closed,allowImplicitDismiss?2:0);
  nodes(tree).find(n=>n.props?.accessibilityLabel==='Close surprise').props.onPress();
  assert.equal(closed,allowImplicitDismiss?3:1);
 }}
});

test('catalog overlay has no separate color-only layer before its pre-recorded picture paints',()=>{
 const catalogFrame={animationId:41,picture:{first:true}};
 const props={frame:'head_stealing_my_heart',animationId:41,playing:true,onClose:()=>{},catalogFrame};
 assert.equal(overlay.SurprisePlaybackOverlay({visible:true,...props}).props.backdropColor,undefined);
 const surface=overlay.SurprisePlaybackSurface(props);
 assert.equal(surface.props.style[1].backgroundColor,'transparent');
 assert.equal(nodes(surface).find(node=>node.type==='Rain').props.catalogFrame,catalogFrame);
});

test('the memory cache shares in-flight preparation, keeps three recently used frames and discards late frames after memory and identity changes',async()=>{
 const {deferred}=require('./lifecycle-test-utils.cjs');
 let warning, reset, epoch=1, portrait=async()=>({}), records=0;
 const cache=load('apps/mobile/src/lib/surprise-catalog-first-frame.ts',{
  'react-native':{AppState:{addEventListener:(type,fn)=>{assert.equal(type,'memoryWarning');warning=fn;}}},
  '@novame/domain':load('packages/domain/src/surprise-collection.ts'),
  './prepared-surprise-bitmap':{prepareSurpriseBitmap:()=>portrait()},
  './surprise-seasonal-assets':{prepareSurpriseSeasonalArt:async()=>[]},
  './session-lifecycle':{sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>{reset=fn;}},
  './surprise-scene-picture':{createSurpriseSceneResources:()=>({}),surpriseSceneOpeningColor:()=>'#342044',
   recordSurpriseScenePicture:()=>({record:++records})},
 });
 const scene=(animationId,overrides={})=>({animationId,uri:'bundled',width:400,height:866,reduce:false,...overrides});
 const first=cache.prepareSurpriseCatalogFirstFrame(scene(10));
 assert.equal(cache.prepareSurpriseCatalogFirstFrame(scene(10)),first);
 const frame=await first;
 await cache.prepareSurpriseCatalogFirstFrame(scene(11));
 await cache.prepareSurpriseCatalogFirstFrame(scene(12));
 assert.equal(cache.getSurpriseCatalogFirstFrame(scene(10)),frame);
 await cache.prepareSurpriseCatalogFirstFrame(scene(13));
 assert.equal(records,4);
 assert.equal(cache.getSurpriseCatalogFirstFrame(scene(11)),undefined);
 for(const overrides of [{uri:'different'},{width:450},{height:900},{reduce:true}]){
  assert.equal(cache.getSurpriseCatalogFirstFrame(scene(10,overrides)),undefined);
 }
 for(const [id,invalidate] of [[14,warning],[15,()=>{epoch++;reset();}]]){
  const blocked=deferred();portrait=()=>blocked.promise;
  const pending=cache.prepareSurpriseCatalogFirstFrame(scene(id));
  invalidate();
  assert.equal(cache.getSurpriseCatalogFirstFrame(scene(10)),undefined);
  portrait=async()=>({});
  const fresh=cache.prepareSurpriseCatalogFirstFrame(scene(id));
  blocked.resolve({});
  await assert.rejects(pending,/preview_scope_changed/);
  assert.equal(cache.getSurpriseCatalogFirstFrame(scene(id)),await fresh);
 }
});
