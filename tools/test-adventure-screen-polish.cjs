const {presentationImports}=require('./motion-test-utils.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks,flush,deferred}=require('./lifecycle-test-utils.cjs');
const model=load('apps/mobile/src/lib/adventure-screen-layout.ts');
const jsx=(type,props)=>({type,props});
const nodes=tree=>Array.isArray(tree)?tree.flatMap(nodes):tree&&typeof tree==='object'?[tree,...nodes(tree.props?.children)]:[];
test('responsive treasure keeps one image rect/baseline; reward and footer fit small/normal/tall screens',()=>{
  for(const [w,h] of [[320,520],[390,751],[430,827]]) {
    const l=model.adventureTreasureLayout(w,h),scale=l.chest.width/600;
    assert.ok(Math.abs(l.chest.top+589*scale-l.chestBottom)<.001);
    assert.equal(l.chestTarget.width,l.chestWidth);
    assert.ok(l.rewardTop+l.rewardSize<=l.chestTarget.top+1,'reward stays above open lid');
    assert.ok(l.chestBottom<h-l.buttonHeight-40,'space for note and Claim');
    assert.ok(l.chestTarget.left>=0);assert.ok(l.chestTarget.left+l.chestWidth<=w);
    const p=model.adventureProgressLayout(w,h+48,20,16);
    assert.ok(p.routeTop+p.routeHeight<p.statusTop);
    assert.ok(p.statusTop+p.statusHeight<p.footerTop);
  }
});
test('server-time countdown and ordinal suffixes; reward preserves the full source canvas',()=>{
  assert.equal(model.adventureCountdown(8472000),'2:21:12');assert.equal(model.adventureCountdown(-10),'0:00:00');
  for(const [n,text] of [[1,'1st '],[2,'2nd '],[3,'3rd '],[11,'11th '],[12,'12th '],[13,'13th '],[21,'21st ']])assert.equal(model.adventureOrdinal(n),text);
  assert.equal(model.adventureOrdinal(null),'');
  const r=model.adventureRewardArtLayout({width:600,height:600,bounds:[200,150,400,550]},120);
  assert.equal(r.height,120);assert.equal(r.top,0);assert.equal(r.left,0);
  assert.deepEqual(r,model.adventureRewardArtLayout({width:600,height:600,bounds:[0,0,600,600]},120));
  const wide=model.adventureRewardArtLayout({width:600,height:300,bounds:[200,100,400,200]},120);
  assert.equal(wide.width,120);assert.equal(wide.height,60);assert.equal(wide.top,30);
});
// Shared treasure/gift motion coverage: test-adventure-reward-motion.cjs.
function progressHarness({width=390,height=844,platform='ios',journal}={}) {
  const h=hooks();
  const {AdventureProgressScreen}=load('apps/mobile/src/components/burrow/adventure-progress-screen.tsx',{
    ...presentationImports(h),react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Platform:{OS:platform},View:'View',Text:'Text',Pressable:'Button',StyleSheet:{create:x=>x,absoluteFillObject:{}},useWindowDimensions:()=>({width,height})},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},
    './burrow-image':{Image:'Image'},'./burrow-back-button':{BurrowBackButton:'Back'},
    '@/lib/adventure-progress-assets':{ADVENTURE_PROGRESS_ART:{start:'start',current:'current',end:'end'}},
    '@/lib/adventure-screen-layout':model,'@/lib/adventure-trail':load('apps/mobile/src/lib/adventure-trail.ts'),
    './adventure-digging-route':{AdventureDiggingRoute:'DiggingRoute'},'expo-linear-gradient':{LinearGradient:'Gradient'},
    '@/lib/adventure-journal-jobs':{useAdventureJournalJob:()=>journal,retryAdventureJournalJob(){}},
    '@/lib/burrow-store':{burrowClock:()=>0},
  });
  return {h,screen:props=>nodes(h.render(()=>AdventureProgressScreen(props)))};
}
test('Android gives the route the saved text space, even with a retry prompt, and preserves iOS sizes',()=>{
  for(const [width,height] of [[320,568],[360,760],[390,844],[430,932],[412,1000]]){
    const render=(platform,journal)=>{
      const x=progressHarness({width,height,platform,journal});
      const tree=x.screen({data:{profile:{id:'me'},hasPlus:false,specialQuests:[],activeAdventure:{id:'a',started_at:'2026-10-12T00:00:00Z',ends_at:'2026-10-12T04:00:00Z'}},now:Date.parse('2026-10-12T02:00:00Z'),onHome(){}});
      const sizes=['Digging...','02:00:00','Until your bunny returns'].map(label=>tree.find(n=>n.props.children===label).props.style[1].fontSize);
      const scale=tree.find(n=>n.type==='DiggingRoute').props.scale;
      const retry=tree.find(n=>n.props.accessibilityLabel==='Retry syncing adventure record');
      x.h.unmount();
      return {sizes,scale,retry};
    };
    const ios=render('ios'),android=render('android'),error=render('android',{id:'record',error:true});
    const l=model.adventureProgressLayout(width,height,47,34,40,true);
    assert.deepEqual(ios.sizes,[Math.max(22,30*l.scale),Math.max(40,58*l.scale),Math.max(15,23*l.scale)]);
    assert.equal(ios.scale,model.adventureProgressLayout(width,height,47,34,64).routeScale);
    assert.ok(android.sizes.every((size,i)=>size<ios.sizes[i]));
    assert.equal(android.scale,l.routeScale);
    assert.equal(error.scale,android.scale);
    assert.ok(android.scale>=ios.scale && (android.scale>ios.scale || l.routeLeft<.001));
    assert.ok(l.routeLeft>=-.001 && l.routeTop>=l.headerTop+l.headerHeight);
    assert.ok(l.routeTop+l.routeHeight+10<l.statusTop);
    const retryBottom=height-error.retry.props.style[1].bottom;
    assert.ok(l.statusTop+l.statusHeight<retryBottom-24 && retryBottom<l.footerTop);
  }
});
test('progress uses the curved digging route and fixed Home button; no fabricated rewards or old video',()=>{
  const x=progressHarness(),home=[];
  const tree=x.screen({data:{profile:{id:'me'},hasPlus:true,specialQuests:[{questId:'adventures_completed',progress:4}],activeAdventure:{id:'a',started_at:'2026-10-12T00:00:00Z',ends_at:'2026-10-12T04:00:00Z'}},now:Date.parse('2026-10-12T02:00:00Z'),onHome:()=>home.push(true)});
  assert.ok(tree.some(n=>Array.isArray(n.props.children)&&n.props.children.join('')==='Your 5th adventure'));
  const route=tree.find(n=>n.type==='DiggingRoute');assert.equal(route.props.progress,.5);assert.equal(route.props.remaining,7200000);
  assert.ok(tree.some(n=>n.props.children==='02:00:00'));
  assert.equal(tree.some(n=>n.type==='Video'),false);
  assert.equal(tree[0].props.style.backgroundColor,'#360e02');
  assert.deepEqual([...tree.find(n=>n.type==='Gradient').props.colors],['#2C0D00','#360E02','#2C0D00']);
  tree.find(n=>n.type==='Back').props.onPress();assert.equal(home.length,1);x.h.unmount();
  const source=fs.readFileSync('apps/mobile/src/components/burrow/burrow-screen.tsx','utf8');assert.match(source,/completion.current\)return <AdventureStageTransition[^]*?<AdventureCompletionScreen/);
  assert.match(source,/adventure\?\.status==='in_progress'\)return <AdventureStageTransition[^]*?<AdventureProgressScreen/);
  assert.ok(!source.includes('ONBOARDING_FEATURES'));
});
test('ongoing keeps a dark background and uniformly scaled vector route on compact and tall phones, with no video or deleted image dependency',()=>{
  for(const [width,height] of [[320,568],[390,844],[430,932]]){
    const x=progressHarness({width,height});
    const tree=x.screen({data:{profile:{id:'me'},hasPlus:false,specialQuests:[],activeAdventure:{id:'a',started_at:'2026-10-12T00:00:00Z',ends_at:'2026-10-12T04:00:00Z'}},now:Date.parse('2026-10-12T02:00:00Z'),onHome(){}});
    assert.equal(tree[0].props.style.backgroundColor,'#360e02');
    assert.deepEqual([...tree.find(n=>n.type==='Gradient').props.colors],['#2C0D00','#360E02','#2C0D00']);
    assert.equal(tree.some(n=>n.type==='Video'),false);
    assert.ok(tree.find(n=>n.type==='DiggingRoute').props.scale>0);
    x.h.unmount();
  }
  assert.doesNotMatch(fs.readFileSync('apps/mobile/src/lib/adventure-progress-assets.ts','utf8'),/adventure-ongoing-bg|background:/);
});
