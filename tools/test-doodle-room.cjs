const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {load,deferred,clock}=require('./lifecycle-test-utils.cjs');

const domain=load('packages/domain/src/doodle.ts');
const profile={id:'drawing-user'};
const other={id:'drawing-partner'};
const pair='f'.repeat(32);
const scope={owner:profile.id,partner:other.id,pair};
const stroke={brush:0,width:4,color:'#ff5588',seed:123,points:[[10,10,0],[1000,1100,65],[2100,2200,140]]};
const drawing={version:1,strokes:[stroke]};
const note={id:'first-doodle',unread:true,direction:'received',sentAt:'2026-11-18T01:00:00Z',hasPhoto:false};
const quote={price:0,plus:false,localDate:'2026-11-18',liveAvailable:true};
const editorDraft={id:'submitted-draft',strokes:[stroke],redo:[],aspect:500,template:'pink',photoId:null,
  mode:'doodle',startedAt:0,replayDuration:60_000,ended:false};

test('Doodle validates the complete bounded versioned timeline and all 13 brush IDs',()=>{
  assert.equal(domain.DOODLE_BRUSH_NAMES.length,13);
  assert.equal(new Set(domain.DOODLE_BRUSH_NAMES).size,13);
  for(let brush=0;brush<13;brush++)assert.equal(domain.isDoodle({version:1,strokes:[{...stroke,brush}]}),true);
  for(const options of [
    {brush:13},{brush:-1},{width:25},{seed:NaN},{color:['#ff5588']},{points:[]},
    {points:[[4097,0,0]]},{points:[[0,0,20],[0,0,19]]},{points:[[0,0,181000]]},
    {points:Array.from({length:6001},()=>[1,2,0])},
  ])assert.equal(domain.isDoodle({version:1,strokes:[{...stroke,...options}]}),false);
  assert.equal(domain.isDoodle({version:2,strokes:[stroke]}),false);
});

test('Highlighter is a compatible Free tool in V2 and V3, never a paid brush or eraser',()=>{
  const glow={...stroke,glow:true};
  assert.equal(domain.isDoodle({...drawing,strokes:[glow]}),false);
  assert.equal(domain.isDoodleV2(domain.makeDoodleDrawing('doodle',500,'#fff8ea',[glow])),true);
  for(const mode of ['drawing','replay']){
    const work=domain.makeDoodleDrawingV3(mode,500,'#fff8ea',[glow]);
    assert.equal(domain.isDoodleV3(work,false),true);
    for(const invalid of [{glow:false},{erase:true},{brush:1}]){
      assert.equal(domain.isDoodleV3({...work,strokes:[{...work.strokes[0],...invalid}]}),false);
    }
  }
});

test('Replay delivery retains the static prefix and highlighter in the immutable Storage object',async()=>{
  const {writeDoodleV3}=load('apps/api/src/lib/doodle-v3.mjs',{
    'node:crypto':require('node:crypto'),'@novame/domain':domain,'@/lib/burrow-photo.mjs':{},
  },{Buffer});
  const drawing=domain.makeDoodleDrawingV3('replay',500,'#fff8ea',[{...stroke,motif:'snow',highlight:true},{...stroke,seed:234,glow:true}],1);
  const calls=[];
  let saved;
  const db={
    rpc:async(name,args)=>{
      calls.push({name,args});
      if(name==='stage_burrow_doodle_v3')return {data:{path:'immutable-work'}};
      return {data:args.p_commit===false?{allowed:true}:{id:note.id}};
    },
    storage:{from:()=>({upload:async(path,bytes)=>{
      assert.equal(path,'immutable-work');
      saved=JSON.parse(bytes.toString());
      return {error:null};
    }})},
  };
  await writeDoodleV3(db,scope.owner,{action:'send',pair:scope.pair,partner:scope.partner,id:note.id,drawing,photo:null},async photo=>photo);
  assert.equal(saved.drawing.staticPrefix,1);
  assert.equal(saved.drawing.strokes[0].motif,'snow');
  assert.ok(saved.drawing.strokes[0].points.every(point=>point[2]===0));
  assert.equal(saved.drawing.strokes[1].points.at(-1)[2],140);
  assert.equal(saved.drawing.strokes[1].glow,true);
  assert.equal(saved.drawing.strokes[0].highlight,true);
  assert.equal(new Set(calls.map(call=>call.args.p_digest)).size,1);
  assert.equal(calls[0].args.p_duration,140);
  assert.equal(calls[0].args.p_has_plus_brush,false);
});

test('Real Time persists finished highlighter strokes for the partner',()=>{
  const {writeDoodleTogether}=load('apps/api/src/lib/doodle-v3.mjs',{
    'node:crypto':require('node:crypto'),'@novame/domain':domain,'@/lib/burrow-photo.mjs':{photoUUID:()=>true},
  },{Buffer});
  const board=domain.makeDoodleDrawingV3('drawing',500,'#fff8ea',[{...stroke,glow:true}]);
  const db={rpc:(name,args)=>({name,args})};
  const result=writeDoodleTogether(db,scope.owner,{action:'together_finish',seat:'seat',id:note.id,pair,strokes:board.strokes});
  assert.equal(result.name,'doodle_together_command_v1');
  assert.equal(result.args.p_value[0].glow,true);
  assert.deepEqual(result.args.p_value[0].points.map(point=>point[2]).slice(),board.strokes[0].points.map(point=>point[2]).slice());
});

test('Draw, Highlighter and Erase share artwork and color grid, with Candy Pop first and the four seasonal brushes next and badges on paid brushes',()=>{
  const assetDir=path.join('apps/mobile/assets/burrow-webp','doodle room');
  const artwork=fs.readdirSync(assetDir).filter(name=>/^\d{2}-.+\.webp$/.test(name)).sort();
  const jsx=(type,props)=>({type,props});
  const nodes=value=>Array.isArray(value)?value.flatMap(nodes):value?.props?[value,...nodes(value.props.children)]:[];
  const {DoodleBrushes,DoodleBrushTools,DoodleModePicker,DoodleSheet,DOODLE_BROWN}=load('apps/mobile/src/components/burrow/doodle-room-controls.tsx',{
    'react-native-svg':{default:'Svg',Path:'Path'},'./doodle-icon-paths.json':require('../apps/mobile/src/components/burrow/doodle-icon-paths.json'),
    'react':{},'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native-gesture-handler':{},'react-native-reanimated':{},
    'react-native':{View:'View',Text:'Text',ScrollView:'ScrollView',StyleSheet:{create:styles=>styles}},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,right:0,bottom:0,left:0})},
    '@expo/vector-icons':{MaterialCommunityIcons:'Icon'},'@novame/domain':domain,
    '@/components/ui/feedback-pressable':{Pressable:'Pressable'},
    './burrow-image':{Image:'Image'},'./shop-item-price':{ShopPlusBadge:'ShopPlusBadge'},
    ...Object.fromEntries(artwork.map(name=>[`../../../assets/burrow-webp/doodle room/${name}`,name])),
  });
  const memberBrushes=nodes(DoodleBrushes({brush:0,color:'#b92d5c',hasPlus:true}));
  assert.ok(!memberBrushes.some(n=>n.type==='ShopPlusBadge'||n.props.accessibilityLabel?.endsWith(', Plus')));
  assert.ok(memberBrushes.some(n=>n.props.accessibilityLabel==='Gingerbread Candy'));
  for(const hasPlus of [false,true]){
    const modes=nodes(DoodleModePicker({selected:'replay',hasPlus,quote:{plus:hasPlus,replayMillis:hasPlus?300000:11000}}));
    assert.ok(modes.some(n=>n.type==='Text' && n.props.children==='Let them see the love in every stroke.'));
    assert.equal(modes.filter(n=>n.type==='ShopPlusBadge').length,hasPlus?0:1);
  }
  const header=nodes(DoodleSheet({title:'Doodle mode',center:true,centerTitle:true})).find(n=>n.props.accessibilityRole==='header');
  const titleStyle=Object.assign({},...header.props.style);
  assert.equal(titleStyle.textAlign,'center');
  assert.equal(titleStyle.fontWeight,'700');
  assert.equal(artwork.length,17);
  for(const [selected,tool] of ['draw','highlight','erase'].entries()){
    let tapped;
    const elements=nodes(DoodleBrushes({brush:0,color:'#b92d5c',hasPlus:false,onBrush(){},onColor(){}}));
    const images=elements.filter(node=>node.type==='Image');
    assert.deepEqual(images.map(node=>node.props.source),[artwork[0],...artwork.slice(13),...artwork.slice(1,13).filter(name=>!['04','05','06','10'].includes(name.slice(0,2)))]);
    assert.equal(elements.filter(node=>node.props.accessibilityLabel?.startsWith('Brush color ')).length,84);
    const tabs=nodes(DoodleBrushTools({width:6,tool,onTool(value){tapped=value;},onWidth(){}})).filter(node=>node.props.role==='tab');
    assert.deepEqual(tabs.map(node=>node.props.label),['Draw','Highlighter','Erase']);
    assert.deepEqual(tabs.map(node=>node.props.selected),tabs.map((_,index)=>index===selected));
    tabs[1].props.onPress();
    assert.equal(tapped,'highlight');
    assert.equal(elements.filter(node=>node.props.accessibilityLabel?.startsWith('Brush color '))[33].props.accessibilityLabel,'Brush color #fffb40');
    const cards=elements.filter(node=>['First Snow','Candy Pop'].includes(node.props.accessibilityLabel)||node.props.accessibilityLabel?.endsWith(', Plus'));
    assert.equal(cards.length,13);
    assert.deepEqual(cards.slice(0,5).map(card=>card.props.accessibilityLabel),['Candy Pop','First Snow','Gingerbread Candy, Plus','Pine Forest, Plus','Santa Claus, Plus']);
    const active=Object.assign({},...cards[0].props.style),idle=Object.assign({},...cards[1].props.style);
    assert.equal(active.borderColor,'#ffbf43');
    assert.notEqual(idle.borderColor,active.borderColor);
    assert.equal(active.backgroundColor,idle.backgroundColor);
    assert.equal(active.borderWidth+active.padding,idle.borderWidth+idle.padding);
    assert.equal(nodes(cards[0]).find(n=>n.type==='Text').props.style.color,DOODLE_BROWN);
    assert.equal(cards[0].props.accessibilityState.selected,true);
    assert.equal(nodes(cards[0]).filter(node=>node.type==='Text').map(node=>node.props.children).at(-1),'Candy Pop');
    assert.equal(nodes(cards[0]).filter(node=>node.type==='ShopPlusBadge').length,0);
    assert.equal(nodes(cards[1]).filter(node=>node.type==='ShopPlusBadge').length,0);
    for(const card of cards.filter(c=>c.props.accessibilityLabel.endsWith(', Plus'))){
      const badge=nodes(card).find(node=>node.type==='ShopPlusBadge');
      assert.equal(badge.props.compact,true);
    }
  }
});

test('Brush size follows movement on the UI thread and commits once on release or tap',()=>{
  const artwork=fs.readdirSync(path.join('apps/mobile/assets/burrow-webp','doodle room')).filter(name=>/^\d{2}-.+\.webp$/.test(name));
  const jsx=(type,props)=>({type,props});
  const gesture={shouldCancelWhenOutside:()=>gesture,onTouchesDown:callback=>(gesture.down=callback,gesture),
    onTouchesMove:callback=>(gesture.move=callback,gesture),onTouchesUp:callback=>(gesture.up=callback,gesture),
    onFinalize:callback=>(gesture.finalize=callback,gesture)};
  const manager={begin(){},activate(){},end(){gesture.finalize();}};
  const touch=x=>({changedTouches:[{id:1,x}]});
  const {DoodleBrushTools}=load('apps/mobile/src/components/burrow/doodle-room-controls.tsx',{
    'react-native-svg':{default:'Svg',Path:'Path'},'./doodle-icon-paths.json':require('../apps/mobile/src/components/burrow/doodle-icon-paths.json'),
    'react':{useEffect:fn=>fn(),useMemo:fn=>fn()},'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{View:'View',Text:'Text',ScrollView:'ScrollView',StyleSheet:{create:styles=>styles}},
    'react-native-safe-area-context':{},'@expo/vector-icons':{},'@novame/domain':domain,
    'react-native-gesture-handler':{Gesture:{Manual:()=>gesture},GestureDetector:'Detector'},
    'react-native-reanimated':{default:{View:'AnimatedView'},__esModule:true,useSharedValue:value=>({value}),useAnimatedStyle:fn=>fn,runOnJS:fn=>fn},
    '@/components/ui/feedback-pressable':{},'./burrow-image':{},'./shop-item-price':{},
    ...Object.fromEntries(artwork.map(name=>[`../../../assets/burrow-webp/doodle room/${name}`,name])),
  });
  const widths=[];
  const row=DoodleBrushTools({tool:'draw',width:6,onWidth:width=>widths.push(width)});
  const slider=row.props.children[1];
  const view=slider.type(slider.props).props.children.props;
  assert.equal(view.accessibilityValue.min,0);
  assert.equal(view.accessibilityValue.max,22);
  assert.equal(view.accessibilityValue.now,4);
  view.onLayout({nativeEvent:{layout:{width:218}}});
  const getFill=view.children.props.children[0].props.style[1];
  gesture.down(touch(9),manager);
  for(let x=9;x<=209;x++)gesture.move(touch(x));
  assert.equal(getFill().width,200);
  assert.deepEqual(widths,[]);
  gesture.up(touch(209),manager);
  assert.deepEqual(widths,[24]);
  gesture.down(touch(9),manager);
  gesture.finalize();
  assert.equal(getFill().width,200);
  gesture.down(touch(109),manager);
  gesture.up(touch(109),manager);
  assert.deepEqual(widths,[24,13]);
  view.onAccessibilityAction({nativeEvent:{actionName:'increment'}});
  assert.deepEqual(widths,[24,13,7]);
});

