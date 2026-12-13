const {presentationImports}=require('./motion-test-utils.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { load, hooks, flush, deferred } = require('./lifecycle-test-utils.cjs');
const jsx = (type, props) => ({ type, props });
const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];
// Save/Start sequencing, retry, restart and account isolation now run in the
// durable worker; behavioral coverage lives in test-adventure-instant-flow.cjs.
test('waiting UI has no Logs and retains completed-open; Write Freely does not import keyword matching', () => {
  const src = fs.readFileSync('apps/mobile/src/components/burrow/burrow-screen.tsx', 'utf8');
  assert.doesNotMatch(src, /Adventure Logs|trail!\.logs|logCard/);
  assert.match(src, /completion.current\)return <AdventureStageTransition[^]*?<AdventureCompletionScreen/);
  assert.match(src, /adventure\?\.status==='in_progress'\)return <AdventureStageTransition[^]*?<AdventureProgressScreen/);
  const text = fs.readFileSync('apps/mobile/src/components/burrow/adventure-journal-screen.tsx', 'utf8');
  assert.doesNotMatch(text, /matchItems|itemRuleContext|MatchedItemsReviewSheet/);
  assert.match(text, /maxLength=\{5000\}/); assert.match(text, /keepBurrowTextDraft/);
  const proposal = require('../docs/tap-your-day-icon-proposal.json');
  assert.equal(proposal.appliedToApp, true); assert.equal(proposal.physicalDeletionApproved, false);
});

test('only the log branch replaces the entry route with the mood picker',()=>{
  const parent=fs.readFileSync('apps/mobile/src/components/burrow/burrow-screen.tsx','utf8');
  assert.match(parent,/const adventureEntry=section==='adventure'&&adventureEntryStatus.kind==='log'/);
  assert.match(parent,/if\(adventureEntry\)return <Redirect href="\/\(main\)\/reflect-guided"/);
  assert.doesNotMatch(parent,/<AdventureEntry|onTap=.*reflect-guided/);
  assert.match(parent,/if\(adventureLogged\)return <AdventureReady/);
});

