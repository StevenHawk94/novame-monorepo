const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {load}=require('./lifecycle-test-utils.cjs');
const designFile='apps/mobile/src/lib/burrow-onboarding-design.ts';
const assets=Object.fromEntries([...fs.readFileSync(designFile,'utf8').matchAll(/require\('([^']+)'\)/g)].map(m=>[m[1],m[1]]));
const design=load(designFile,assets);
const jsx=(type,props)=>({type,props});
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
const style=x=>Object.assign({},...[x].flat(Infinity).filter(Boolean));
function render(width,height,top,bottom,step='decorate'){
  const {BurrowOnboardingPages}=load('apps/mobile/src/components/onboarding/burrow-onboarding-pages.tsx',{
    './onboarding-review':{OnboardingReview:'OnboardingReview',ONBOARDING_REVIEW_IMAGE_COUNT:5,ONBOARDING_REVIEW_CREAM:'#FBF8EF'},
    'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{...Object.fromEntries(['ActivityIndicator','KeyboardAvoidingView','Pressable','ScrollView','Text','TextInput','View'].map(k=>[k,k])),Platform:{OS:'ios'},StyleSheet:{create:x=>x,absoluteFill:{position:'absolute',top:0,left:0,right:0,bottom:0}},useWindowDimensions:()=>({width,height})},
    'expo-image':{Image:'Image'},'expo-status-bar':{StatusBar:'StatusBar'},'expo-linear-gradient':{LinearGradient:'Gradient'},
    'react-native-svg':{__esModule:true,default:'Svg',Path:'Path'},'@expo/vector-icons':{MaterialIcons:'Icon'},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top,bottom})},
    '@/components/paywall/burrow-paywall-page':{BurrowPaywallPage:'Paywall',PAYWALL_BENEFITS:Array(10)},'@/lib/burrow-onboarding-design':design,
    './choose-bunny-page':{ChooseBunnyPage:'ChooseBunnyPage'},
    './pairing-completion-page':{PairingCompletionPage:'PairingCompletionPage'},
    '@novame/domain':{PROFILE_NAME_MAX_LENGTH:11},
    '@/components/ui/feedback-pressable':{Pressable:'Pressable'},
    '@/lib/app-viewport':{useAppViewport:()=>({width,height})},
    './onboarding-pager':{OnboardingImage:'Art',OnboardingPage:'Page',OnboardingPager:'Pager'},
    './partner-pairing-ui':{PairingCodeSheet:'PairingCodeSheet',PairingConnectedPage:'PairingConnectedPage',PairingInviteCard:'PairingInviteCard'},
  });
  const actions=[];
  const tree=BurrowOnboardingPages({step,next:()=>actions.push('next'),saveDate:()=>actions.push('date'),dateInput:jsx('DateWheel',{value:'14/10/2024'}),validDate:true,firstName:'',pairCode:''});
  return {tree,actions,page:id=>nodes(tree).find(n=>n.type==='Page'&&n.props.id===id)};
}
const sizes=[[320,568,20,0],[375,667,20,0],[390,844,47,34],[430,932,59,34],[440,956,62,34]];
for(const [width,height,top,bottom] of sizes)test(`${width}×${height}: welcome aligns the circular logo, lettering and Start with the reference`,()=>{
 const h=render(width,height,top,bottom,'start'),page=h.page('start'),all=nodes(page);
 const feature=design.onboardingFeatureMetrics(width,height,top,bottom);
 const m=design.onboardingWelcomeMetrics(width,height,top,feature.footer);
 assert.equal(page.props.imageCount,2);
 const art=all.filter(n=>n.type==='Art');
 assert.match(art[0].props.source,/\/icon\.png$/);
 assert.equal(art[0].props.style.borderRadius,m.logoSize/2);
 assert.equal(art[0].props.style.width,art[0].props.style.height);
 const visibleWidth=art[1].props.style.width*1895/2048;
 assert.ok(Math.abs(visibleWidth-width*595/900)<.001);
 assert.equal(art[1].props.style.height,art[1].props.style.width*682/2048);
 assert.equal(art[1].props.style.top,-m.wordmarkCropTop);
 assert.ok(Math.abs(m.top-height*688/1950)<1);
 assert.equal(art[1].props.source,design.ONBOARDING_ART.wordmark);
 assert.equal(art[1].props.accessibilityLabel,'Burrow Couples');
 assert.deepEqual(all.filter(n=>n.type==='Text').map(n=>n.props.children),['Laugh and fall deeper in love every day.']);
 const startFooter=page.props.children[1],featureFooter=h.page('decorate').props.children[1];
 assert.equal(style(startFooter.props.style).paddingHorizontal,style(featureFooter.props.style).paddingHorizontal);
 assert.equal(style(startFooter.props.style).paddingBottom,Math.max(bottom+4,height*115/1950));
 assert.equal(startFooter.props.children.type,featureFooter.props.children[0].type);
 assert.equal(startFooter.props.children.props.welcome,true);
 startFooter.props.children.props.onPress();assert.deepEqual(h.actions,['next']);
 assert.equal(all.some(n=>n.props?.accessibilityLabel?.startsWith('Page ')),false,'welcome does not show a progress indicator');
});
for(const [width,height,top,bottom] of sizes)test(`${width}×${height}: seven complete illustrations and identical title/copy anchors above the footer`,()=>{
  const h=render(width,height,top,bottom),m=design.onboardingMetrics(width,height,top,bottom),f=design.onboardingFeatureMetrics(width,height,top,bottom);
  assert.ok(f.artTop>=top);
  assert.ok(f.artWidth<=width*.92+.001);
  assert.equal(f.artWidth,f.artHeight);
  assert.ok(f.titleTop>=f.artTop+f.artHeight+width*.1-.001);
  assert.ok(f.titleTop+f.title*1.2+f.copyGap+m.body*1.35*3+24<=height-f.footer+.001,'reserve space for the longest three-line description');
  assert.ok(f.title*11.193<=width-2*m.padding,'widest Inter ExtraBold title fits without page-specific autosizing');
  for(const feature of design.ONBOARDING_FEATURES){
    const page=h.page(feature.id),all=nodes(page),art=all.find(n=>n.type==='Art'),box=all.find(n=>n.props?.children===art);
    assert.equal(page.props.imageCount,1,'keep staged image readiness');
    assert.equal(art.props.source,feature.image);
    assert.equal(art.props.contentFit,'contain');
    assert.equal(box.props.style.width,f.artWidth);assert.equal(box.props.style.height,f.artHeight);
    assert.ok(!all.some(n=>n.type==='Svg'||(typeof n.type==='function'&&n.type.name==='Curve')),'no lower-edge masking of new artwork');
    const title=all.find(n=>n.type==='Text'&&n.props.children===feature.title),copy=all.find(n=>n.type==='Text'&&n.props.children===feature.description);
    assert.equal(style(title.props.style).fontSize,f.title);assert.equal(style(title.props.style).lineHeight,f.title*1.2);
    assert.equal(title.props.adjustsFontSizeToFit,undefined,'titles must not shrink to a different size on individual pages');
    const copyBox=all.find(n=>nodes(n.props?.children).includes(title)&&n.type==='View'&&style(n.props.style).paddingBottom===24);
    assert.ok(copyBox);
    assert.ok(Math.abs(f.artTop+box.props.style.height+style(copyBox.props.style).marginTop-f.titleTop)<1e-9);
    assert.equal(style(copy.props.style).marginTop,f.copyGap);
    assert.equal(style(copy.props.style).fontSize,m.body);
    assert.equal(all.find(n=>n.props?.accessibilityLabel===`Page ${design.ONBOARDING_FEATURES.indexOf(feature)+1} of 7`).props.children.length,7);
  }
  assert.equal(nodes(h.tree).find(n=>n.type==='StatusBar').props.style,'dark','cream area remains legible for status-bar icons');
});
test('Surprise precedes bunny selection, both invite paths lead to review, and the anniversary wheel lives in settings',()=>{
 const flow=Array.from(design.ONBOARDING_FLOW);
 assert.deepEqual(flow.slice(8),['starter','self-info','profile-photo','intro-surprise','choose-bunny','pairing','pairing-success','review','paywall','plans']);
 assert.equal(render(320,568,20,0).page('relationship-date'),undefined);
 assert.match(fs.readFileSync('apps/mobile/src/components/me/anniversary-setting.tsx','utf8'),/<OnboardingDateWheel value=\{value\} onChange=\{setValue\}/);
});
test('updated feature assets all retain their 800×800 canvas and reference copy',async()=>{
  const {sharp}=require('../apps/mobile/plugins/branding-assets.cjs');
  for(const feature of design.ONBOARDING_FEATURES){
    const source=require('node:path').resolve('apps/mobile/src/lib',feature.image);
    const meta=await sharp(source).metadata();assert.equal(meta.width,800);assert.equal(meta.height,800);
  }
  assert.deepEqual(Array.from(design.ONBOARDING_FEATURES,f=>f.id),['decorate','toy','doodle','surprise','moods','affection','games']);
  assert.equal(design.ONBOARDING_FEATURES.find(f=>f.id==='surprise').title,'Make Their Day');
  assert.equal(design.ONBOARDING_FEATURES.find(f=>f.id==='moods').title,'Sync Your Mood');
});