function draftHarness(values=new Map(),owner=()=>profile.id){
  return load('apps/mobile/src/lib/doodle-draft.ts',{
    './session-lifecycle':{sessionUserId:owner},
    './storage':{storage:{set:(key,value)=>values.set(key,value),getString:key=>values.get(key),remove:key=>values.delete(key)}},
    '@novame/domain':domain,'@/shared/storage':{kDoodleFinished:{keyFor:(id,pair)=>'finished:'+id+':'+pair},kDoodlePen:{keyFor:id=>'pen:'+id},kDoodleDraft:{keyFor:id=>'draft:'+id},kDoodleDraftPhoto:{keyFor:id=>'draft-photo:'+id}},
  });
}

function hooksHarness(){
  const hooks=[];
  const effects=[];
  let scheduled=[];
  let index=0;
  const slot=initial=>{
    const key=index++;
    if(!(key in hooks))hooks[key]=typeof initial==='function'?initial():initial;
    return key;
  };
  const react={
      useState:initial=>{
        const key=slot(initial);
        return [hooks[key],value=>{hooks[key]=typeof value==='function'?value(hooks[key]):value;}];
      },
      useCallback:(callback,deps)=>{
        const key=slot(()=>({callback,deps}));
        if(deps.some((value,i)=>value!==hooks[key].deps[i]))hooks[key]={callback,deps};
        return hooks[key].callback;
      },
      useMemo:(make,deps)=>{
        const key=slot(()=>({value:make(),deps}));
        if(deps.some((value,i)=>value!==hooks[key].deps[i]))hooks[key]={value:make(),deps};
        return hooks[key].value;
      },
      useEffect:(effect,deps)=>{
        const key=slot(null);
        if(!effects[key]||deps.some((value,i)=>value!==effects[key].deps[i]))scheduled.push(()=>{
          effects[key]?.cleanup?.();
          effects[key]={deps,cleanup:effect()};
        });
      },
      useRef:value=>hooks[slot({current:value})],
      useSyncExternalStore:(_,read)=>read(),
  };
  return {react,render(Component){
    index=0;
    scheduled=[];
    const result=Component();
    for(const effect of scheduled)effect();
    return result;
  },dispose(){for(const effect of effects)effect?.cleanup?.();}};
}

const inactiveTogether={completeOpening(){},captureStrokes(){return [];},selected:false,session:null,peerInk:{strokes:[],snapshot:null},exit(){},finish(){}};
function editorHarness({drafts=draftHarness(),savePrivateDoodle,editorScope=null,history=null,readHistory=()=>history,
  subscribeDoodleSettlement=()=>()=>{},pendingDoodle=()=>null,fetchDoodleHistory=async()=>{},cachedDoodle=()=>null,sendDoodle=async()=>{},together=inactiveTogether,
  photoSize={width:360,height:720},onPhotoActions=()=>{},layoutOnMount=true,safeArea={top:0,right:0,bottom:0,left:0},globals,onAppStateChange}={}){
  const hooks=hooksHarness();
  const timerHooks=hooksHarness();
  let activeHooks=hooks;
  let visitsBack=0;
  let uuids=0;
  const jsx=(type,props,key)=>({type,props,key});
  const nodes=value=>Array.isArray(value)?value.flatMap(nodes):value?.props?[value,...nodes(value.props.children)]:[];
  const {DoodleRoomScreen}=load('apps/mobile/src/components/burrow/doodle-room-screen.tsx',{
    'react':{...hooks.react,useState:initial=>activeHooks.react.useState(initial),
      useEffect:(effect,deps)=>activeHooks.react.useEffect(effect,deps)},
    'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{View:'View',Text:'Text',StyleSheet:{create:styles=>styles},BackHandler:{addEventListener:()=>({remove(){}})},
      AppState:{addEventListener:(_,listener)=>onAppStateChange(listener)}},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>safeArea},
    'expo-router':{router:{back(){visitsBack++;}},useLocalSearchParams:()=>({})},'@expo/vector-icons':{},
    'expo-crypto':{randomUUID:()=>`${Math.random()}-${++uuids}`},'expo-status-bar':{StatusBar:'StatusBar'},
    'expo-image-manipulator':{manipulateAsync:async(_,actions)=>{onPhotoActions(actions);return {base64:'/9j/2Q=='}},SaveFormat:{JPEG:'jpeg'}},
    'expo-image-picker':{launchImageLibraryAsync:async()=>({canceled:false,assets:[{uri:'file:///photo.jpg',...photoSize}]})},
    '@novame/domain':domain,'@/components/ui/feedback-pressable':{Pressable:'Pressable'},
    '@/lib/app-viewport':{useAppViewport:()=>({width:360,height:780})},
    '@/lib/burrow-store':{useBurrowSelector:select=>select({data:{}})},
    '@/lib/partner-pairing':{requirePartner:()=>false},'@/lib/insufficient-coins':{},'@/lib/ui-idle':{afterUiSettles:()=>()=>{}},
    '@/lib/doodle-cloud':{useDoodleBackup(){}},
    '@/lib/doodle-together':{useDoodleTogether:()=>together},
    '@/components/ui/user-avatar':{UserAvatar:'Avatar'},
    '@/lib/doodle-draft':drafts,
    '@/lib/session-lifecycle':{sessionUserId:()=>profile.id},
    '@/lib/doodle-room':{useDoodleScope:()=>editorScope,useDoodleHistory:readHistory,pendingDoodle,subscribeDoodleSettlement,
      fetchDoodleHistory,cachedDoodle,sendDoodle,savePrivateDoodle},
    './doodle-canvas':{DoodleCanvas:'Canvas'},
    './doodle-clock':{DoodleClock:'Clock'},
    './doodle-background-art':{DoodleBackgroundArt:'Background'},
    './doodle-backgrounds':{DEFAULT_DOODLE_TEMPLATE:'pink',DOODLE_TEMPLATE_ASPECT:.5,prepareDoodleBackground:async()=>'/9j/2Q==',
      doodleBackgroundBase:{pink:'#ff9dbf'},doodleBackgrounds:[{id:'pink',label:'Pink gradient'}]},
    './doodle-work-view':{DoodleBoard:'Board',DoodlePlayback:'Playback',useDoodleActive:()=>true,fitDoodle:(width,height)=>({width,height})},
    './doodle-room-controls':{DoodleIcon:'Icon',DoodleButton:'Button',DoodleSheet:'Sheet',DoodleModePicker:'ModePicker',DoodleBrushes:'Brushes',DoodleBrushTools:'BrushTools'},
  },globals);
  const room=DoodleRoomScreen();
  function render(){
    return hooks.render(()=>nodes(room.type(room.props)));
  }
  const find=(type,predicate=()=>true)=>render().find(node=>node.type===type&&predicate(node.props));
  const control=(label,type='Icon')=>find(type,props=>props.label===label)?.props;
  function press(label,type){
    const button=control(label,type);
    assert.ok(button&&!button.disabled,label+' is available');
    return button.onPress();
  }
  if(layoutOnMount)render().find(node=>node.props.onLayout).props.onLayout({nativeEvent:{layout:{width:360,height:720}}});
  const findTimer=()=>render().find(node=>typeof node.props.onExpired==='function');
  function runDeadline(){
    const timer=findTimer();
    activeHooks=timerHooks;
    try{return timerHooks.render(()=>timer.type(timer.props));}
    finally{activeHooks=hooks;}
  }
  const confirmationRows=()=>Array.from(nodes(find('Sheet',p=>p.title.startsWith('Send this doodle'))?.props.children))
    .filter(node=>node.type).map(node=>node.props.label??node.type);
  return {find,control,press,confirmationRows,canvas:()=>find('Canvas',p=>!!p.editor),board:()=>find('Board').props,findTimer,runDeadline,
    get visitsBack(){return visitsBack;},dispose(){timerHooks.dispose();hooks.dispose();}};
}

test('Doodle Room mounts the full viewport and selected template before native layout',()=>{
  const room=editorHarness({layoutOnMount:false});
  assert.equal(room.board().width,360);
  assert.equal(room.board().height,780);
  assert.equal(room.board().template,'pink');
  assert.ok(room.canvas());
  room.dispose();
});

test('first entry leaves the picker off the drawing surface; reopening reuses its bundled thumbnails',()=>{
  const room=editorHarness();
  assert.equal(room.canvas().props.active,true);
  assert.equal(room.find('Background'),undefined);
  room.press('Photos and backgrounds');
  assert.equal(room.find('Background').props.thumbnail,true);
  const picker=()=>room.find('Sheet',p=>p.title==='Background & Photos').props;
  assert.equal(picker().visible,true);
  picker().onClose();
  assert.equal(picker().visible,false);
  assert.equal(room.canvas().props.active,true);
  room.press('Photos and backgrounds');
  assert.equal(picker().visible,true);
  room.dispose();
});

test('each bundled Doodle thumbnail reproduces its full-size centered template',async()=>{
  const {sharp}=require('../apps/mobile/plugins/branding-assets.cjs');
  const directory='apps/mobile/assets/burrow-webp/doodle-backgrounds';
  for(const id of ['pink','violet','glow','rainbow']){
    const full=sharp(path.join(directory,id+'.webp'));
    const {width,height}=await full.metadata();
    assert.deepEqual([width,height],[900,1950]);
    const thumbnail=sharp(path.join(directory,id+'-thumb.webp'));
    const expected=await full.resize(180).removeAlpha().raw().toBuffer();
    const {data,info}=await thumbnail.removeAlpha().raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height],[180,390]);
    // WebP shrink-on-load can round channels differently from resizing the original raster.
    const meanError=data.reduce((sum,value,i)=>sum+Math.abs(value-expected[i]),0)/data.length;
    assert.ok(meanError<0.5,id+' thumbnail matches the board');
  }
});

test('Highlighter keeps brush, size and color independent and restores them for the same author',()=>{
  const drafts=draftHarness(), history={quote:{...quote,plus:true},items:[]};
  const h=editorHarness({drafts,history});
  assert.equal(h.canvas().props.editor.color,'#fffb40');
  h.press('Brush');
  const tools=()=>h.find('Sheet',p=>p.title==='Brush').props.beforeScroll.props;
  tools().onTool('highlight');
  tools().onWidth(17);
  h.find('Brushes').props.onBrush('pine');
  h.find('Brushes').props.onColor('#0061fd');
  assert.equal(tools().tool,'highlight');
  assert.equal(h.canvas().props.editor.brush,4);
  assert.equal(h.canvas().props.editor.motif,'pine');
  tools().onTool('erase');
  h.find('Brushes').props.onBrush(8);
  assert.equal(tools().tool,'erase');
  tools().onTool('highlight');
  h.dispose();
  const again=editorHarness({drafts,history});
  const ink=again.canvas().props.editor;
  assert.deepEqual([ink.glow,ink.brush,ink.color,ink.width],[true,8,'#0061fd',17]);
  again.dispose();
});

test('New backgrounds fit the width before JPEG encoding without cropping wide photos',async()=>{
  for(const [width,height] of [[1080,3200],[401,1000],[360,720],[3024,4032],[4032,3024]]){
    let actions;
    const editor=editorHarness({photoSize:{width,height},onPhotoActions:value=>actions=value});
    editor.press('Photos and backgrounds');
    editor.press('Choose from photos','Button');
    await new Promise(resolve=>setImmediate(resolve));
    const tall=height>2*width;
    assert.equal(editor.board().coverPreview,tall);
    assert.equal(actions.length,tall?2:1);
    if(tall)assert.deepEqual({...actions[0].crop},{originX:0,originY:Math.floor((height-2*width)/2),width,height:2*width});
    const size=actions.at(-1).resize;
    const encodedHeight=size.height??Math.round(size.width*height/width);
    assert.ok(size.width/encodedHeight>=.5);
    assert.ok(Math.max(size.width,encodedHeight)<=720);
    editor.dispose();
  }
});