test('adventure rules dismiss without advancing, reopen only for an unseen account',()=>{
  const values=new Map(); let owner='a';
  function mount(){
    const h=hooks();
    const {AdventureRulesDialog}=load('apps/mobile/src/components/burrow/adventure-entry.tsx',{
      react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
      'react-native':{View:'View',Image:'Image',Pressable:'Button',Text:'Text',ScrollView:'Scroll',StyleSheet:{create:x=>x}},
      '@/components/ui/screen-overlay':{ScreenOverlay:'Overlay'},
      '@/shared/storage/keys':{kAdventureRulesSeen:{name:'seen'}},'@/lib/session-lifecycle':{sessionUserId:()=>owner},
      '@/lib/storage':{storage:{getString:k=>values.get(k),set:(k,v)=>values.set(k,v)}},
      '../../../assets/burrow-webp/adventure-page/chest-box.webp':'chest',
    });
    return ()=>h.render(AdventureRulesDialog);
  }
  const first=mount();
  const action=nodes(first()).find(n=>n.props.accessibilityRole==='button');
  assert.equal(action.props.children.props.children,'Recap Your Day');
  action.props.onPress();
  assert.equal(first(),null);assert.equal(mount()(),null);
  owner='b';assert.equal(mount()().type,'Overlay');
});
test('Tap Your Day uses the solid Adventure background inside the existing native input transition',()=>{
 const tap=fs.readFileSync('apps/mobile/app/(main)/reflect-guided.tsx','utf8');
 assert.match(tap,/<MoodPicker adventure/);
 assert.doesNotMatch(tap,/ExpoImage|BURROW_BACKGROUNDS|#925735/);
 const options=load('apps/mobile/src/lib/main-navigation-options.ts',{'react-native':{Platform:{OS:'ios'}},
  './page-edge-gesture':load('apps/mobile/src/lib/page-edge-gesture.ts'),
  './burrow-surface':load('apps/mobile/src/lib/burrow-surface.ts'),
 });
 assert.equal(options.MAIN_ADVENTURE_INPUT_OPTIONS.contentStyle.backgroundColor,'#5e2c1c');
});

function journalHarness(platform,paired=false,initial={}){
  const h=hooks(),calls=[],writes=[],request=deferred();let epoch=1;
  const {AdventureJournalScreen}=load('apps/mobile/src/components/burrow/adventure-journal-screen.tsx',{
    ...presentationImports(h),
    react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{ActivityIndicator:'Spinner',Keyboard:{dismiss(){}},KeyboardAvoidingView:'KeyboardView',Platform:{OS:platform},
      Pressable:'Button',ScrollView:'Scroll',Text:'Text',TextInput:'Input',View:'View',StyleSheet:{create:x=>x,absoluteFill:{}}},
    'expo-image':{Image:'Image'},'expo-router':{useRouter:()=>({back(){}}),useLocalSearchParams:()=>({})},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34})},
    'expo-crypto':{randomUUID:()=> 'receipt'},
    '@/lib/adventure-journal-jobs':{queueAdventureJournal:args=>{calls.push(args);return 'job';}},
    '@/lib/burrow-store':{useBurrowSnapshot:()=>({data:{partner:paired?{id:'partner'}:null}})},
    '@/lib/adventure-prefetch':{prefetchAdventureRewards(){}},
    '@/lib/burrow-text-drafts':{readBurrowTextDraft:()=>({body:JSON.stringify(initial)}),
      keepBurrowTextDraft:(...args)=>{writes.push(args);return {key:'durable-key'};},removeBurrowTextDraft(){}},
    '@/lib/session-lifecycle':{sessionEpoch:()=>epoch,sessionUserId:()=> 'me'},
    '@/lib/burrow-art-assets':{BURROW_BACKGROUNDS:{common:'basic-bg',adventureFinish:'old-art'}},
    '@/lib/use-reflect-exit-guard':{useReflectExitGuard(){}},
    '@/lib/reflect-settlement-outbox':{releaseReflectSettlement(){}},
    './adventure-record-completion':{AdventureRecordCompletion:'Ready'},'./burrow-back-button':{BurrowBackButton:'Back'},
  });
  return {render:()=>h.render(AdventureJournalScreen),calls,writes,request,unmount:h.unmount,changeAccount:()=>epoch++};
}
for(const platform of ['ios','android'])test(`${platform}: Write Freely uses solid soil and gold Save, auto-focuses and preserves draft privacy`,async()=>{
  const h=journalHarness(platform,true,{body:'Kept words',shared:false});
  let tree=h.render();
  assert.equal(nodes(tree).filter(n=>n.type==='Image').length,0,'no old background artwork covers the solid requested color');
  assert.ok(nodes(tree).some(n=>n.type==='View'&&n.props.style?.backgroundColor==='#5e2c1c'));
  assert.equal(nodes(tree).find(n=>n.type==='KeyboardView').props.behavior,platform==='ios'?'padding':'height');
  let input=nodes(tree).find(n=>n.type==='Input');assert.equal(input.props.autoFocus,true);assert.equal(input.props.value,'');
  assert.equal(input.props.maxLength,5000);assert.equal(input.props.multiline,true);
  assert.equal(nodes(tree).some(n=>/Your private day|Share this day|Nothing is shared/.test(n.props?.children)),false);
  input.props.onChangeText('My updated day');tree=h.render();
  assert.equal(h.writes.length,0,'unsaved text remains in memory');
  const save=nodes(tree).find(n=>n.type==='Button');assert.equal(save.props.style[0].backgroundColor,'#FFC13D');save.props.onPress();save.props.onPress();
  assert.equal(h.calls.length,1);assert.equal(h.calls[0].body,'My updated day');
  assert.equal(JSON.parse(h.writes.at(-1)[2]).body,'My updated day');
  assert.equal(h.calls[0].shareToPartner,false,'removing display copy must not override a private draft');
  assert.equal(nodes(h.render()).find(n=>n.type==='Ready').props.jobId,'job');h.unmount();
});
test('Tap Your Day uses the same brown surface across selection and note phases',()=>{
  const source=fs.readFileSync('apps/mobile/app/(main)/reflect-guided.tsx','utf8');
  assert.match(source,/backgroundColor: ADVENTURE_LOG_BACKGROUND/);
  assert.doesNotMatch(source,/ExpoImage|BURROW_BACKGROUNDS|styles.scrim/);
  assert.match(source,/phase === 'steps'/);assert.match(source,/phase === 'note'/);
});

test('Write Freely removes sharing copy without changing paired or private draft sharing',()=>{
 for(const paired of [false,true])for(const shared of [false,true]){
  const h=journalHarness('ios',paired,{body:'My day',shared});
  nodes(h.render()).find(n=>n.type==='Input').props.onChangeText('My day');const tree=h.render();
  assert.equal(nodes(tree).some(n=>n.type==='Text'&&String(n.props.children).includes('Your partner can see this entry')),false);
  nodes(tree).find(n=>n.type==='Button').props.onPress();
  assert.equal(h.calls[0].shareToPartner,paired&&shared);h.unmount();
 }
});

test('Tap Your Day note page has no sharing row and preserves existing draft privacy',()=>{
  const source=fs.readFileSync('apps/mobile/app/(main)/reflect-guided.tsx','utf8');
  assert.doesNotMatch(source,/Your partner can see your selected items/);
  assert.doesNotMatch(source,/RecordSharing|record-sharing|setShareToPartner|Share this day|Your private day|<Switch/);
  assert.match(source,/styles.count[^]*?Add Photo[^]*?Remove photo[^]*?Take Photo[^]*?From Library/);
  assert.doesNotMatch(source,/Items You Selected/);
  assert.match(source,/const shareToPartner = restored.shared;/);
  assert.match(source,/shared: value.shared !== false/);
  assert.match(source,/shareToPartner: !!burrow\?\.partner && shareToPartner/,
    'removing the control must not turn an existing private draft into a shared journal');
  assert.match(source,/<ReflectStepButton label="Save"/);
  assert.equal(fs.existsSync('apps/mobile/src/components/burrow/record-sharing.tsx'),false,
    'unused sharing control is removed');
});
