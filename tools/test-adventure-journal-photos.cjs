const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash,randomUUID}=require('node:crypto');
const {load,hooks,flush,deferred}=require('./lifecycle-test-utils.cjs');
const jsx=(type,props)=>({type,props});
const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
const palettes=load('apps/mobile/src/lib/emotion-palettes.ts');

for (const adventure of [false, true]) test((adventure?'Adventure':'Update mood')+' opens without preselection and commits only the first tap',()=>{
  const h=hooks(),saved=[];
  const pickerModule=load('apps/mobile/src/components/burrow/mood-picker.tsx',{
    react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Text:'Text',View:'View',ScrollView:'Scroll',Pressable:'Press',useWindowDimensions:()=>({width:390,height:844}),StyleSheet:{create:s=>s}},
    'react-native-svg':{},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},
    './burrow-back-button':{BurrowBackButton:'Back'},'@/lib/emotion-palettes':palettes,
  });
  const mouth=name=>nodes(pickerModule.MoodFace({mood:palettes.emotionFor(name),size:34}))
    .find(node=>node.props.strokeWidth==='2.4').props.d;
  for(const name of ['Lazy','Tired','Bored','Unsure']) assert.equal(mouth(name),mouth('Worried'));
  assert.notEqual(mouth('Worried'),mouth('Happy'));
  const tree=nodes(h.render(()=>pickerModule.MoodPicker({adventure,initial:palettes.emotionFor('Happy'),onSave:m=>saved.push(m.name),onBack(){}})));
  const choices=tree.filter(n=>n.props.accessibilityRole==='button');
  assert.deepEqual(choices.map(n=>n.props.accessibilityLabel).sort(),Array.from(palettes.emotions,m=>m.name).sort());
  assert.deepEqual(choices.slice(0,4).map(n=>n.props.accessibilityLabel),['Happy','Hungry','Grateful','Grumpy']);
  assert.equal(choices[0].props.style[1].minHeight,84);
  const question=tree.find(n=>n.props.accessibilityRole==='header');
  assert.equal(Object.assign({},...question.props.style).fontSize,adventure?25:14);
  assert.ok(!tree.some(n=>n.props.accessibilityState?.selected || n.props.children==='✓'));
  assert.ok(tree.some(n=>n.props.children==='How are you feeling right now?'));
  assert.equal(tree.some(n=>n.props.children==='Update mood'),!adventure);
  tree.find(n=>n.props.accessibilityLabel==='Lazy').props.onPress();
  tree.find(n=>n.props.accessibilityLabel==='Hungry').props.onPress();
  assert.deepEqual(saved,['Lazy']);h.unmount();
});