test('Clear canvas confirms before clearing the active drawing, preserves its photo, and drops redo and stale strokes',async()=>{
  const editor=editorHarness();
  assert.equal(editor.control('Clear canvas').disabled,true);
  editor.press('Photos and backgrounds');
  editor.press('Choose from photos','Button');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(editor.board().photo,'file:///photo.jpg');
  editor.canvas().props.editor.onStroke(stroke);
  editor.canvas().props.editor.onStroke({...stroke,seed:456});
  editor.press('Undo');
  const drawing=editor.canvas();
  editor.press('Clear canvas');
  assert.equal(editor.find('Sheet',props=>props.title==='Clear canvas?').props.center,true);
  assert.equal(editor.canvas().props.active,false);
  editor.press('Cancel','Button');
  assert.equal(editor.canvas().key,drawing.key);
  assert.equal(editor.canvas().props.strokes.length,1);
  assert.equal(editor.control('Redo').disabled,false);
  editor.press('Clear canvas');
  editor.press('Clear canvas','Button');
  drawing.props.editor.onStroke(stroke);
  assert.notEqual(editor.canvas().key,drawing.key);
  assert.equal(editor.canvas().props.strokes.length,0);
  assert.equal(editor.board().photo,'file:///photo.jpg');
  assert.equal(editor.control('Undo').disabled,true);
  assert.equal(editor.control('Redo').disabled,true);
  assert.ok(editor.control('History'));
  editor.canvas().props.editor.onStroke(stroke);
  assert.equal(editor.canvas().props.strokes.length,1);
});

test('Clearing strokes during Live Message preserves the mode, background, and original timer',()=>{
  const editor=editorHarness();
  const startedAt=Date.now()-1000;
  editor.press('Doodle mode');
  editor.find('ModePicker').props.onSelect('replay');
  editor.find('ModePicker').props.onStart();
  editor.canvas().props.editor.onFirstStroke(startedAt);
  editor.canvas().props.editor.onStroke(stroke);
  editor.press('Clear canvas');
  editor.press('Clear canvas','Button');
  assert.equal(editor.canvas().props.strokes.length,0);
  assert.equal(editor.canvas().props.live,true);
  assert.equal(editor.canvas().props.editor.liveStartedAt,startedAt);
  assert.equal(editor.board().template,'pink');
});

test('Confirm freezes Live Message across a restart and resumes both the countdown and pen timeline on dismissal',async()=>{
  for(const mode of ['replay','legacy-live']){
    const time=clock(100_000), drafts=draftHarness();
    const now=()=>time.globals.Date.now();
    const original=now()-6_200;
    drafts.writeDoodleDraft(profile.id,{...editorDraft,mode,startedAt:original});
    let saved,foreground;
    const globals=time.globals;
    const open=()=>editorHarness({drafts,globals,savePrivateDoodle:work=>{saved=work;},
      onAppStateChange:fn=>{foreground=fn;return {remove(){foreground=null;}};}});
    let editor=open();
    const confirm=()=>editor.find('Pressable',p=>p.accessibilityLabel==='Confirm').props.onPress();
    const timer=()=>editor.findTimer().props;
    const initial=timer();
    assert.equal(editor.runDeadline(),null);
    const queuedForeground=foreground;
    confirm();
    assert.equal(editor.runDeadline(),null);
    assert.equal(time.timers.size,0);
    assert.equal(foreground,null);
    time.advance(180_000);
    queuedForeground('active');
    assert.equal(editor.runDeadline(),null);
    assert.equal(timer().confirmElapsedMs,6_200);
    assert.equal(editor.canvas().props.active,false);
    editor.dispose();
    editor=open();
    const confirmation=editor.find('Sheet',p=>p.title==='Send this doodle to your partner?');
    assert.ok(confirmation);
    assert.deepEqual(editor.confirmationRows(),['Send','Save Only']);
    assert.equal(timer().confirmElapsedMs,6_200);
    const previousCanvas=editor.canvas().key;
    confirmation.props.onClose();
    assert.notEqual(editor.canvas().key,previousCanvas);
    assert.equal(editor.canvas().props.active,true);
    assert.equal(timer().startedAt,now()-6_200);
    assert.equal(editor.canvas().props.editor.liveStartedAt,timer().startedAt);
    initial.onExpired(original);
    time.advance(800);
    assert.equal(editor.runDeadline(),null);
    assert.equal(timer().duration-(now()-timer().startedAt),53_000);
    confirm();
    time.advance(90_000);
    editor.find('Sheet',p=>p.title.startsWith('Send this doodle')).props.onClose();
    assert.equal(timer().startedAt,now()-7_000);
    const nextTime=now()-editor.canvas().props.editor.liveStartedAt;
    editor.canvas().props.editor.onStroke({...stroke,points:[[50,50,nextTime]]});
    confirm();
    time.advance(150_000);
    editor.press('Save Only','Button');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(saved.drawing.strokes.at(-1).points.at(-1)[2],7_000);
    assert.equal(drafts.readDoodleDraft(profile.id),null);
    editor.dispose();
  }
});

test('Live Message starts from local state while the paired allowance loads and adopts its recording limit',async()=>{
  let history=null;
  const initial=deferred();
  const editor=editorHarness({editorScope:scope,readHistory:()=>history,fetchDoodleHistory:()=>initial.promise});
  editor.press('Doodle mode');
  editor.find('ModePicker').props.onSelect('replay');
  const picker=editor.find('ModePicker').props;
  assert.equal(picker.footer.props.label,'Start');
  picker.onStart();
  assert.equal(editor.canvas().props.live,true);
  editor.canvas().props.editor.onStroke(stroke);
  history={items:[],ready:[],quote,v3:{plus:true,partnerReady:true,drawingRemaining:10,replayRemaining:1,replayMillis:300_000}};
  initial.resolve();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(editor.canvas().props.strokes.length,1);
  assert.equal(editor.canvas().props.recordingLimit,300000);
  editor.dispose();
});

test('Live Message starts on a restored draft, preserves redo and only times newly recorded ink',async()=>{
  const {globals,advance}=clock();
  const drafts=draftHarness();
  const previous=editorHarness({drafts});
  previous.canvas().props.editor.onStroke(stroke);
  previous.canvas().props.editor.onStroke({...stroke,seed:345});
  previous.press('Undo');
  previous.dispose();
  let sent;
  const editor=editorHarness({drafts,editorScope:scope,globals,
    history:{items:[],ready:[],quote,v3:{partnerReady:true,replayRemaining:1,canReplayStaticPrefix:true}},
    pendingDoodle:()=>sent??null,sendDoodle:async intent=>{sent=intent;}});
  editor.press('Doodle mode');
  editor.find('ModePicker').props.onSelect('replay');
  editor.find('ModePicker').props.onStart();
  assert.equal(editor.canvas().props.live,true);
  assert.equal(editor.canvas().props.editor.liveStartedAt,0);
  editor.press('Redo');
  assert.deepEqual(Array.from(editor.canvas().props.strokes,s=>s.seed),[123,345]);
  assert.ok(editor.canvas().props.strokes.every(s=>s.points.every(p=>p[2]===0)));
  editor.canvas().props.editor.onStroke({...stroke,seed:567});
  editor.find('Pressable',p=>p.accessibilityLabel==='Confirm').props.onPress();
  editor.press('Send','Button');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sent.drawing.staticPrefix,2);
  assert.ok(domain.isDoodleV3(sent.drawing));
  assert.equal(sent.drawing.strokes[2].points.at(-1)[2],140);
  assert.equal(domain.isDoodleV3({...sent.drawing,staticPrefix:3}),false);
  const notice=()=>editor.find('Text',p=>p.children==='Sending your doodle…');
  assert.ok(notice());
  advance(1_499);assert.ok(notice());
  advance(1);assert.equal(notice(),undefined);
  editor.dispose();
});

test('The received preview survives removal of a downloaded item from the delivery list',()=>{
  const work={drawing,photo:null};
  let history={items:[note],ready:[note.id],quote};
  let local=work;
  const editor=editorHarness({editorScope:scope,readHistory:()=>history,cachedDoodle:()=>local});
  editor.press('View','Button');
  assert.equal(editor.find('Playback').props.work,work);
  history={items:[],ready:[],quote};
  assert.equal(editor.find('Playback').props.work,work);
  local=null;
  history={...history};
  editor.find('Playback');
  assert.equal(editor.find('Playback'),undefined);
  assert.ok(editor.find('Text',p=>p.children==='This doodle is no longer in your history.'));
  editor.dispose();
});

test('Reopening restores strokes, undo history and photo, and a confirmed Clear stays cleared',async()=>{
  const values=new Map();
  const first=editorHarness({drafts:draftHarness(values)});
  first.press('Photos and backgrounds');
  first.press('Choose from photos','Button');
  await new Promise(resolve=>setImmediate(resolve));
  const oldCanvas=first.canvas();
  oldCanvas.props.editor.onStroke(stroke);
  oldCanvas.props.editor.onStroke({...stroke,seed:456});
  first.press('Undo');
  first.press('Back');
  assert.equal(first.visitsBack,1);
  first.dispose();

  const reopened=editorHarness({drafts:draftHarness(values)});
  assert.deepEqual(JSON.parse(JSON.stringify(reopened.canvas().props.strokes)),[stroke]);
  assert.equal(reopened.board().photo,'data:image/jpeg;base64,/9j/2Q==');
  assert.equal(reopened.control('Redo').disabled,false);
  reopened.press('Redo');
  assert.equal(reopened.canvas().props.strokes.length,2);
  reopened.press('Clear canvas');
  reopened.press('Clear canvas','Button');
  oldCanvas.props.editor.onStroke(stroke);
  reopened.dispose();

  const cleared=editorHarness({drafts:draftHarness(values)});
  assert.equal(cleared.canvas().props.strokes.length,0);
  assert.equal(cleared.control('Redo').disabled,true);
  assert.equal(cleared.board().photo,'data:image/jpeg;base64,/9j/2Q==');
  cleared.dispose();
});

test('Confirm shows only Send and Save Only while preserving the legacy paid quote',()=>{
  for(const price of [0,100]){
    const editor=editorHarness({editorScope:scope,history:{items:[],ready:[],quote:{...quote,price}}});
    editor.canvas().props.editor.onStroke(stroke);
    editor.find('Pressable',p=>p.accessibilityLabel==='Confirm').props.onPress();
    assert.deepEqual(editor.confirmationRows(),[price?'Send · 100 coins':'Send','Save Only']);
    editor.dispose();
  }
});

test('closing an expired empty recording returns to an editable canvas',()=>{
  const drafts=draftHarness();
  drafts.writeDoodleDraft(profile.id,{...editorDraft,mode:'replay',startedAt:100,strokes:[],redo:[stroke]});
  const editor=editorHarness({drafts,editorScope:scope,history:{items:[],ready:[],quote}});
  editor.findTimer().props.onExpired(100);
  editor.find('Sheet',p=>p.title.startsWith('Send this doodle')).props.onClose();
  assert.equal(editor.canvas().props.active,true);
  assert.equal(editor.canvas().props.live,false);
  editor.dispose();
});

test('Save only keeps failures visible and dismisses a successful local save after 1.5 seconds',async()=>{
  const drafts=draftHarness();
  const {globals,advance,timers}=clock();
  let shouldFail=true;
  const editor=editorHarness({drafts,globals,savePrivateDoodle(){if(shouldFail)throw Error('disk');}});
  const notice=message=>editor.find('Text',props=>props.children===message);
  editor.canvas().props.editor.onStroke(stroke);
  editor.find('Pressable',props=>props.accessibilityLabel==='Confirm').props.onPress();
  editor.press('Save Only','Button');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(JSON.parse(JSON.stringify(drafts.readDoodleDraft(profile.id).strokes)),[stroke]);
  assert.ok(notice('Couldn’t save this doodle. Try again.'));
  advance(2_000);
  assert.ok(notice('Couldn’t save this doodle. Try again.'));
  shouldFail=false;
  editor.press('Save Only','Button');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(drafts.readDoodleDraft(profile.id),null);
  assert.equal(editor.canvas().props.strokes.length,0);
  assert.ok(notice('Saved to this device.'));
  advance(1_499);
  assert.ok(notice('Saved to this device.'));
  advance(1);
  assert.equal(notice('Saved to this device.'),undefined);
  assert.equal(timers.size,0);
  editor.dispose();
});

