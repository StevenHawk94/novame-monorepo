const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
function guideHarness(shared=new Map(),initial='A'){
 let owner=initial,id=0,fail=false;const subscriptions=new Set();
 const storage={getString:k=>shared.get(k),set:(k,v)=>{if(fail)throw Error('disk');shared.set(k,v);},remove:k=>shared.delete(k)};
 const module=load('apps/mobile/src/lib/home-room-guide.ts',{
  react:{useSyncExternalStore:(_subscribe,read)=>read()},'expo-crypto':{randomUUID:()=>`token-${++id}`},'./storage':{storage},
  '../shared/storage/keys':{kHomeRoomGuide:{name:'guide'}},
  './session-lifecycle':{sessionUserId:()=>owner,subscribeSessionIdentity:fn=>subscriptions.add(fn)},
 });
 return{...module,shared,switch:(next,signOut=false)=>{if(signOut)shared.clear();owner=next;subscriptions.forEach(fn=>fn());},fail:()=>{fail=true;}};
}
test('only fresh onboarding arms a guide, synchronously before Home and without network/timers',()=>{
 const h=guideHarness();assert.equal(h.homeRoomGuideToken(),null,'an existing account/update must not infer eligibility from a missing key');
 h.armHomeRoomGuide();const token=h.homeRoomGuideToken();assert.ok(token);assert.equal(h.useHomeRoomGuide(),token);assert.equal(h.useHomeRoomGuide(false),null);
 assert.equal(guideHarness(h.shared).homeRoomGuideToken(),token,'kill/restart before dismissal keeps the first-Home guide');
 const source=fs.readFileSync('apps/mobile/src/lib/home-room-guide.ts','utf8');assert.doesNotMatch(source,/setTimeout|setInterval|fetch\(|apiClient|prepareHome|requestAnimationFrame/);
 const onboarding=fs.readFileSync('apps/mobile/app/(onboarding)/index.tsx','utf8'),finish=onboarding.slice(onboarding.indexOf('async function finish('));
 assert.ok(finish.indexOf('armHomeRoomGuide()')<finish.indexOf('await withDeadline(ensureSession()'));
 assert.match(finish,/if\(restoredExistingAccount.current\)\{[\s\S]*?clearHomeRoomGuide\(\)/);
});
test('one acknowledgement closes both room and tab immediately, persists, and duplicate finish cannot rearm it',()=>{
 const h=guideHarness();let updates=0;const stop=h.subscribeHomeRoomGuide(()=>updates++);h.armHomeRoomGuide();const token=h.homeRoomGuideToken();
 h.dismissHomeRoomGuide(token);assert.equal(h.homeRoomGuideToken(),null);assert.equal(updates,2);
 assert.equal(guideHarness(h.shared).homeRoomGuideToken(),null);h.armHomeRoomGuide();assert.equal(h.homeRoomGuideToken(),null);
 stop();h.clearHomeRoomGuide();assert.equal(updates,2);
});
test('anonymous handoff binds only its confirmed owner; stale dismissals cannot close another user’s guide',()=>{
 const h=guideHarness(new Map(),null);h.armHomeRoomGuide();const a=h.homeRoomGuideToken();h.switch('A');assert.equal(h.homeRoomGuideToken(),a);
 h.switch('B');assert.equal(h.homeRoomGuideToken(),null);h.dismissHomeRoomGuide(a);h.switch('A');assert.equal(h.homeRoomGuideToken(),a);
 h.switch(null,true);assert.equal(h.homeRoomGuideToken(),null);h.switch('B');h.armHomeRoomGuide();
 const b=h.homeRoomGuideToken();assert.notEqual(a,b);h.dismissHomeRoomGuide(a);assert.equal(h.homeRoomGuideToken(),b);
});
test('corrupt storage does not opt in an old user; failed acknowledgement storage cannot trap the active session',()=>{
 const h=guideHarness(new Map([['guide','{"pending":true}']]));assert.equal(h.homeRoomGuideToken(),null);
 h.armHomeRoomGuide();const token=h.homeRoomGuideToken();h.fail();h.dismissHomeRoomGuide(token);assert.equal(h.homeRoomGuideToken(),null);
});
const jsx=(type,props)=>({type,props}),nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
const native={View:'View',Text:'Text',Pressable:'Pressable',StyleSheet:{create:x=>x,absoluteFillObject:{position:'absolute',left:0,right:0,top:0,bottom:0}}};
function sceneHarness(){
 const h=hooks(),layout=load('apps/mobile/src/lib/burrow-home-layout.ts'),calls=[];
 const asset={source:1,width:500,height:500,bounds:[0,0,500,500]};
 const {HomeArtScene}=load('apps/mobile/src/components/burrow/home-art-scene.tsx',{
  ...require('./home-pull-test-mocks.cjs'),react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':native,
  '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844})},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34})},'expo-status-bar':{StatusBar:'StatusBar'},
  './burrow-back-button':{BackIcon:'Back'},'./coin-wallet':{CoinWallet:'Wallet'},'./burrow-image':{Image:'Image'},'./room-photo':{RoomPhoto:'Photo'},
  './update-badge':{UpdateBadge:'Badge',tabUpdateBadgeSize:()=>18},'./home-love-letter':{HomeLoveLetter:'Letter'},'./outfit-bunny':{OutfitBunny:'Bunny'},
  './room-photo-placeholder':{RoomPhotoPlaceholder:'Placeholder'},'./doll-photo-preview':{DollPhotoPreview:'Plushie'},'./window-artwork':{WindowArtwork:'Window'},
  '@/lib/use-burrow-environment':{useBurrowEnvironment:()=>({season:'autumn',period:'day'})},'@/lib/burrow-toy-photos':{toyPhotoFor:()=>null},
  '@/lib/burrow-doll-face':{framePhotoRect:()=>({})},'@/lib/burrow-home-layout':layout,
  '@/lib/bunny-idle-motion':load('apps/mobile/src/lib/bunny-idle-motion.ts',{'./bunny-rig.json':require('../apps/mobile/src/lib/bunny-rig.json'),'./bunny-motion.json':require('../apps/mobile/src/lib/bunny-motion.json')}),
  '@/lib/burrow-art-assets':{HOME_BACKGROUND_FLOOR:asset,HOME_WINDOW_LANDSCAPES:{autumn:{day:1}},burrowArtFor:()=>asset,burrowArtForItem:()=>asset},
 });
 const props={balance:0,slots:{},ownerId:'A',onMenu:()=>calls.push('menu'),onCarrots:()=>calls.push('coins'),onAffection:()=>calls.push('affection'),onAdventure:()=>calls.push('adventure'),onLetter:()=>calls.push('letter'),onBurrows:()=>calls.push('partner'),onSlot:s=>calls.push(s),onDismissRoomGuide:()=>calls.push('dismiss')};
 return{calls,render:extra=>nodes(h.render(()=>HomeArtScene({...props,...extra}))),h};
}
test('guide retains the same renderer types, keys, images and geometry; only the bunny active prop pauses its clock',()=>{
 const h=sceneHarness(),normal=h.render({roomGuide:false}),guided=h.render({roomGuide:true}),closed=h.render({roomGuide:false});
 const art=rows=>rows.filter(n=>['Image','Bunny','Plushie','Letter','Photo','Placeholder','Window'].includes(n.type));
 assert.equal(art(normal).length,art(guided).length);assert.equal(art(normal).length,art(closed).length);
 art(normal).forEach((node,i)=>{const next=art(guided)[i];assert.equal(next.type,node.type);assert.equal(next.key,node.key);
  assert.deepEqual({...next.props},node.type==='Bunny'?{...node.props,active:false}:{...node.props});assert.deepEqual(art(closed)[i].props,node.props);});
 const memoArt=rows=>['home-pull-room','home-pull-items'].flatMap(id=>art(nodes(rows.find(n=>n.props?.testID===id).props.children)));
 memoArt(normal).forEach((node,i)=>{if(node.type!=='Bunny'){assert.equal(memoArt(guided)[i],node,'only the bunny active prop may invalidate its own element');assert.equal(memoArt(closed)[i],node);}});
 const unchanged=h.render({roomGuide:false,balance:999});
 memoArt(closed).forEach((node,i)=>assert.equal(memoArt(unchanged)[i],node,'unrelated wallet changes still reuse exact memoized artwork'));
 const bunny=guided.find(n=>n.type==='Bunny');assert.equal(bunny.props.active,false);assert.equal(bunny.props.animated,true,'do not replace the native renderer with static images');
 assert.equal(closed.find(n=>n.type==='Bunny').props.active,true);
 assert.equal(guided.filter(n=>n.type==='Bunny').length,1);assert.equal(guided.filter(n=>n.type==='Plushie').length,1);
 const background=guided.find(n=>n.props?.testID==='home-pull-room'),foreground=guided.find(n=>n.props?.testID==='home-pull-items');
 const window=normal.find(n=>n.type==='Window');
 assert.ok(window);
 const highlighted=nodes(foreground.props.children).filter(n=>n.type==='Window');
 assert.equal(highlighted.length,1);assert.equal(highlighted[0],window);
 assert.ok(!nodes(background.props.children).some(n=>n.type==='Window'));
 assert.equal(background.props.style[1].left,foreground.props.style[1].left);assert.equal(background.props.style[1].bottom,foreground.props.style[1].bottom);
 assert.equal(background.props.style[2],foreground.props.style[2],'both use the same existing motion, not a second clock');
 assert.equal(foreground.props.pointerEvents,'none');assert.equal(foreground.props.style.at(-1).zIndex,31);
 assert.equal(closed.find(n=>n.props?.testID==='home-pull-items').props.pointerEvents,'box-none');h.h.unmount();
});
test('one tap only dismisses, copy is exactly two blocks, no extra visual effects; preview/partner rooms never show it',()=>{
 const h=sceneHarness(),rows=h.render({roomGuide:true,surpriseWindowScope:'A'}),cover=rows.find(n=>n.props?.accessibilityLabel?.startsWith('Explore Your Room.'));
 assert.equal(cover.props.style.backgroundColor,'rgba(0,0,0,0.8)');cover.props.onPress();assert.deepEqual(h.calls,['dismiss']);
 const room=h.render({roomGuide:false,surpriseWindowScope:'A'});
 room.find(n=>n.type==='SurpriseWindowHitTarget').props.onPress();
 assert.deepEqual(h.calls,['dismiss','window']);
 const copy=rows.filter(n=>n.type==='Text'&&n.props.children?.includes?.('your room'));
 assert.equal(copy.length,1);assert.equal(copy[0].props.children,'Tap things around your room to play, care, send love and more.');
 const card=rows.find(n=>n.type==='View'&&Array.isArray(n.props?.style)&&n.props.style[0]?.backgroundColor==='#FFF8EE');
 assert.ok(card);assert.equal(card.props.pointerEvents,'none');assert.equal(card.props.style[0].borderRadius,18);
 assert.equal(copy[0].props.style[0].color,'#4C341B');
 for(const extra of [{previewOnly:true},{partnerRoom:{name:'B',onBack(){},onGift(){},onSurprise(){}}}])assert.equal(h.render({roomGuide:true,...extra}).some(n=>n.props?.style?.backgroundColor==='rgba(0,0,0,0.8)'),false);
 const source=fs.readFileSync('apps/mobile/src/components/burrow/home-art-scene.tsx','utf8');assert.doesNotMatch(source,/FullWindowOverlay|Modal|ForeignObject|makeImageSnapshot/);
 h.h.unmount();
});
test('guide covers the existing Tab hairline without changing footer dimensions or normal styling',()=>{
 const source=fs.readFileSync('apps/mobile/src/components/main/bottom-tab-bar.tsx','utf8');
 assert.match(source,/borderTopColor: roomGuide \? 'transparent' : 'rgba\(90,74,50,0.12\)'/);
 assert.match(source,/top:-StyleSheet.hairlineWidth,backgroundColor:'rgba\(0,0,0,0.8\)'/);
 assert.match(source,/borderTopWidth: StyleSheet.hairlineWidth/);assert.match(source,/height: homeTabBarHeight\(width, insets.bottom\)/);
});