for (const attach of [false,true]) test('guided journal keeps its mood and saves once '+(attach?'with the final photo':'without a photo'),async()=>{
  const sources=[],kept=[],released=[];const copying=deferred(),preparing=deferred();
  const h=hooks(),choices=[],jobs=[],warmed=[],qs=['activity','food','person','other','feeling'].map(kind=>({kind,title:kind,groups:[{title:kind,choices:[{itemId:kind}]}]}));
  const Screen=load('apps/mobile/app/(main)/reflect-guided.tsx',{
    '@/components/ui/tap-day-icon':{warmTapDayIcons:ids=>{warmed.push([...ids]);return new Promise(()=>{});}},
    react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Text:'Text',TextInput:'Input',Pressable:'Press',View:'View',ScrollView:'Scroll',FlatList:'List',Platform:{OS:'ios'},StyleSheet:{create:s=>s},Keyboard:{dismiss(){}}},
    '@/components/ui/android-compact-typography':{AndroidCompactText:'Text',AndroidCompactTextInput:'Input'},
    '@/components/ui/keyboard-dismiss-view':{KeyboardDismissView:'DismissView'},
    '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844,fontScale:1})},'@/lib/use-reflect-exit-guard':{useReflectExitGuard(){}},
    'expo-router':{useRouter:()=>({back(){}})},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:20,bottom:10})},
    '@novame/engine':{TAP_YOUR_DAY_QUESTIONS:qs,MAX_TAP_YOUR_DAY_SELECTIONS:30,TAP_YOUR_DAY_VERSION:'tap-your-day-v5'},
    '@/lib/custom-tap-items':{useCustomTapItems:()=>({items:[]})},'@/components/main/custom-tap-item-sheet':{},
    '@/lib/custom-tap-catalog':{customTapGroupsForQuestion:q=>q.groups},'@/lib/reflect-api':{},'@/lib/haptics':{haptics:{light(){}}},
    '@/components/main/reflect-celebration':{},'@/components/burrow/mood-picker':{MoodPicker:'Picker',MoodGradient:'Gradient'},
    '@/lib/emotion-palettes':palettes,'@/lib/emotion-jar':{useRoomMoods:()=>({}),chooseEmotion:n=>choices.push(n)},
    '@expo/vector-icons':{MaterialIcons:'Icon'},'@/components/burrow/adventure-entry':{AdventureRulesDialog:'Guide'},
    '@/lib/journal-photos':{pickJournalPhoto:async(source,onPicked)=>{
      sources.push(source);
      const [width,height]=source==='camera'?[900,1600]:[1800,1200];
      onPicked({uri:'raw:'+source,width,height});await preparing.promise;
      return {id:source,uri:'cache:'+source,width:width/2,height:height/2};
    },
      keepJournalPhoto:async draft=>{kept.push(draft.id);await copying.promise;},releaseJournalDraft:uri=>released.push(uri)},'@/components/ui/offset-card':{OffsetCard:'Submit'},'@/components/main/tap-your-day-item':{tapItemGridMetrics:()=>({cellWidth:40})},
    '@/components/main/reflect-shared':{RC:{},ReflectTopBar:'Back',ReflectStepButton:'Submit'},'@/lib/burrow-store':{useBurrowSnapshot:()=>({data:{partner:null}})},
    '@/lib/adventure-prefetch':{prefetchAdventureRewards(){}},'@/lib/use-adventure-team-prefetch':{useAdventureTeamPrefetch(){}},
    '@/components/layout/adaptive-app-frame':{getAdaptiveFrameMetrics:()=>({width:390})},
    '@/components/burrow/adventure-record-completion':{AdventureRecordCompletion:'Complete'},'@/lib/burrow-text-drafts':{readBurrowTextDraft:()=>null,keepBurrowTextDraft:()=>({key:'stable'})},
    '@/lib/session-lifecycle':{sessionEpoch:()=>1,sessionUserId:()=>'owner'},'@/lib/adventure-journal-jobs':{queueAdventureJournal:args=>{jobs.push(args);return 'job';}},
    '@/components/burrow/adventure-stage-transition':{AdventureStageTransition:'Transition'},'@/components/burrow/adventure-reveal':{AdventureReveal:'Reveal'},
  }).default;
  const render=()=>nodes(h.render(Screen));
  let tree=render();assert.deepEqual(warmed,[['activity','food','person']]);tree.find(n=>n.type==='Picker').props.onSave(palettes.emotionFor('Lazy'));
  tree=render();assert.deepEqual([...tree.find(n=>n.type==='List').props.data].map(g=>g.title),['activity','food','person','other']);
  tree.find(n=>n.type==='Submit').props.onPress();tree=render();
  tree.find(n=>n.type==='Back').props.onBack();tree=render();assert.ok(tree.some(n=>n.props.style?.backgroundColor==='#5e2c1c'));
  assert.equal(tree.some(n=>n.type==='Gradient'),false);
  tree.find(n=>n.type==='Submit').props.onPress();tree=render();assert.equal(jobs.length,0);
  assert.equal(tree.find(n=>n.type==='DismissView').props.children,undefined,'background dismiss target does not claim gestures inside the scroll view');
  assert.equal(tree.find(n=>n.type==='Scroll').props.keyboardShouldPersistTaps,'handled');
  tree.find(n=>n.type==='Input').props.onChangeText('Remember this.');
  tree=render();
  if(attach){
    const button=label=>tree.find(n=>n.props?.children?.some?.(c=>c?.props?.children===label));
    const remove=()=>tree.find(n=>n.props.accessibilityLabel==='Remove photo');
    function assertRatio(uri,ratio){
      const image=tree.find(n=>n.props.source?.uri===uri);
      assert.equal(image.props.resizeMode,'contain');
      const frame=tree.find(n=>n.props.pointerEvents==='box-none'&&n.props.children?.[0]?.props.children===image);
      assert.equal(Object.assign({},...frame.props.style).aspectRatio,ratio);
    }
    button('Take Photo').props.onPress();await flush();tree=render();
    assertRatio('raw:camera',9/16);
    preparing.resolve();await flush();tree=render();
    assertRatio('cache:camera',9/16);
    const preview=tree.find(n=>n.props.children?.props?.source?.uri==='cache:camera');
    assert.equal(preview.props.pointerEvents,'none');
    assert.ok(nodes(tree.find(n=>n.type==='Scroll')).includes(preview));
    const frame=tree.find(n=>Array.isArray(n.props.children)&&n.props.children.includes(preview));
    assert.equal(frame.props.pointerEvents,'box-none');assert.ok(frame.props.children.includes(remove()));
    remove().props.onPress();tree=render();assert.equal(remove(),undefined);
    await button('From Library').props.onPress();await flush();tree=render();
    assertRatio('cache:library',3/2);
    assert.ok(tree.some(n=>n.props.source?.uri==='cache:library'));assert.deepEqual(sources,['camera','library']);
    assert.ok(released.includes('cache:camera'));
  }
  const save=tree.find(n=>n.type==='Submit');assert.equal(save.props.disabled,false);save.props.onPress();save.props.onPress();
  if(attach){assert.deepEqual(kept,['library']);assert.equal(jobs.length,0);copying.resolve();}
  await flush();assert.equal(jobs[0].body,'Remember this.');assert.equal(jobs[0].journalPhotoId,attach?'library':undefined);assert.deepEqual(choices,['Lazy']);assert.equal(jobs.length,1);assert.equal(jobs[0].journalMood,'Lazy');assert.equal(jobs[0].selectedItems.length,0);
  assert.equal(render().find(n=>n.type==='Complete').props.jobId,'job');h.unmount();
});