test('Real Time preserves waiting ink on join and opens the independent save choice immediately',async()=>{
  const drafts=draftHarness();
  let saved;
  let initial,clockOn;
  const together={...inactiveTogether,connected:true,enter(strokes,clock){this.selected=true;initial=strokes;clockOn=clock;},
    publish(){},completeOpening(s){initial=[...initial,s];},captureStrokes:()=>initial,finalStrokes:()=>initial};
  const history={items:[],ready:[],quote,v3:{plus:true,canDrawLive:true,canDrawTogether:true,partnerReady:true,replayRemaining:1}};
  const editor=editorHarness({drafts,together,history,editorScope:scope,savePrivateDoodle:work=>{saved=work;}});
  editor.canvas().props.editor.onStroke(stroke);
  editor.press('Show clock');
  editor.press('Doodle mode');
  editor.find('ModePicker').props.onSelect('live');
  editor.find('ModePicker').props.onStart();
  const rendered=editor.find('View',p=>p.style?.[0]?.justifyContent==='center'&&p.pointerEvents==='none'&&
    p.children?.[0]?.type?.name==='RealTimeAvatar');
  assert.equal(rendered.props.children[0].props.present,true);
  assert.equal(rendered.props.children[1].props.present,false);
  assert.equal(editor.canvas().props.active,true);
  assert.equal(editor.canvas().props.editor.onDelta,together.publish);
  editor.canvas().props.editor.onStroke({...stroke,seed:789});
  assert.equal(editor.canvas().props.strokes.length,2);
  assert.equal(drafts.readDoodleDraft(profile.id).strokes.length,1);
  assert.equal(clockOn,true);
  assert.ok(initial[0].points.every(p=>p[2]===0));
  together.session={id:'live',phase:'drawing',ready:true,peerPresent:true};
  assert.equal(editor.canvas().props.strokes.length,2);
  assert.equal(editor.canvas().props.strokes[0].seed,123);
  assert.ok(editor.find('Clock'));
  assert.equal(editor.find('View',p=>p.children?.[0]?.type?.name==='RealTimeAvatar').props.children[1].props.present,true);
  assert.equal(editor.find('Button',p=>p.label==='Join Live'),undefined);
  assert.equal(editor.canvas().props.editor.onDelta,together.publish);
  editor.canvas().props.editor.onStroke(stroke);
  editor.find('Pressable',p=>p.children?.props?.children==='Finish').props.onPress();
  editor.canvas();
  const save=editor.find('Button',p=>p.label==='Save');
  assert.ok(save);
  save.props.onPress();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(saved.drawing.mode,'drawing');
  assert.deepEqual(Array.from(saved.drawing.strokes,item=>item.seed),[stroke.seed,789,stroke.seed]);
  assert.ok(saved.drawing.strokes.every(item=>item.points.every(point=>point[2]===0)));
  editor.dispose();
});

test('The local clock toggles beside Live Message without remounting or changing the drawing',()=>{
  const drafts=draftHarness();
  const editor=editorHarness({drafts});
  assert.equal(editor.find('Clock'),undefined);
  editor.canvas().props.editor.onStroke(stroke);
  const before=editor.canvas();
  const id=drafts.readDoodleDraft(profile.id).id;
  editor.press('Show clock');
  assert.equal(editor.find('Clock').props.active,true);
  assert.equal(editor.control('Hide clock').selected,true);
  assert.equal(editor.canvas().key,before.key);
  assert.equal(drafts.readDoodleDraft(profile.id).id,id);
  editor.press('Hide clock');
  assert.equal(editor.find('Clock'),undefined);
  assert.equal(editor.canvas().props.strokes.length,1);
  editor.dispose();
});

test('The Live Message header keeps its actions aligned on asymmetric safe areas without displaying a timer',()=>{
  const editor=editorHarness({safeArea:{top:22,right:0,bottom:0,left:18}});
  editor.press('Doodle mode');
  editor.find('ModePicker').props.onSelect('replay');
  editor.find('ModePicker').props.onStart();
  function assertCentered(){
    const header=editor.find('View',props=>props.style?.[0]?.height===44);
    assert.equal(header.props.style[1].left,header.props.style[1].right);
    const timer=editor.find('View',props=>props.pointerEvents==='none'&&props.style?.[0]?.justifyContent==='center');
    assert.equal(timer,undefined);
    assert.equal(editor.control('Back').appearance,'floating');
    assert.equal(editor.control('Doodle mode').appearance,'toolbar');
    assert.equal(editor.control('Doodle mode').selected,true);
    assert.equal(editor.control('Show clock').selected,false);
  }
  assert.ok(editor.control('History'));
  assertCentered();
  editor.canvas().props.editor.onStroke(stroke);
  assert.ok(editor.find('Pressable',props=>props.accessibilityLabel==='Confirm'));
  assertCentered();
  editor.dispose();
});

test('The existing Live viewer keeps its board full size while controls, clock and connection status change',()=>{
  const hooks=hooksHarness();
  const jsx=(type,props)=>({type,props});
  const nodes=value=>Array.isArray(value)?value.flatMap(nodes):value?.props?[value,...nodes(value.props.children)]:[];
  const {DoodleBoard,DoodleLiveViewer,fitDoodle}=load('apps/mobile/src/components/burrow/doodle-work-view.tsx',{
    react:{...hooks.react,memo:fn=>fn},'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{View:'View',Text:'Text',StyleSheet:{create:s=>s}},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,right:0,bottom:34,left:0})},
    '@react-navigation/native':{},'@expo/vector-icons':{},'@novame/domain':domain,
    './burrow-image':{Image:'Image'},'./doodle-background-art':{DoodleBackgroundArt:'Background'},
    './doodle-backgrounds':{doodleBackgroundBase:{pink:'#ffd2e6'}},
    './doodle-canvas':{DoodleCanvas:'Canvas'},'./doodle-clock':{DoodleClock:'Clock'},'./doodle-room-controls':{DoodleIcon:'Icon'},
  });
  for(const [width,height] of [[390,844],[393,852],[375,667],[360,800],[430,932]]){
    const fit=fitDoodle(width,height,Math.round(width*1000/height)/1000);
    assert.deepEqual([fit.width,fit.height],[width,height]);
  }
  assert.equal(fitDoodle(400,700,.4).width,280);
  const ink={strokes:[],snapshot:null};
  const render=(connected,showClock=false)=>nodes(hooks.render(()=>DoodleLiveViewer({
    board:{aspect:500,background:'#fff8ea',template:null,photo:'test-photo'},ink,active:true,
    connected,showClock,onReady(){},onClose(){},onToggleClock(){},
  })));
  render(false)[0].props.onLayout({nativeEvent:{layout:{width:320,height:640}}});
  for(const tree of [render(false),render(true,true)]){
    const board=tree.find(node=>node.type===DoodleBoard);
    assert.equal(board.props.width,320);
    assert.equal(board.props.height,640);
    assert.equal(board.props.photo,'data:image/jpeg;base64,test-photo');
    assert.ok(tree.some(node=>node.type==='Text'&&node.props.children==='Live'));
    assert.ok(tree.some(node=>node.props.style?.[0]?.position==='absolute'&&node.props.style[1]?.top===52));
  }
  hooks.dispose();
});