function starterFixture(saved=null,imports={}) {
  const {hooks}=require('./lifecycle-test-utils.cjs'),h=hooks();
  const art={source:1,width:512,height:768,bounds:[80,200,450,700]};
  const steps=load('apps/mobile/src/components/onboarding/starter-experience.tsx',{
    react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{StyleSheet:{create:v=>v},View:'View',Text:'Text'},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},'react-native-reanimated':{useReducedMotion:()=>false},
    '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844})},'@/lib/metro-asset-uri':{},'@/lib/async-lifecycle':{},
    'expo-crypto':{randomUUID:()=>'key'},'@/components/ui/feedback-pressable':{Pressable:'Press'},
    '@/lib/onboarding-plushies':{onboardingPlushies:[{id:'toy',option:'Sporty Guy',title:'Title',copy:'Copy'}]},
    '@/lib/generated/shop-product-art':{SHOP_PRODUCT_ART:{toy:art}},
    '@/lib/onboarding':{queueGuestStarter(){}},
    '@/lib/onboarding-gifts':{readStarter:()=>saved,writeStarter:(_owner,gift)=>{saved=gift;}},
    '@/lib/session-lifecycle':{sessionUserId:()=>'A'},'@/lib/burrow-room-photo-cache':{keepRoomPhotoPreview:async()=>{}},
    '@/lib/plushie-appearance':{PLUSHIE_SKIN_TONES:[],useLivePlushieCostume:()=>undefined,usePlushieAppearance:a=>a,usePlushieSkinTone:()=>null},
    '../burrow/optional-localized-toy':{localizedToyModule:()=>({LocalizedToy:'WarpedToy'})},
    '../burrow/doll-photo-preview':{DollPhotoPreview:'EmptyToy'},'../burrow/interactive-doll':{InteractiveDoll:'FallbackToy'},
    '../burrow/room-photo':{pickRoomPhoto:async()=>({uri:'photo'}),renderPhotoAdjustment:async()=>({uri:'crop'})},
    '../burrow/plushie-photo-cropper':{PlushiePhotoCropper:'Cropper'},'./burrow-onboarding-pages':{OnboardingButton:'Button'},
    '@/lib/burrow-onboarding-design':design,'../burrow/surprise-composer-ui':{SurpriseGiftbox:'Gift'},
    '../main/reflect-celebration':{ReflectCelebration:'Confetti'},'../burrow/surprise-room-screen':{OnboardingSurpriseComposer:'Composer'},'../burrow/starter-gift-preview':{StarterGiftPreview:'Preview'},...imports
  });
  let continued=0;
  const props={owner:'A',identity:async()=>'A',done(){continued++;}};
  return {saved:()=>saved,continued:()=>continued,render:()=>h.render(()=>steps.StarterExperience(props)),intro:()=>h.render(()=>steps.IntroSurprise(props))};
}
test('all eight starter options use a two-line photo prompt without a subtitle',()=>{
  const {onboardingPlushies}=load('apps/mobile/src/lib/onboarding-plushies.ts');
  assert.equal(onboardingPlushies.length,8);
  for(const item of onboardingPlushies){
    const first=item.option.endsWith('Guy')?'Add his photo to make him':'Add her photo to make her';
    assert.equal(item.title,first+'\na plushie in the little world.');
    assert.equal(item.copy,undefined);
  }
});
test('only a newly saved face celebrates; restored faces use the same local warp and daily hearts',async()=>{
  const f=starterFixture(),choice=f.render();choice.props.footer.props.onPress();
  const edit=f.render(),buttons=nodes(edit.props.footer);
  assert.ok(buttons.find(n=>n.props.label==='Skip for Now').props.yellow);
  buttons.find(n=>n.props.label==='Add Photo').props.onPress();await new Promise(setImmediate);
  const crop=nodes(f.render().props.children).find(n=>n.type==='Cropper');
  await crop.props.onConfirm({});
  const ready=f.render(),doll=nodes(ready.props.children).find(n=>n.type==='WarpedToy');
  const stage=tree=>tree.props.children[0];
  assert.equal(stage(edit).type,stage(ready).type);
  assert.deepEqual(stage(edit).props.style,stage(ready).props.style);
  const portrait=tree=>nodes(stage(tree)).find(n=>n.type==='EmptyToy');
  assert.ok(portrait(edit));assert.equal(portrait(edit).props.photo,undefined);
  assert.equal(portrait(ready).props.photo,doll.props.photo);
  assert.deepEqual(portrait(edit).props.artStyle,portrait(ready).props.artStyle);
  assert.equal(ready.props.children[1].props.accessibilityElementsHidden,true);
  assert.equal(edit.props.alternateHeading.title,ready.props.title);
  assert.equal(edit.props.copy,undefined);
  assert.equal(edit.props.children[2].props.children,'Choose skin tone.');
  assert.equal(ready.props.title,'Your plushie is ready!');
  assert.equal(ready.props.copy,undefined);
  assert.equal(ready.props.children[1].props.style[1].display,'none');
  assert.equal(ready.props.children[2].props.children,'Try to touch your plushie');
  assert.equal(ready.props.children[2].props.style.fontFamily,'Inter_400Regular');
  stage(ready).props.onTouchStart();
  const playing=f.render();
  assert.equal(portrait(playing),undefined);assert.ok(nodes(stage(playing)).some(n=>n.type==='WarpedToy'));
  assert.equal(ready.props.celebrate,true);assert.equal(doll.props.heartMode,'daily');
  const restored=starterFixture({toyId:'toy',photo:doll.props.photo}).render();
  assert.equal(restored.props.celebrate,false);
  const skip=starterFixture();skip.render().props.footer.props.onPress();
  nodes(skip.render().props.footer).find(n=>n.props.label==='Skip for Now').props.onPress();
  assert.equal(skip.continued(),1);assert.equal(skip.saved().toyId,'toy');
  assert.equal(skip.saved().photo,undefined);assert.equal(skip.saved().photoKey,undefined);
  const resumed=starterFixture(skip.saved()).render();
  assert.ok(nodes(resumed.props.footer).some(n=>n.props.label==='Add Photo'));
  assert.ok(nodes(resumed.props.children).some(n=>n.type==='EmptyToy'));
});
test('Surprise invitation presents the sample gift and opens the composer only via the creation button',()=>{
  const f=starterFixture(),invite=f.intro();
  const [screen,preview]=invite.props.children;
  assert.equal(screen.props.profileHeader,true);
  assert.equal(screen.props.children.props.accessibilityLabel,'Preview surprise');
  assert.equal(preview.props.requested,false);
  const buttons=nodes(screen.props.footer);
  assert.ok(buttons.find(n=>n.props.label==='Skip for Now').props.yellow);
  buttons.find(n=>n.props.label==='Make a Surprise').props.onPress();
  assert.equal(f.intro().type,'Composer');
});