test('picker supplies local dimensions immediately and returns the dimensions of the final JPEG',async()=>{
  const sizes=[],previews=[],compressed=deferred();
  const asset={uri:'library-photo',width:0,height:0};
  const {pickJournalPhoto}=load('apps/mobile/src/lib/journal-photos.ts',{
    'react-native':{Image:{getSize:async()=>({width:1200,height:2400})}},
    'expo-file-system/legacy':{EncodingType:{Base64:'base64'},getInfoAsync:async()=>({exists:true,size:80_000})},
    'expo-image-picker':{launchImageLibraryAsync:async()=>({assets:[asset]})},
    'expo-image-manipulator':{SaveFormat:{JPEG:'jpeg'},manipulateAsync:async(_,actions)=>{sizes.push(actions[0].resize.height);return compressed.promise;}},
    'expo-crypto':{randomUUID:()=> 'draft'},'./api':{},'./session-lifecycle':{},'@/shared/storage/artifacts':{},
    './burrow-room-photo-cache':{},'@/shared/storage/keys':{},'./storage':{},
  });
  const result=pickJournalPhoto('library',preview=>previews.push(preview));
  await flush();
  assert.deepEqual(sizes,[960]);
  assert.deepEqual({...previews[0]},{uri:'library-photo',width:1200,height:2400});
  compressed.resolve({uri:'prepared-photo',width:480,height:960});
  assert.deepEqual({...await result},{id:'draft',uri:'prepared-photo',width:480,height:960});
});