test('History and incoming previews fit the whole viewport and close on a downward swipe',()=>{
  const hooks=hooksHarness();
  const jsx=(type,props)=>({type,props});
  const nodes=value=>Array.isArray(value)?value.flatMap(nodes):value?.props?[value,...nodes(value.props.children)]:[];
  let closed=0;
  const {DoodleBoard,DoodlePlayback}=load('apps/mobile/src/components/burrow/doodle-work-view.tsx',{
    react:{...hooks.react,memo:fn=>fn},'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{View:'View',Text:'Text',StyleSheet:{create:s=>s}},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,right:0,bottom:34,left:0})},
    '@react-navigation/native':{},'@expo/vector-icons':{},'@novame/domain':domain,
    './burrow-image':{Image:'Image'},'./doodle-background-art':{DoodleBackgroundArt:'Background'},
    './doodle-backgrounds':{},'./doodle-canvas':{DoodleCanvas:'Canvas'},'./doodle-clock':{},'./doodle-room-controls':{DoodleIcon:'Icon'},
  },{requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
  const work={drawing:domain.makeDoodleDrawingV3('replay',500,'#fff8ea',[stroke,{...stroke,seed:345}],1),photo:null};
  const render=()=>nodes(hooks.render(()=>DoodlePlayback({work,active:true,auto:false,onBack:()=>closed++,onSeen(){}})));
  render().find(node=>node.props.onLayout).props.onLayout({nativeEvent:{layout:{width:360,height:720}}});
  const tree=render();
  const board=tree.find(node=>node.type===DoodleBoard);
  assert.equal(board.props.width,360);
  assert.equal(board.props.height,720);
  assert.equal(tree.find(node=>node.type==='Canvas').props.staticPrefix,1);
  assert.equal(tree.find(node=>node.props.label==='Done'),undefined);
  assert.equal(tree.find(node=>node.props.label==='Back').props.appearance,'floating');
  assert.equal(tree.find(node=>node.props.label==='Play').props.appearance,'floating');
  const surface=tree.find(node=>node.props.onTouchStart).props;
  const start=()=>surface.onTouchStart({nativeEvent:{pageX:180,pageY:220,timestamp:0,identifier:'1',touches:[{}]}});
  start();surface.onTouchEnd({nativeEvent:{pageX:180,pageY:245,timestamp:100,identifier:'1'}});assert.equal(closed,0);
  start();surface.onTouchEnd({nativeEvent:{pageX:325,pageY:340,timestamp:200,identifier:'1'}});assert.equal(closed,0);
  start();surface.onTouchEnd({nativeEvent:{pageX:180,pageY:340,timestamp:200,identifier:'1'}});assert.equal(closed,1);
  hooks.dispose();
});

test('Replay uses the same deterministic brush emissions as the active gesture',()=>{
  const {doodleReplayBursts,sampleDoodleBursts}=load('apps/mobile/src/components/burrow/doodle-brush-effects.ts',{
    '@shopify/react-native-skia':{Skia:{Path:{MakeFromSVGString:svg=>svg},Color:v=>v,XYWHRect:(...coords)=>coords}},
  });
  const points=[[10,10,0],[110,10,5],[700,10,15],[700,210,95],[700,340,120]];
  const saved={...stroke,brush:7,points};
  const aspect=.5;
  const replay=doodleReplayBursts([saved],aspect);
  const live=[];
  let cursor;
  for(const [index,point] of points.entries()){
    const sample=sampleDoodleBursts(saved,point,aspect,points[index-1],cursor);
    live.push(...sample.bursts);
    cursor=sample.cursor;
  }
  assert.deepEqual(Array.from(replay,b=>b.point[2]),[0,7,11,15,61,101]);
  assert.deepEqual(Array.from(doodleReplayBursts([{...saved,brush:0,motif:'snow'}],aspect),b=>b.motif),Array(replay.length).fill('snow'));
  assert.deepEqual(JSON.parse(JSON.stringify(replay)),JSON.parse(JSON.stringify(live)));
  assert.deepEqual(replay,doodleReplayBursts([saved],aspect));
  assert.equal(doodleReplayBursts([{...saved,erase:true}],aspect).length,0);
  assert.equal(doodleReplayBursts([{...saved,brush:0,noEffect:true}],aspect).length,0);
  const start=sampleDoodleBursts(saved,[0,0,0],.25);
  const fast=sampleDoodleBursts(saved,[4096,4096,16],.25,[0,0,0],start.cursor);
  assert.ok(fast.bursts.length>2&&fast.bursts.length<=16);
  assert.ok(fast.bursts.at(-1).point[1]>3600);
});

test('Procedural Doodle templates use the same centered cover for preview and compatible JPEG export',async()=>{
  const calls=[];
  const picture={id:'generated-background'};
  const canvas={
    translate:(...args)=>calls.push(['translate',...args]),
    scale:(...args)=>calls.push(['scale',...args]),
    drawPicture:art=>assert.equal(art,picture),
  };
  const templateCanvas={drawColor(){},drawRect(){},drawPath(){},save(){},restore(){},translate(){},rotate(){},scale(){},
    clipPath(){},drawVertices(){}};
  const {DEFAULT_DOODLE_TEMPLATE,DOODLE_TEMPLATE_ASPECT,doodleBackgrounds,coverDoodleBackground,
    doodleBackgroundPicture,doodleBackgroundOutputSize,prepareDoodleBackground}
    =load('apps/mobile/src/components/burrow/doodle-backgrounds.ts',{
      '@/lib/ui-idle':{yieldToUi:async()=>{}},
      '@shopify/react-native-skia':{StrokeCap:{Round:1},TileMode:{Clamp:0},ImageFormat:{JPEG:'jpeg'},
        BlurStyle:{Normal:0},ClipOp:{Intersect:1},PaintStyle:{Fill:0,Stroke:1},VertexMode:{Triangles:0},BlendMode:{Dst:2},Skia:{
        Color:value=>value,XYWHRect:(...args)=>args,
        Paint:()=>({setAntiAlias(){},setStrokeCap(){},setShader(){},setMaskFilter(){},setAlphaf(){},
          setStrokeWidth(){},setStyle(){},dispose(){}}),
        Path:{MakeFromSVGString:()=>({dispose(){}})},
        MaskFilter:{MakeBlur:()=>({})},
        Shader:{MakeRadialGradient:()=>({dispose(){}}),MakeLinearGradient:()=>({dispose(){}})},
        MakeVertices:()=>({dispose(){}}),
        PictureRecorder:()=>({
          beginRecording:()=>templateCanvas,finishRecordingAsPicture:()=>picture,dispose(){},
        }),
        Surface:{Make:(width,height)=>{
          calls.push(['surface',width,height]);
          return {getCanvas:()=>canvas,flush(){},dispose:()=>calls.push('surface disposed'),
            makeImageSnapshot:()=>({encodeToBase64:(...args)=>{calls.push(args);return '/9j/2Q==';},
              dispose:()=>calls.push('snapshot disposed')})};
        }},
      }},
  });
  assert.equal(DEFAULT_DOODLE_TEMPLATE,'pink');
  assert.deepEqual(Array.from(doodleBackgrounds,item=>item.id),['pink','violet','glow','rainbow']);
  assert.deepEqual({...doodleBackgroundOutputSize(Math.round(DOODLE_TEMPLATE_ASPECT*1000))},{width:333,height:720});
  assert.deepEqual({...doodleBackgroundOutputSize(400)},{width:288,height:720});
  assert.deepEqual({...doodleBackgroundOutputSize(2000)},{width:720,height:360});
  assert.deepEqual({...coverDoodleBackground(360,780)},{scale:.4,x:0,y:0});
  const fit=coverDoodleBackground(360,720);
  assert.equal(fit.x,0);
  assert.equal(fit.y,-30);
  assert.equal(doodleBackgroundPicture('glow'),picture);
  assert.equal(doodleBackgroundPicture('rainbow'),picture);
  assert.equal(doodleBackgroundPicture('violet'),picture);
  assert.equal(await prepareDoodleBackground(DEFAULT_DOODLE_TEMPLATE,500),'/9j/2Q==');
  assert.deepEqual(calls,[
    ['surface',360,720],['translate',0,-30],['scale',.4,.4],['jpeg',85],'snapshot disposed','surface disposed',
  ]);
});

function storeHarness({values=new Map(),get,post,fetch}={}){
  let epoch=1,account=profile.id,observeAccount=()=>{},observeStore=()=>{};
  let state={data:{profile,partner:other,pairVersion:pair}};
  const credits=[],events=[];
  class ApiError extends Error{constructor(code){super(code);this.body={error:code};}}
  const react={'useSyncExternalStore':(_,read)=>read(),useEffect(){}};
  const storage={set:(key,value)=>values.set(key,value),getString:key=>values.get(key),remove:key=>values.delete(key),contains:key=>values.has(key)};
  const drafts=draftHarness(values,()=>account);
  const archive=load('apps/mobile/src/lib/doodle-archive.ts',{
    react,'./storage':{storage},'./session-lifecycle':{sessionUserId:()=>account,subscribeSessionIdentity(){}},
    '@/shared/storage':{kDoodleArchiveIndex:{keyFor:id=>'archive:'+id},kDoodleArchiveWork:{keyFor:id=>'archive-work:'+id}},
  },{fetch});
  const room=load('apps/mobile/src/lib/doodle-room.ts',{
    react,'./doodle-archive':archive,'./doodle-draft':drafts,
    'react-native':{AppState:{currentState:'active'}},'./burrow-toast':{showBurrowToast(){}},
    '@novame/domain':domain,
    '@novame/api-client':{ApiError},
    './api':{apiClient:{
      get(url){events.push(['get',url]);return get?.(url)??Promise.resolve(url.includes('&id=')?{drawing,photo:null}:{items:[note],quote});},
      post(_,body){events.push(['post',body]);return post(body,ApiError);},
    }},
    './burrow-store':{getBurrowSnapshot:()=>state,subscribeBurrowSnapshot:(fn)=>{observeStore=fn;},useBurrowSelector:fn=>fn(state)},
    './session-lifecycle':{sessionUserId:()=>account,sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>{observeAccount=fn;}},
    './storage':{storage},
    '@/shared/storage':{kDoodleHistory:{name:'index'},kDoodleOutbox:{name:'outbox'},kDoodleSaved:{name:'saved'},kDoodleWork:{keyFor:suffix=>'work:'+suffix}},
    './coin-reward-store':{syncCoinWallet:wallet=>credits.push(wallet)},
    './burrow-room-photo-cache':{cachedRoomPhotoUri:()=>null,invalidateRoomPhotoCache(){},keepRoomPhotoPreview:async(_,uri)=>uri},
  },{fetch});
  return {room,archive,drafts,values,credits,events,
    unpair(){state={data:{profile}};observeStore();},
    replaceAccount(){account='new-account';epoch++;observeAccount();state={data:{profile:{id:account}}};observeStore();},
  };
}

test('a verified upgrade rechecks a stale in-flight Free quote once and respects account changes',async()=>{
  for(const change of ['same','unpair','replaceAccount','fresh']){
    const pending=deferred();
    let reads=0;
    const h=storeHarness({get:()=>++reads===1?pending.promise:Promise.resolve({items:[],quote:{...quote,plus:true}})});
    const first=h.room.fetchDoodleHistory(scope);
    const upgrades=[1,2].map(()=>h.room.fetchDoodleHistory(scope,'upgrade'));
    if(change==='unpair'||change==='replaceAccount')h[change]();
    pending.resolve({items:[],quote:{...quote,plus:change==='fresh'}});
    await Promise.all([first,...upgrades]);
    assert.equal(reads,change==='same'?2:1);
    if(change==='same'||change==='fresh')assert.equal(h.room.useDoodleHistory(scope,true).quote.plus,true);
  }
});

test('Doodle confirmation joins an in-flight quote and can retry a failed read',async()=>{
  let resolve;
  let calls=0;
  const {room}=storeHarness({get:()=>{
    if(++calls===1)return new Promise(done=>{resolve=done;});
    return Promise.resolve({items:[],quote});
  }});
  const first=room.fetchDoodleHistory(scope);
  assert.equal(room.fetchDoodleHistory(scope,true),first);
  resolve({items:[],quote:{}});
  await assert.rejects(first,/doodle_invalid_response/);
  await room.fetchDoodleHistory(scope,true);
  assert.equal(calls,2);
});

test('V3 confirms download after encrypted storage and keeps a completed work across unpair',async()=>{
  const values=new Map();
  const work={drawing:domain.makeDoodleDrawingV3('replay',500,'#fff8ea',[stroke]),photo:null};
  const item={...note,mode:'replay',protocol:3};
  const v3={plus:false,partnerReady:true,drawingRemaining:5,replayRemaining:1,canDrawLive:false};
  const h=storeHarness({values,
    get:url=>Promise.resolve(url.includes('&id=')?{url:'https://fixture.invalid/payload'}:{items:[item],quote,v3}),
    fetch:async()=>({ok:true,json:async()=>work}),
    post:body=>{
      assert.equal(body.action,'downloaded');
      assert.ok(values.has('archive:'+scope.owner));
      assert.ok(values.has('archive-work:'+scope.owner+':'+note.id));
      return Promise.resolve({downloaded:true});
    },
  });
  await h.room.fetchDoodleHistory(scope);
  assert.equal((await h.room.loadDoodle(scope,note.id)).drawing.version,3);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.events.filter(([action])=>action==='post').length,1);
  h.unpair();
  assert.equal(h.archive.archivedDoodle(scope.owner,note.id).drawing.version,3);
  h.replaceAccount();
  assert.equal(h.archive.archivedDoodle(scope.owner,note.id),null);
});

test('Live partial strokes validate sequence and recover missing batches through a checkpoint',()=>{
  const stream=load('packages/domain/src/doodle-live.ts',{'./doodle':domain});
  const first={seq:1,kind:'delta',delta:{index:0,offset:0,stroke:{...stroke,points:[stroke.points[0]]}}};
  const start=stream.applyDoodleFrame({seq:0,strokes:[]},first);
  assert.equal(start.strokes[0].points.length,1);
  const second={seq:2,kind:'delta',delta:{index:0,offset:1,stroke:{...stroke,points:stroke.points.slice(1)}}};
  assert.equal(stream.applyDoodleFrame(start,second).strokes[0].points.length,3);
  assert.equal(stream.applyDoodleFrame(start,{...second,seq:3}),null);
  assert.equal(stream.applyDoodleFrame(start,{...second,delta:{...second.delta,offset:2}}),null);
  assert.equal(stream.applyDoodleFrame(start,{seq:3,kind:'checkpoint',strokes:[stroke]}).strokes[0].points.length,3);
  assert.equal(stream.applyDoodleFrame(start,first),start);
  const replay=ms=>domain.makeDoodleDrawingV3('replay',500,'#fff8ea',[{...stroke,points:[[1,1,0],[2,2,ms]]}]);
  assert.equal(domain.isDoodleV3(replay(300_000),false),true);
  assert.equal(domain.isDoodleV3(replay(300_001),false),false);
  assert.equal(domain.isDoodleV3(replay(300_000),true),true);
  assert.equal(domain.isDoodleV3(replay(300_001),true),false);
});

test('Doodle Room mounts the full viewport and selected template before native layout',()=>{
  const room=editorHarness({layoutOnMount:false});
  assert.equal(room.board().width,360);
  assert.equal(room.board().height,780);
  assert.equal(room.board().template,'pink');
  assert.ok(room.canvas());
  room.dispose();
});

test('Highlighter keeps its tool across deltas and plays the same hearts while drawing, streaming and replaying',()=>{
  const {applyDoodleFrame}=load('packages/domain/src/doodle-live.ts',{'./doodle':domain});
  const {doodleLiveBursts,doodleReplayBursts,sampleDoodleBursts,scheduleDoodleLiveBursts}=load('apps/mobile/src/components/burrow/doodle-brush-effects.ts',{
    '@shopify/react-native-skia':{Skia:{Path:{MakeFromSVGString:svg=>svg},Color:v=>v,XYWHRect:(...coords)=>coords}},
  });
  const first={seq:1,kind:'delta',delta:{index:0,offset:0,stroke:{...stroke,glow:true,points:stroke.points.slice(0,1)}}};
  const start=applyDoodleFrame({seq:0,strokes:[]},first);
  const second={seq:2,kind:'delta',delta:{index:0,offset:1,stroke:{...stroke,glow:true,points:stroke.points.slice(1)}}};
  const end=applyDoodleFrame(start,second);
  assert.equal(end.strokes[0].glow,true);
  const highlighter=end.strokes[0];
  const replay=doodleReplayBursts([highlighter],.5);
  assert.ok(replay.length>highlighter.points.length);
  assert.deepEqual(replay,doodleReplayBursts([stroke],.5));
  const local=[];
  let cursor;
  highlighter.points.forEach((point,index)=>{
    const sample=sampleDoodleBursts(highlighter,point,.5,highlighter.points[index-1],cursor);
    local.push(...sample.bursts);
    cursor=sample.cursor;
  });
  assert.deepEqual(local,Array.from(replay));
  const opened=doodleLiveBursts([],start.strokes,.5);
  const added=doodleLiveBursts(start.strokes,end.strokes,.5,opened.cursor);
  assert.deepEqual([...opened.bursts,...added.bursts],Array.from(replay));
  assert.equal(scheduleDoodleLiveBursts(added.bursts,2000).length,added.bursts.length);
  assert.equal(doodleLiveBursts(end.strokes,end.strokes,.5,added.cursor).bursts.length,0);
  assert.equal(applyDoodleFrame(start,{...second,delta:{...second.delta,stroke:{...second.delta.stroke,glow:undefined}}}),null);
});

test('A Live packet merges multiple strokes atomically and recovers from a checkpoint without replaying duplicate deltas',()=>{
  const {applyDoodleFrame}=load('packages/domain/src/doodle-live.ts',{'./doodle':domain});
  const blank={seq:0,strokes:[]};
  const deltas=[
    {index:0,offset:0,stroke:{...stroke,points:stroke.points.slice(0,1)}},
    {index:0,offset:1,stroke:{...stroke,points:stroke.points.slice(1)}},
    {index:1,offset:0,stroke:{...stroke,seed:456,points:[[0,0,210],[900,900,710]]}},
  ];
  const first=applyDoodleFrame(blank,{kind:'delta',seq:1,delta:deltas[0]});
  const batch={kind:'batch',seq:3,deltas};
  const full=applyDoodleFrame(blank,batch);
  assert.equal(full.strokes.length,2);
  assert.equal(full.strokes[0].points.length,3);
  assert.deepEqual(applyDoodleFrame(first,batch),full);
  assert.equal(applyDoodleFrame(full,batch),full);
  assert.equal(applyDoodleFrame(blank,{...batch,seq:4}),null);
  assert.equal(applyDoodleFrame(first,{...batch,deltas:[...deltas.slice(0,2),{...deltas[2],offset:2}]}),null);
  const recovered=applyDoodleFrame(blank,{kind:'checkpoint',seq:4,strokes:full.strokes});
  assert.equal(applyDoodleFrame(recovered,batch),recovered);
  const clear=applyDoodleFrame(recovered,{kind:'checkpoint',seq:5,strokes:[]});
  assert.equal(clear.strokes.length,0);
  assert.equal(applyDoodleFrame(clear,{kind:'batch',seq:8,deltas}).strokes.length,2);
});

test('The 1-second Live queue broadcasts once per window, flushes on Finish and discards pre-checkpoint points',()=>{
  const stream=load('packages/domain/src/doodle-live.ts',{'./doodle':domain});
  const timers=new Map();
  const sent=[];
  let nextTimer=0;
  const {createDoodleLiveBatcher}=load('apps/mobile/src/lib/doodle-live-batch.ts',{'@novame/domain':stream},{
    setTimeout(fn,delay){assert.equal(delay,1000);timers.set(++nextTimer,fn);return nextTimer;},
    clearTimeout:id=>timers.delete(id),
  });
  const queue=createDoodleLiveBatcher(frame=>sent.push(frame));
  for(let i=0;i<8;i++)queue.append({kind:'delta',seq:i+1,delta:{index:0,offset:i,stroke}});
  assert.equal(sent.length,0);
  assert.equal(timers.size,1);
  timers.values().next().value();
  assert.equal(sent[0].deltas.length,8);
  assert.equal(sent[0].seq,8);
  assert.equal(timers.size,0);
  queue.append({kind:'delta',seq:9,delta:{index:0,offset:8,stroke}});
  queue.flush();
  assert.equal(sent[1].seq,9);
  assert.equal(timers.size,0);
  queue.append({kind:'delta',seq:10,delta:{index:0,offset:9,stroke}});
  queue.clear();
  queue.flush();
  assert.equal(sent.length,2);
  assert.equal(timers.size,0);
});

test('The Live transport batches after the viewer opts in and drops pending sends when the channel closes',async()=>{
  const hooks=hooksHarness();
  const channel=new Map(),sent=[],timers=new Map();
  let timerId=0;
  const stream={...domain,...load('packages/domain/src/doodle-live.ts',{'./doodle':domain})};
  const queue=load('apps/mobile/src/lib/doodle-live-batch.ts',{'@novame/domain':stream},{
    setTimeout(fn){timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id),
  });
  const session={id:'test-live',role:'sender',phase:'active',peerReady:true,expiresAt:new Date(Date.now()+120_000).toISOString()};
  const {useDoodleLive}=load('apps/mobile/src/lib/doodle-live.ts',{
    '@novame/domain':stream,'expo-crypto':{randomUUID:()=> 'sender-seat'},react:hooks.react,
    './doodle-live-batch':queue,'./doodle-room':{doodleError:()=>''},'./native-image-decoder':{},
    './api':{apiClient:{post:async()=>({session})}},'./session-lifecycle':{sessionEpoch:()=>1,sessionUserId:()=>scope.owner},
    './supabase':{supabase:{
      auth:{getSession:async()=>({data:{session:{user:{id:scope.owner}}}})},realtime:{setAuth:async()=>{}},
      channel(name){
        const handlers=new Map();
        const topic={state:'joined',handlers,on(_,filter,listener){handlers.set(filter.event,listener);return topic;},
          subscribe(listener){listener('SUBSCRIBED');return topic;},send:async message=>{if(message.event==='ink')sent.push(message.payload);}};
        channel.set(name,topic);
        return topic;
      },removeChannel(){}},
    },
  },{setInterval:()=>0,clearInterval(){}});
  hooks.render(()=>useDoodleLive(scope,true));
  await new Promise(resolve=>setImmediate(resolve));
  const live=hooks.render(()=>useDoodleLive(scope,true));
  const peer=channel.get('doodle-live:'+session.id);
  const dot={...stroke,points:[stroke.points[0]]};
  peer.handlers.get('resync')({payload:{}});
  live.publish({index:0,offset:0,stroke:dot});
  assert.equal(sent.at(-1).kind,'delta');
  peer.handlers.get('resync')({payload:{batch:1}});
  assert.equal(sent.at(-1).kind,'checkpoint');
  live.publish({index:0,offset:1,stroke:{...stroke,points:stroke.points.slice(1,2)}});
  live.publish({index:0,offset:2,stroke:{...stroke,points:stroke.points.slice(2)}});
  assert.equal(timers.size,1);
  assert.equal(sent.at(-1).kind,'checkpoint');
  timers.values().next().value();
  assert.equal(sent.at(-1).kind,'batch');
  assert.equal(sent.at(-1).deltas.length,2);
  live.publish({index:1,offset:0,stroke:{...dot,seed:321,points:[[50,60,300]]}});
  assert.equal(timers.size,1);
  hooks.render(()=>useDoodleLive(scope,false));
  assert.equal(timers.size,0);
  assert.equal(live.liveStrokes().length,2);
  hooks.dispose();
});

test('Real Time shares static setup separately, charges on new ink and seals both kinds of ink',async()=>{
  const hooks=hooksHarness();
  const {globals,advance}=clock();
  const stream={...domain,...load('packages/domain/src/doodle-live.ts',{'./doodle':domain})};
  const batcher=load('apps/mobile/src/lib/doodle-live-batch.ts',{'@novame/domain':stream},globals);
  const topics=new Map(),sent=[],requests=[];
  const waiting={id:'session-id',phase:'waiting',ready:false,selfReady:true,peerPresent:false,charged:false};
  let wire=waiting;
  const {useDoodleTogether}=load('apps/mobile/src/lib/doodle-together.ts',{
    react:hooks.react,'@novame/domain':stream,'expo-crypto':{randomUUID:()=> 'device-attempt'},
    './doodle-live-batch':batcher,'./async-lifecycle':{withDeadline:p=>p},'./doodle-room':{doodleError:()=>''},
    './session-lifecycle':{sessionEpoch:()=>1,sessionUserId:()=>scope.owner},
    './api':{apiClient:{post:async(_,payload)=>{
      requests.push(payload);
      if(payload.action==='together_ack')wire={...wire,charged:true};
      if(payload.action==='together_finish')wire={...wire,phase:'finished',peerFinal:[{...stroke,seed:456}]};
      return wire;
    }}},
    './supabase':{supabase:{
      auth:{getSession:async()=>({data:{session:{user:{id:scope.owner}}}})},realtime:{setAuth:async()=>{}},
      channel(name){
        const callbacks=new Map();
        const channel={state:'joined',callbacks,on(_,filter,fn){callbacks.set(filter.event,fn);return channel;},
          subscribe(fn){fn?.('SUBSCRIBED');return channel;},send:async message=>sent.push(message)};
        topics.set(name,channel);return channel;
      },
      removeChannel:async()=>{},
    }},
  },{...globals,setInterval:()=>1,clearInterval(){}});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const render=()=>hooks.render(()=>useDoodleTogether(scope,true));
  const base=domain.makeDoodleDrawingV3('drawing',1000,'#fff8ea',[{...stroke,seed:234}]).strokes;
  render().enter(base,true);render();await tick();
  assert.equal(render().session.phase,'waiting');
  assert.ok(topics.has('doodle-together:session-id'),'pre-connect before the partner is ready');
  assert.equal(requests[0].seat,'device-attempt');
  const delta={index:1,offset:0,stroke};
  render().publish(delta);render().completeOpening(stroke);
  assert.equal(requests.some(request=>request.action==='together_first'),false);
  assert.equal(sent.some(packet=>packet.event==='setup'),false);

  wire={...waiting,phase:'drawing',ready:true,peerPresent:true};
  const pulse=topics.get('doodle-invite:'+scope.owner).callbacks.get('doodle-live');
  pulse();await tick();
  assert.equal(render().session.phase,'drawing');
  assert.equal(sent.find(packet=>packet.event==='setup').payload.clock,true);
  const channel=topics.get('doodle-together:session-id');
  channel.callbacks.get('setup')({payload:{revision:1,clock:true,strokes:base}});
  assert.equal(render().peerSetup.clock,true);
  assert.equal(render().peerSetup.strokes[0].seed,234);
  assert.ok(!requests.some(request=>request.action==='together_ack'||request.action==='together_first'));
  render().publish({...delta,index:2});await tick();
  advance(1_000);
  const batch=sent.filter(x=>x.event==='ink').at(-1).payload;
  assert.equal(batch.kind,'batch');
  assert.equal(batch.deltas[0].index,0,'legacy ink sequence still starts at zero');
  const peer={...stroke,seed:456};
  channel.callbacks.get('ink')({payload:{seq:1,kind:'delta',delta:{...delta,index:0,stroke:peer}}});
  await tick();
  assert.equal(render().peerInk.strokes[0].seed,456);
  assert.ok(requests.some(request=>request.action==='together_ack'&&request.seed===456));
  render().finish();
  await tick();
  const finish=requests.find(request=>request.action==='together_finish');
  assert.equal(finish.id,'session-id');
  assert.deepEqual(Array.from(finish.strokes,ink=>ink.seed),[234,123,123]);
  assert.ok(finish.strokes.every(ink=>ink.points.every(point=>point[2]===0)));
  assert.equal(render().session.phase,'finished');
  assert.equal(render().peerSetup.strokes.length,0);
  hooks.dispose();
});

test('Metered Real Time sleeps after both pens stop and resumes with the first new stroke and the original canvas',async()=>{
  const hooks=hooksHarness(),time=clock();
  const stream={...domain,...load('packages/domain/src/doodle-live.ts',{'./doodle':domain})};
  const topics=new Map(),removed=[],requests=[];
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const room={id:'ink-room',phase:'drawing',metered:true,ready:true,selfReady:true,peerPresent:true,charged:false};
  const {useDoodleTogether}=load('apps/mobile/src/lib/doodle-together.ts',{
    react:hooks.react,'@novame/domain':stream,'expo-crypto':{randomUUID:()=> 'seat'},
    './doodle-live-batch':load('apps/mobile/src/lib/doodle-live-batch.ts',{'@novame/domain':stream},time.globals),
    './async-lifecycle':{withDeadline:p=>p},'./doodle-room':{doodleError:()=>''},
    './session-lifecycle':{sessionEpoch:()=>1,sessionUserId:()=>scope.owner},
    './api':{apiClient:{post:async(_,body)=>{
      requests.push(body);
      if(body.action==='together_batch')return {seq:body.frame.seq,canContinue:body.frame.seq<2};
      if(body.action==='together_finish')return {...room,phase:'finished',peerFinal:[]};
      return room;
    }}},
    './supabase':{supabase:{
      auth:{getSession:async()=>({data:{session:{user:{id:scope.owner}}}})},realtime:{setAuth:async()=>{}},
      channel(name){
        const handlers=new Map();
        const channel={name,state:'joined',handlers,on(_,filter,f){handlers.set(filter.event,f);return this;},
          subscribe(f){f?.('SUBSCRIBED');return this;},send:async()=>{throw Error('client may not publish metered ink');}};
        topics.set(name,channel);return channel;
      },removeChannel:async topic=>removed.push(topic.name),
    }},
  },{...time.globals,setInterval:()=>1,clearInterval(){}});
  const render=()=>hooks.render(()=>useDoodleTogether(scope,true,true));
  render().enter();render();await tick();
  assert.equal(requests[0].budget,true);
  const delta={index:0,offset:0,stroke};
  render().publish(delta);time.advance(1000);await tick();
  const ink=topics.get('doodle-ink:ink-room');
  const incoming={id:room.id,author:scope.partner,frame:{seq:1,kind:'batch',deltas:[delta]}};
  time.advance(14000);ink.handlers.get('doodle-budget-ink')({payload:incoming});
  time.advance(14999);assert.equal(removed.length,0);
  time.advance(1);assert.deepEqual(removed,[ink.name]);
  assert.equal(render().peerInk.strokes.length,1);
  const count=requests.length;time.advance(60000);assert.equal(requests.length,count);
  render().publish({index:1,offset:0,stroke:{...stroke,seed:321,points:[[44,66,400]]}});
  await tick();time.advance(1000);await tick();
  assert.ok(requests.some(b=>b.action==='together_wake'));
  assert.deepEqual(requests.filter(b=>b.action==='together_batch').map(b=>b.frame.seq),[1,2]);
  assert.equal(render().exhausted,true);
  render().finish();await tick();
  assert.deepEqual(Array.from(requests.find(b=>b.action==='together_finish').strokes,s=>s.seed),[123,321]);
  hooks.dispose();
});

test('Live plays new animation along all paths in a packet and preserves the Replay seeds across packet boundaries',()=>{
  const {doodleLiveBursts,doodleReplayBursts,sampleDoodleStroke,scheduleDoodleLiveBursts}
    =load('apps/mobile/src/components/burrow/doodle-brush-effects.ts',{
      '@shopify/react-native-skia':{Skia:{Path:{MakeFromSVGString:svg=>svg},Color:v=>v,XYWHRect:(...coords)=>coords}},
    });
  const earlier={...stroke,points:[[20,40,100]]};
  const drawing=[{...earlier,points:[...earlier.points,[1200,400,220],[1400,700,450]]},
    {...stroke,brush:4,seed:321,points:[[200,400,510],[900,1200,950]]}];
  const start=doodleLiveBursts([],[earlier],.5);
  const added=doodleLiveBursts([earlier],drawing,.5,start.cursor);
  const scheduled=scheduleDoodleLiveBursts(added.bursts,2000);
  assert.deepEqual([...start.bursts,...added.bursts],Array.from(doodleReplayBursts(drawing,.5)));
  assert.deepEqual(Array.from(new Set(scheduled.map(item=>item.brush))),[0,4]);
  assert.equal(scheduled[0].point[2],2000);
  assert.ok(scheduled.at(-1).point[2]>2000&&scheduled.at(-1).point[2]<=2420);
  assert.equal(doodleLiveBursts(drawing,drawing,.5,added.cursor).bursts.length,0);
  assert.deepEqual(doodleLiveBursts([earlier],drawing,.5,sampleDoodleStroke(earlier,.5)).bursts,added.bursts);
});

test('Cached received Doodles replay without redownloading, and only Play clears the unread state',async()=>{
  const first=storeHarness({post:()=>Promise.resolve({seen:true})});
  await first.room.fetchDoodleHistory(scope);
  await first.room.loadDoodle(scope,note.id);
  assert.equal(first.room.useDoodleHistory(scope,false).items[0].unread,true);
  const reopened=storeHarness({values:first.values,post:()=>Promise.resolve({seen:true})});
  assert.equal((await reopened.room.loadDoodle(scope,note.id)).drawing.strokes[0].seed,123);
  assert.equal(reopened.events.length,0);
  reopened.room.markDoodlePlayed(scope,note.id);
  assert.equal(reopened.room.useDoodleHistory(scope,false).items[0].unread,false);
  assert.equal(reopened.events[0][0],'post');
  await new Promise(resolve=>setImmediate(resolve));
  reopened.unpair();
  assert.equal(reopened.values.size,0);
});

test('A locally archived delivery survives server cleanup without leaking into another pair',async()=>{
  const item={...note,protocol:3,pair:scope.pair,partner:scope.partner};
  const work={drawing:domain.makeDoodleDrawingV3('drawing',500,'#fff8ea',[stroke]),photo:null};
  const h=storeHarness({get:()=>Promise.resolve({items:[],quote,v3:{}}),
    post:(_,ApiError)=>Promise.reject(new ApiError('not_found'))});
  h.archive.archiveDoodle(scope.owner,item,work);
  await h.room.fetchDoodleHistory(scope);
  h.room.markDoodlePlayed(scope,item.id);
  await new Promise(resolve=>setImmediate(resolve));
  await h.room.fetchDoodleHistory(scope,true);
  assert.equal(h.room.useDoodleHistory(scope,false).items.length,0);
  assert.equal((await h.room.loadDoodle(scope,item.id)).drawing.mode,'drawing');
  assert.equal(h.room.cachedDoodle({...scope,pair:'0'.repeat(32)},item.id),null);
  h.replaceAccount();
  assert.equal(h.room.cachedDoodle(scope,item.id),null);
});

test('Uncertain send preserves the immutable intent and definitive rejection clears it',async()=>{
  const intent={...scope,id:'persistent-key',price:100,drawing,photo:null,editorDraftId:editorDraft.id};
  let tries=0;
  const h=storeHarness({post(_,ApiError){
    if(++tries===1)return Promise.reject(Error('network'));
    return Promise.reject(new ApiError('insufficient_balance'));
  }});
  h.drafts.writeDoodleDraft(scope.owner,editorDraft);
  await assert.rejects(h.room.sendDoodle(intent),/network/);
  const restored=h.room.pendingDoodle(scope);
  assert.equal(restored.id,intent.id);
  assert.equal(restored.price,100);
  await assert.rejects(h.room.sendDoodle(restored),/insufficient_balance/);
  assert.equal(h.room.pendingDoodle(scope),null);
  assert.equal(h.archive.doodleArchive(scope.owner).find(item=>item.id===intent.id).delivery,'saved');
  assert.equal(h.drafts.readDoodleDraft(scope.owner),null);
  const sent=h.events.filter(([verb])=>verb==='post');
  assert.equal(JSON.stringify(sent[0][1]),JSON.stringify(sent[1][1]));
  assert.equal(h.credits.length,0);
});

test('A lost send response is reconciled from the sent receipt without resending',async()=>{
  const drawing=domain.makeDoodleDrawingV3('live',500,'#fff8ea',[stroke]);
  const item={...note,direction:'sent',unread:false,mode:'live',protocol:3};
  const v3={plus:true,partnerReady:true,drawingRemaining:10,replayRemaining:0,canDrawLive:true};
  const history=deferred();
  const h=storeHarness({post:()=>Promise.reject(Error('network')),get:url=>{
    assert.ok(url.includes('&receipt='+note.id));
    return history.promise;
  }});
  h.drafts.writeDoodleDraft(scope.owner,editorDraft);
  await assert.rejects(h.room.sendDoodle({...scope,id:note.id,price:0,drawing,photo:null,editorDraftId:editorDraft.id}),/network/);
  assert.equal(h.room.pendingDoodle(scope).id,note.id);
  assert.equal(h.drafts.readDoodleDraft(scope.owner),null);
  history.resolve({items:[],quote,v3,receipt:{id:item.id,sentAt:item.sentAt}});
  await h.room.fetchDoodleHistory(scope,true);
  assert.equal(h.room.pendingDoodle(scope),null);
  assert.equal(h.drafts.readDoodleDraft(scope.owner),null);
  assert.equal(h.archive.archivedDoodle(scope.owner,note.id).drawing.mode,'live');
  assert.equal(h.events.filter(([verb])=>verb==='post').length,1);
});

test('A marked Replay or highlighter work remains recoverable across an API rollback',async()=>{
  for(const drawing of [domain.makeDoodleDrawingV3('replay',500,'#fff8ea',[stroke,{...stroke,seed:234}],1),
    domain.makeDoodleDrawingV3('drawing',500,'#fff8ea',[{...stroke,glow:true}])]){
    const intent={...scope,id:note.id,price:0,drawing,photo:null};
    const h=storeHarness({
      post:(_,ApiError)=>Promise.reject(new ApiError('idempotency_conflict')),
      get:async()=>({items:[],quote,v3:{},receipt:{id:note.id,sentAt:note.sentAt}}),
    });
    await assert.rejects(h.room.sendDoodle(intent));
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(h.events.some(([verb,url])=>verb==='get'&&url.includes('&receipt='+note.id)));
    const archived=h.archive.archivedDoodle(scope.owner,note.id).drawing;
    assert.equal(archived.staticPrefix,drawing.staticPrefix);
    assert.equal(archived.strokes[0].glow,drawing.strokes[0].glow);
    assert.equal(h.room.pendingDoodle(scope),null);
  }
});

test('A confirmed send clears only its own draft revision and keeps the draft ID off the API',async()=>{
  for(const editWhileSending of [false,true]){
    const confirmation=deferred();
    const h=storeHarness({post:body=>{
      assert.equal('editorDraftId' in body,false);
      return confirmation.promise;
    }});
    const v3=domain.makeDoodleDrawingV3('drawing',500,'#fff8ea',[stroke]);
    h.drafts.writeDoodleDraft(scope.owner,editorDraft);
    const sending=h.room.sendDoodle({...scope,id:'submitted',price:0,drawing:v3,photo:null,editorDraftId:editorDraft.id});
    if(editWhileSending)h.drafts.writeDoodleDraft(scope.owner,{...editorDraft,id:'new-edit',strokes:[stroke,stroke]});
    confirmation.resolve({id:'submitted',sentAt:note.sentAt,price:0,wallet:null});
    await sending;
    const remaining=h.drafts.readDoodleDraft(scope.owner);
    assert.equal(remaining?.id,editWhileSending?'new-edit':undefined);
    assert.equal(h.archive.archivedDoodle(scope.owner,'submitted').drawing.strokes.length,1);
  }
});

test('Old-account history response cannot write media or expose a badge after the session changes',async()=>{
  const incoming=deferred();
  const h=storeHarness({get:()=>incoming.promise});
  const work=h.room.fetchDoodleHistory(scope);
  h.replaceAccount();
  incoming.resolve({items:[note],quote});
  await work;
  assert.equal(h.values.size,0);
  assert.equal(h.room.useDoodleHistory(scope,false),null);
});


test('V2 still and timed drawings validate bounded normalized geometry and versioned erasure',()=>{
  const points=[[0,4096,75],[4096,0,220]];
  const ink={...stroke,points};
  const still=domain.makeDoodleDrawing('doodle',470,'#ffeeaa',[ink]);
  const live=domain.makeDoodleDrawing('live',470,'#ffeeaa',[ink,{...stroke,erase:true,points:[[310,900,525]]}]);
  assert.deepEqual(JSON.parse(JSON.stringify(still.strokes[0].points)),[[0,4096,0],[4096,0,0]]);
  assert.equal(live.strokes[1].points[0][2],450);
  assert.equal(domain.isDoodleV2(still),true);
  assert.equal(domain.isDoodleV2(live),true);
  assert.equal(domain.isDoodle(live),false);
  for(const altered of [
    {...live,aspect:0}, {...live,background:'transparent'}, {...live,mode:'unknown'},
    {...live,strokes:[{...ink,points:[[0,0,60001]]}]},
    {...live,strokes:[{...ink,erase:true,brush:2}]},
    {...still,strokes:[ink]},
  ])assert.equal(domain.isDoodleV2(altered),false);
});

test('Save only is owner-scoped and never calls the send API',()=>{
  const h=storeHarness();
  const saved={owner:scope.owner,id:'private-art',savedAt:'2026-11-18T01:00:00Z',drawing,photo:null};
  h.room.savePrivateDoodle(saved);
  assert.equal(h.room.readSavedDoodle(scope.owner).id,'private-art');
  assert.equal(h.room.readSavedDoodle(scope.partner),null);
  assert.equal(h.room.pendingDoodle(scope),null);
  assert.equal(h.events.length,0);
  h.replaceAccount();
  assert.throws(()=>h.room.savePrivateDoodle(saved),/session_changed/);
});

test('A committed Live Message uses its own allowance and keeps the ordinary quote',async()=>{
  const h=storeHarness({get:url=>Promise.resolve(url.includes('&id=')?{drawing,photo:null}
    :{items:[note],quote:{...quote,liveAvailable:true}}),post:()=>Promise.resolve({id:'live-id',sentAt:note.sentAt,price:0,wallet:null})});
  await h.room.fetchDoodleHistory(scope);
  const live=domain.makeDoodleDrawing('live',520,'#ffeeaa',[stroke]);
  await h.room.sendDoodle({...scope,id:'live-id',price:0,drawing:live,photo:null});
  const request=h.events.find(([verb])=>verb==='post')[1];
  assert.equal(request.protocol,2);
  assert.equal(request.drawing.mode,'live');
  assert.equal(h.room.useDoodleHistory(scope,false).quote.price,0);
});

test('Seasonal brush encoding preserves the legacy entitlement and the recorded motif',async()=>{
  for(const [motif,brush] of Object.entries(domain.DOODLE_MOTIF_BASE)){
    const ink={...stroke,brush,motif,highlight:true};
    const board=domain.makeDoodleDrawingV3('replay',500,'#fff8ea',[ink]);
    assert.equal(board.strokes[0].motif,motif);
    assert.equal(domain.isDoodleV3(board,false),brush===0);
    assert.equal(domain.isDoodleV3(board,true),true);
    for(const bad of [{brush:2},{motif:'unknown'},{glow:true},{erase:true}])
      assert.equal(domain.isDoodleV3({...board,strokes:[{...ink,...bad}]}),false);
    const {writeDoodleTogether}=load('apps/api/src/lib/doodle-v3.mjs',{
      'node:crypto':require('node:crypto'),'@novame/domain':domain,'@/lib/burrow-photo.mjs':{photoUUID:()=>true},
    },{Buffer});
    const result=writeDoodleTogether({rpc:(name,args)=>args},scope.owner,{action:'together_finish',seat:'seat',id:note.id,pair,strokes:domain.makeDoodleDrawingV3('drawing',500,'#fff8ea',[ink]).strokes});
    assert.equal(result.p_value[0].motif,motif);
    assert.equal(result.p_value[0].highlight,true);
  }
});
test('Each brush draws three moving particles with deterministic trajectories and no stationary emitter',()=>{
  const {drawDoodleBurst}=load('apps/mobile/src/components/burrow/doodle-brush-effects.ts',{
    '@shopify/react-native-skia':{Skia:{Path:{MakeFromSVGString:s=>s},Color:c=>c,XYWHRect:(...v)=>v},PaintStyle:{},ClipOp:{}},
  });
  const noop=()=>{},paint=new Proxy({},{get:()=>noop});
  const choices=[...domain.DOODLE_BRUSH_NAMES.map((_,brush)=>({brush})),
    ...Object.entries(domain.DOODLE_MOTIF_BASE).map(([motif,brush])=>({motif,brush}))];
  for(const choice of choices){
    const burst={...choice,seed:42,point:[2048,2048,0]};
    function frame(ms){
      const positions=[];
      const canvas=new Proxy({translate:(...xy)=>positions.push(xy)},{get:(obj,k)=>obj[k]??noop});
      drawDoodleBurst(canvas,paint,burst,ms,400,false);
      return positions;
    }
    assert.deepEqual(frame(0),[[200,200],[200,200],[200,200]]);
    assert.equal(frame(330).length,3);
    assert.equal(new Set(frame(330).map(xy=>xy.join())).size,3);
    assert.notDeepEqual(frame(330),frame(0));
    assert.deepEqual(frame(330),frame(330));
    assert.deepEqual(frame(2000),[]);
  }
});

test('actual canvas touch keeps highlighted brush on the emitted stroke, burst and rendered thumbnail',()=>{
  const path={copy(){return this;},moveTo(){},quadTo(){},lineTo(){}};
  const paint={setAntiAlias(){},setStrokeCap(){},setStrokeJoin(){},setBlendMode(){},setStyle(){},setStrokeWidth(){},setColor(){}};
  let layers=0;
  const surface={getCanvas:()=>({clear(){},drawCircle(){layers++;}}),flush(){},dispose(){},
    makeImageSnapshot:()=>({encodeToBase64:()=>'',dispose(){}})};
  const callbacks={};
  const manual={config:{}};
  for(const name of ['enabled','shouldCancelWhenOutside','onTouchesDown','onTouchesMove','onTouchesUp','onFinalize']){
    manual[name]=fn=>{callbacks[name]=fn;return manual;};
  }
  const bursts=[];
  const {DoodleCanvas,makeDoodleThumbnail}=load('apps/mobile/src/components/burrow/doodle-canvas.tsx',{
    react:{useEffect(){},useRef:current=>({current}),useMemo:fn=>fn()},
    'react/jsx-runtime':{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})},
    'react-native':{View:'View'},
    '@shopify/react-native-skia':{Skia:{Paint:()=>paint,PictureRecorder:()=>({}),XYWHRect:()=>({}),
      Surface:{Make:()=>surface},Path:{Make:()=>path},Color:v=>v},StrokeCap:{},StrokeJoin:{},PaintStyle:{},BlendMode:{}},
    'react-native-gesture-handler':{Gesture:{Manual:()=>manual}},
    'react-native-reanimated':{runOnJS:fn=>fn,useReducedMotion:()=>false,useAnimatedReaction(){},useDerivedValue:()=>({}),
      useFrameCallback:()=>({}),useSharedValue:value=>({value,modify(fn){this.value=fn(this.value);}})},
    '@novame/domain':domain,'./doodle-brush-effects':{sampleDoodleBursts(stroke){
      bursts.push([stroke.brush,stroke.motif]);return {bursts:[],cursor:undefined};
    }},
  });
  for(const [brush,motif] of [[0,undefined],[0,'snow'],[4,'pine'],[8,undefined]]){
    let stroke;
    DoodleCanvas({strokes:[],size:100,active:true,editor:{brush,motif,glow:true,color:'#fffb40',width:9,onStroke:s=>stroke=s}});
    callbacks.onTouchesDown({changedTouches:[{id:1,x:20,y:30}]},{begin(){},activate(){}});
    callbacks.onFinalize();
    assert.deepEqual([stroke.brush,stroke.motif,stroke.color],[brush,motif,'#fffb40']);
    assert.deepEqual(bursts.at(-1),[brush,motif]);
    assert.equal(domain.isDoodleV3(domain.makeDoodleDrawingV3('drawing',500,'#ffffff',[stroke]),brush>0),true);
    layers=0;
    makeDoodleThumbnail([stroke],100,100);
    assert.equal(layers,5);
  }
  let completed;
  DoodleCanvas({strokes:[],size:4096,active:true,editor:{
    brush:0,noEffect:true,color:'#fffb40',width:6,onStroke:s=>{completed=s;},
  }});
  assert.equal(manual.config.collectTouchHistory,true);
  const touch=(x,y,sampleTime,history=[])=>({changedTouches:[{id:7,x,y,sampleTime,history}]});
  callbacks.onTouchesDown(touch(200,100,1000),{begin(){},activate(){}});
  callbacks.onTouchesMove(touch(200,300,1030,[[300,200,1015]]));
  callbacks.onTouchesUp(touch(200,100,1060,[[300,200,1015],[200,300,1030],[100,200,1045]]),{end(){}});
  assert.deepEqual(JSON.parse(JSON.stringify(completed.points)),
    [[200,100,0],[300,200,15],[200,300,30],[100,200,45],[200,100,60]]);

});