test('the invitation reveals and closes the same staged player and keeps its caption',()=>{
  const f=starterFixture(),initial=f.intro(),[screen,preview]=initial.props.children;
  assert.equal(nodes(screen.props.children).find(n=>n.type==='Text').props.children,'Tap to see');
  screen.props.children.props.onPress();
  const playing=f.intro().props.children[1];assert.equal(playing.type,preview.type);assert.equal(playing.props.requested,true);
  playing.props.onClose();assert.equal(f.intro().props.children[1].props.requested,false);
});

test('the staged Iced Coffee player paints while paused, starts on tap, and returns to frame zero on close',async()=>{
  const {hooks,clock}=require('./lifecycle-test-utils.cjs');
  const h=hooks(),time=clock();let closed=0,requested=false;
  const sample=require('../apps/mobile/assets/surprise-studio/starter-iced-coffee.json');
  const image=Buffer.from(sample.webp,'base64');
  const {sharp}=require('../apps/mobile/plugins/branding-assets.cjs');
  const {data,info}=await sharp(image).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height],[444,596]);
  assert.equal(data[3],0,'the player can composite the sample on the animation');
  assert.equal(data[(375*info.width+220)*4+3],255,'the stock face fills the Iced Coffee opening');
  const {StarterGiftPreview}=load('apps/mobile/src/components/burrow/starter-gift-preview.tsx',{
    react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{View:'View',StyleSheet:{absoluteFill:{}},
      AppState:{currentState:'active',addEventListener:()=>({remove(){}})},BackHandler:{addEventListener:()=>({remove(){}})}},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47})},'@react-navigation/native':{useIsFocused:()=>true},
    '@/components/ui/feedback-pressable':{Pressable:'Press',Alert:{alert(){}}},
    './studio-player':{StudioPlayer:'Player'},
    '../../../assets/surprise-studio/starter-iced-coffee.json':sample,
    '../../../assets/surprise-studio/captions.json':[{id:'MISS-01',text:'Love'}]
  },time.globals);
  const render=()=>h.render(()=>StarterGiftPreview({requested,onClose:()=>{requested=false;closed++;}}));
  assert.equal(render().props.pointerEvents,'none');
  requested=true;assert.equal(render().props.pointerEvents,'none','an early tap is retained until a complete first frame');
  const player=tree=>nodes(tree).find(n=>n.type==='Player');
  const staged=render();assert.equal(player(staged).props.warmup,true);assert.equal(player(staged).props.photo,sample.webp);
  player(staged).props.onReady();let tree=render();assert.equal(tree.props.pointerEvents,'auto');assert.equal(player(tree).props.warmup,false);
  nodes(tree).find(n=>n.props.accessibilityLabel==='Close gift preview').props.onPress();
  tree=render();assert.equal(tree.props.pointerEvents,'none');assert.equal(player(tree).props.warmup,true);
  requested=true;assert.equal(player(render()).props.warmup,false);assert.equal(closed,1);h.unmount();
});