test('recipient stores and decodes before acknowledgment, recovers a lost receipt and reopens offline',async()=>{
  const disk=new Map(),keyStore=new Map(),owner=randomUUID(),id=randomUUID();
  const bytes='an immutable compressed photo',digest=createHash('sha256').update(bytes).digest('hex');
  let mode='corrupt',decode=true,ack=0,reads=0;
  const inputs={'react-native':{},'expo-file-system/legacy':{EncodingType:{Base64:'base64'},getInfoAsync:async u=>({exists:disk.has(u)}),
    makeDirectoryAsync:async()=>{},writeAsStringAsync:async(u,d)=>disk.set(u,d),moveAsync:async({from,to})=>{disk.set(to,disk.get(from));disk.delete(from);},
    deleteAsync:async u=>disk.delete(u)},'expo-image-picker':{},'expo-image-manipulator':{},
    'expo-crypto':{randomUUID,CryptoDigestAlgorithm:{SHA256:'sha256'},digestStringAsync:async(_,d)=>createHash('sha256').update(d).digest('hex')},
    './storage':{storage:{getString:k=>keyStore.get(k),set:(k,v)=>keyStore.set(k,v)}},'@/shared/storage/keys':{kJournalPhotoDevice:{name:'device'}},
    './session-lifecycle':{sessionEpoch:()=>1,sessionUserId:()=>owner},
    '@/shared/storage/artifacts':{BURROW_ROOM_PHOTO_DIRECTORY:'file:///room/',waitForRoomPhotoCleanup:async()=>{}},
    './burrow-room-photo-cache':{verifyPhotoFile:async()=>{if(!decode)throw Error('decode');}},
    './api':{apiClient:{post:async(_,body)=>{
      if(mode==='offline')throw Error('offline');
      if(body.action==='sync')return {send:[],receive:[id]};
      if(body.action==='read'){reads++;return {available:true,photo:mode==='corrupt'?'bad':bytes,digest};}
      assert.ok(disk.has('file:///room/journal/'+owner+'/'+id+'.jpg'));ack++;
      if(mode==='lost')throw Error('receipt lost');
    }}}};
  const start=()=>load('apps/mobile/src/lib/journal-photos.ts',inputs);
  let client=start();await assert.rejects(client.syncJournalPhotos(),/incomplete/);assert.equal(ack,0);
  mode='ok';decode=false;await assert.rejects(client.syncJournalPhotos(),/decode/);assert.equal(ack,0);
  decode=true;mode='lost';await assert.rejects(client.syncJournalPhotos(),/receipt lost/);assert.equal(ack,1);
  mode='ok';client=start();await client.syncJournalPhotos();assert.equal(ack,2);assert.equal(reads,3);
  mode='offline';assert.ok(await start().readJournalPhoto(owner,id));assert.equal(reads,3);
});

test('Android Update mood uses a single unboxed question across every gradient',()=>{
  const h=hooks();
  const {MoodPicker}=load('apps/mobile/src/components/burrow/mood-picker.tsx',{
    react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{Platform:{OS:'android'},Text:'Text',View:'View',ScrollView:'Scroll',StyleSheet:{create:s=>s}},
    'react-native-svg':{},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},
    '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844})},
    './burrow-back-button':{BurrowBackButton:'Back'},'@/lib/emotion-palettes':palettes,
  });
  const rgb=hex=>hex.slice(1).match(/../g).map(c=>parseInt(c,16));
  const light=channels=>channels.reduce((sum,c,i)=>sum+[.2126,.7152,.0722][i]*
    (c<=10?c/3294.6:((c/255+.055)/1.055)**2.4),.05);
  for(const initial of [...palettes.emotions,undefined]){
    const root=h.render(()=>MoodPicker({initial,onSave(){},onBack(){}}));
    const tree=nodes(root);
    const questions=tree.filter(n=>n.props.accessibilityRole==='header');
    assert.equal(questions.length,1);
    assert.equal(questions[0].props.children,'How are you feeling right now?');
    assert.ok(!tree.some(n=>n.props.children==='Update mood'));
    const style=Object.assign({},...questions[0].props.style);
    assert.equal(style.fontSize,20);
    assert.equal(style.backgroundColor,undefined);
    const header=root.props.children.find(n=>n?.type==='View');
    assert.equal([header.props.style].flat().some(s=>s?.backgroundColor),false);
    const [start,end]=(initial?.liquid??['#a68591','#716086']).map(rgb);
    for(const t of [0,.15,.3,.45,.6]){
      const ratio=light(start.map((v,i)=>v*(1-t)+end[i]*t))/light(rgb(style.color));
      assert.ok(Math.max(ratio,1/ratio)>=3,initial?.name);
    }
  }
  h.unmount();
});