test('An explicit delivery refusal preserves one exact work for History resend', async()=>{
  let blocked=true;
  const h=storeHarness({post:(body,ApiError)=>blocked?Promise.reject(new ApiError('doodle_limit_reached')):
    Promise.resolve({id:body.id,sentAt:note.sentAt})});
  const intent={...scope,id:note.id,price:0,drawing,photo:null};
  const attempt=h.room.sendDoodle(intent);
  assert.equal(h.archive.doodleArchive(scope.owner)[0].delivery,'sending');
  await assert.rejects(attempt);
  const [saved]=h.archive.doodleArchive(scope.owner);
  assert.equal(saved.delivery,'saved');
  assert.equal(h.room.pendingDoodle(scope),null);
  blocked=false;
  await h.room.sendDoodle({...scope,id:saved.id,price:saved.sendPrice,...h.archive.archivedDoodle(scope.owner,saved.id)});
  assert.equal(h.archive.doodleArchive(scope.owner).length,1);
  assert.equal(h.archive.doodleArchive(scope.owner)[0].delivery,undefined);
  const posts=h.events.filter(([verb])=>verb==='post');
  assert.equal(JSON.stringify(posts[0][1]),JSON.stringify(posts[1][1]));
});

test('A prepared incoming work opens over existing ink and returning restores exactly that draft',()=>{
  let history={items:[],ready:[],quote};
  const work={drawing,photo:null};
  const editor=editorHarness({editorScope:scope,readHistory:()=>history,cachedDoodle:()=>work});
  editor.canvas().props.editor.onStroke(stroke);
  history={...history,items:[note],ready:[note.id]};
  editor.find('Canvas');
  editor.press('View','Button');
  assert.equal(editor.find('Playback').props.work,work);
  editor.find('Playback').props.onBack();
  assert.equal(editor.canvas().props.strokes[0].seed,stroke.seed);
  assert.equal(editor.find('Button',p=>p.label==='View'),undefined);
  editor.dispose();
});

test('recording cap opens send confirmation, while an exhausted quote allows one local save and exit',async()=>{
 const drafts=draftHarness(),history={items:[],ready:[],quote,v3:{plus:true,replayRemaining:1,replayMillis:60000}};
 drafts.writeDoodleDraft(profile.id,{...editorDraft,mode:'replay',startedAt:100});
 let stored,attempts=0;
 const editor=editorHarness({drafts,editorScope:scope,history,savePrivateDoodle:work=>{
   if(++attempts===1)throw Error('full');stored=work;
 }});
 editor.findTimer().props.onExpired(100);
 assert.ok(editor.control('Send','Button'));assert.equal(editor.control('Save Doodle','Button'),undefined);
 history.v3.replayMillis=history.v3.replayRemaining=0;
 assert.equal(editor.canvas().props.active,false);
 editor.press('Save Doodle','Button');await flushSave();assert.equal(editor.visitsBack,0);
 assert.ok(drafts.readDoodleDraft(profile.id));assert.ok(editor.control('Save Doodle','Button'));
 editor.press('Save Doodle','Button');await flushSave();assert.equal(editor.visitsBack,1);assert.equal(stored.id,editorDraft.id);
 assert.equal(drafts.readDoodleDraft(profile.id),null);editor.dispose();
});
const flushSave=()=>new Promise(resolve=>setImmediate(resolve));
test('last sent replay reuses its existing archive; another pair’s settlement cannot open the break dialog',()=>{
 let listener;const editor=editorHarness({editorScope:scope,subscribeDoodleSettlement:fn=>{listener=fn;return()=>{};}});
 const work={...scope,id:'sent',drawing,photo:null};
 listener({...scope,pair:'other'},'sent',work);assert.equal(editor.control('Save Doodle','Button'),undefined);
 listener(scope,'sent',work);assert.equal(editor.canvas().props.strokes,work.drawing.strokes);
 const save=editor.control('Save Doodle','Button').onPress;save();save();assert.equal(editor.visitsBack,1);editor.dispose();
});
test('exhausted real-time board archives the accepted ink without waiting for another round trip',async()=>{
 let saved,exits=0;const together={...inactiveTogether,selected:true,exhausted:true,session:{phase:'drawing',metered:true},
   peerInk:{strokes:[]},finalStrokes:()=>[stroke],exit(){exits++;}};
 const editor=editorHarness({editorScope:scope,together,savePrivateDoodle:work=>{saved=work;}});
 const before=exits;
 editor.press('Save Doodle','Button');await flushSave();
 assert.equal(saved.drawing.strokes[0].seed,stroke.seed);assert.equal(exits,before+1);assert.equal(editor.visitsBack,1);editor.dispose();
});

test('a peer finishing mid-stroke leaves the local editor open and a verified return restores both layers',async()=>{
  const hooks=hooksHarness(),time=clock(),topics=new Map(),requests=[];
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const stream={...domain,...load('packages/domain/src/doodle-live.ts',{'./doodle':domain})};
  const opening={...stroke,seed:901},peerStroke={...stroke,seed:902};
  let room={id:'old',phase:'drawing',metered:true,ready:true,selfReady:true,peerPresent:true},invite=null;
  const {useDoodleTogether}=load('apps/mobile/src/lib/doodle-together.ts',{
    react:hooks.react,'@novame/domain':stream,'expo-crypto':{randomUUID:()=> 'open-seat'},
    './doodle-live-batch':load('apps/mobile/src/lib/doodle-live-batch.ts',{'@novame/domain':stream},time.globals),
    './async-lifecycle':{withDeadline:p=>p},'./doodle-room':{doodleError:()=>''},
    './session-lifecycle':{sessionEpoch:()=>1,sessionUserId:()=>scope.owner},
    './api':{apiClient:{get:async()=>({invite}),post:async(_,body)=>{
      requests.push(body);
      if(body.action==='together_batch')return {seq:body.frame.seq};
      if(body.action==='together_recover'&&room.peerSeq===1)return {...room,recovery:{
        setup:{revision:1,clock:false,strokes:[]},frames:[{kind:'batch',seq:1,deltas:[{index:0,offset:0,stroke:peerStroke}]}]}};
      if(body.action==='together_join')room={id:'new',phase:'waiting',metered:true,ready:false,selfReady:false};
      if(body.action==='together_ready'&&body.id==='new')room={...room,phase:'drawing',ready:true,selfReady:true,
        restored:{author:scope.partner,strokes:[peerStroke]}};
      return room;
    }}},
    './supabase':{supabase:{
      auth:{getSession:async()=>({data:{session:{user:{id:scope.owner}}}})},realtime:{setAuth:async()=>{}},
      channel(name){const handlers=new Map();const channel={state:'joined',handlers,on(_,filter,fn){handlers.set(filter.event,fn);return this;},
        subscribe(fn){fn?.('SUBSCRIBED');return this;}};
        topics.set(name,channel);return channel;},removeChannel:async()=>{},
    }},
  },{...time.globals,setInterval:()=>1,clearInterval(){}});
  const render=()=>hooks.render(()=>useDoodleTogether(scope,true,true));
  render().enter([opening]);render();await tick();
  const signal=topics.get('doodle-invite:'+scope.owner).handlers.get('doodle-live');
  // A paid packet may be committed while the receiving subscription reconnects.
  // No additional sender batch is needed to reveal or repair the gap.
  room={...room,ready:false,peerSeq:1};
  signal();await tick();
  assert.equal(render().peerInk.strokes[0].seed,902);
  const partial={...stroke,seed:903,points:[[8,9,150]]};
  render().publish({index:1,offset:0,stroke:partial});
  room={...room,phase:'finishing',peerExited:true,peerFinal:[peerStroke]};
  signal();await tick();
  assert.equal(render().parked,true);assert.equal(render().connected,false);
  render().publish({index:1,offset:1,stroke:{...partial,points:[[10,12,200]]}});
  render().completeOpening({...partial,points:[...partial.points,[10,12,200]]});
  time.advance(20000);await tick();
  assert.equal(requests.filter(r=>r.action==='together_batch').length,0);
  assert.deepEqual(Array.from(render().peerBase,s=>s.seed),[902]);
  invite={id:'new',pair:scope.pair,partner:scope.partner,expiresAt:new Date(Date.now()+60000).toISOString()};
  signal();await tick();await tick();
  const ready=requests.find(r=>r.action==='together_ready'&&r.id==='new');
  assert.equal(ready.seat,'open-seat');
  assert.deepEqual(Array.from(ready.setup.strokes,s=>s.seed),[901,903]);
  assert.equal(ready.setup.strokes[1].points.length,2);
  assert.equal(render().parked,false);
  render().publish({index:2,offset:0,stroke:{...stroke,seed:904}});
  time.advance(1000);await tick();
  const paid=requests.filter(r=>r.action==='together_batch');
  assert.deepEqual(paid.map(r=>[r.id,r.frame.deltas[0].index]),[['new',0]]);
  hooks.dispose();
});

test('a parked editor keeps its gesture callbacks and commits completed private strokes and both layers to its local draft',()=>{
  const drafts=draftHarness();
  const otherInk={...stroke,seed:990};
  const together={...inactiveTogether,selected:true,connected:true,session:{id:'active',phase:'drawing',ready:true,metered:true},
    publish(){},peerSetup:{strokes:[otherInk]}};
  const editor=editorHarness({drafts,together,editorScope:scope});
  const before=editor.canvas();before.props.editor.onStroke(stroke);
  together.parked=true;together.peerBase=[otherInk];together.peerSetup=null;together.session={...together.session,phase:'finishing',peerExited:true};
  const after=editor.canvas();
  assert.equal(before.key,after.key);assert.equal(after.props.active,true);
  assert.equal(before.props.editor.onStroke,after.props.editor.onStroke);assert.equal(before.props.editor.onDelta,after.props.editor.onDelta);
  assert.equal(editor.find('Sheet',p=>p.title==='Save this doodle?'),undefined);
  after.props.editor.onStroke({...stroke,seed:991});editor.canvas();
  const local=drafts.readDoodleDraft(profile.id);
  assert.deepEqual(Array.from(local.strokes,s=>s.seed),[123,991]);
  assert.deepEqual(Array.from(local.partnerLayer.strokes,s=>s.seed),[990]);
  assert.equal(local.partnerLayer.pair,scope.pair);
  editor.dispose();
});
