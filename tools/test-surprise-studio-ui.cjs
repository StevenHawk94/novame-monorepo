const { test } = require('node:test');
const assert = require('node:assert/strict');
const { hooks, load, flush } = require('./lifecycle-test-utils.cjs');
const captions = require('../apps/mobile/assets/surprise-studio/captions.json');
const scenes = require('../apps/mobile/assets/surprise-studio/scenes.json');
const templates=require('../packages/domain/src/studio-templates.json');
const jsx = (type, props) => ({type, props});

function composer(intro, initial = [], openId, framePlus=false, partnerName, paired=true, viewport={width:390,height:844},giftOrigin,os="ios") {
  const listeners=new Map();let dismissed=0;
  const hook = hooks();
  const saved = [], confirmations = [], opened = [], retries = [];
  const rows = [...initial];
  const frames = ['F-03', 'F-08', 'F-15', 'F-26'].map(id => ({ id, name: id, category:id==='F-15'?'DRINKS':id==='F-26'?'BOUQUETS':'SNACKS' }));
  let catalog=[...frames.map(f=>({stable_id:'studio:'+f.id,category:'gift_frames',price:f.id==='F-08'?(framePlus?200:1):37,plus_only:framePlus&&f.id==='F-03'})),
    ...[...scenes.backgrounds,...templates].map(b=>({stable_id:'studio:'+b.id,category:'gift_backgrounds',price:null,plus_only:b.id==='BG-004'}))];
  const paywalls=[];
  const scope = {owner: 'A', partner: 'B', version: 'v'};
  let accept = false, hasPlus = false;
  const dialogs=[], options=[], notices=[];
  const navigation={setOptions:value=>options.push(value)};
  const {StudioGiftScreen} = load('apps/mobile/src/components/burrow/studio-gift-screen.tsx', {
    './gift-room-gradient':{GiftRoomGradient:'GiftRoomGradient'},
    '@/lib/shop-offer-order':load('apps/mobile/src/lib/shop-offer-order.ts'),
    '@novame/domain/src/studio-templates.json':templates,'./shop-item-price':{ShopPlusBadge:'PlusBadge'},'@/lib/burrow-toast':{showBurrowToast:text=>notices.push(text)},
    'expo-router':{useNavigation:()=>navigation,router:{push:path=>paywalls.push(path)}},'@/lib/page-edge-gesture':{HORIZONTAL_EDGE_BACK_OPTIONS:{gestureEnabled:true}},'@/components/ui/app-dialog':{appAlert:(_title,_message,actions,options)=>dialogs.push({actions,options})},
    react: hook.react, 'react/jsx-runtime': {jsx, jsxs: jsx},
    'react-native': {
      Platform:{OS:os},Keyboard:{dismiss(){dismissed++;},addListener(name,fn){
        listeners.set(name,fn);return {remove:()=>listeners.delete(name)};
      }},useWindowDimensions:()=>viewport,
      ...Object.fromEntries(['FlatList','Pressable','Image','Text','View','TextInput','ScrollView'].map(x => [x,x])),
      StyleSheet: {create: x => x}, BackHandler: {addEventListener: () => ({remove(){}})}
    },
    './room-celebration':{RoomCelebration:'Confetti'},'../layout/app-modal': {AppModal:'Modal'}, 'react-native-safe-area-context': {useSafeAreaInsets: () => ({top:0,bottom:0})},
    'expo-crypto': {randomUUID: () => 'stable'}, '@shopify/react-native-skia': {ImageFormat:{WEBP:1}},
    'expo-file-system/legacy': {EncodingType:{Base64:'b64'},readAsStringAsync:async()=>'portrait'},
    '@/lib/surprise-studio-catalog': {giftFrameCategories:['HOLIDAY','SNACKS','DRINKS','BOUQUETS'],giftFrames:frames,starterFrames:frames.slice(1)},
    '@/lib/surprise-studio-frame': {composeGiftFrame:async() => ({encodeToBase64:()=>'portrait',dispose(){}})},
    '@/lib/prepared-surprise-bitmap': {prepareSurpriseBitmap:async() => ({})},
    '@/lib/studio-gifts': {retryStudioGift:(_scope,key)=>{const row=rows.find(r=>r.key===key);if(!row?.rejected)return false;row.rejected=undefined;retries.push(key);return true;},enqueueStudio:(_scope,row)=>rows.push(row),saveStudioPhoto:async()=> 'photo.webp',studioRows:()=>rows,
      useStudioRevision(){},syncStudio:async()=>{},studioUri:x=>x,markStudioOpened:(_scope,row)=>opened.push(row.id)},
    '@/lib/onboarding-gifts': {writeStarter:(_owner,patch)=>saved.push(patch)},
    '@/lib/use-coin-purchase-confirmation': {useCoinPurchaseConfirmation:()=>({isCurrent:()=>true,confirm:async offer=>{confirmations.push(offer.price);return accept;}})},
    '@/lib/burrow-store': {usePairEconomyAllowed:()=>true,getBurrowSnapshot:()=>({data:{hasPlus,pairAccessVerified:true,partner:{id:'B'},pairVersion:'v',wallet:{balance:100}}})},
    '@/lib/insufficient-coins': {},'@/lib/session-lifecycle': {sessionUserId:()=> 'A'},
    './burrow-image':{Image:'BundledImage'},'./studio-fullscreen-preview':{StudioFullscreenPreview:'FullscreenPreview'},'@/lib/surprise-background-thumbnails':{backgroundThumbnails:{}},
    './surprise-camera': {SurpriseCamera:'Camera',FrameIllustration:'Frame'},
    '@expo/vector-icons':{Feather:'Icon'},'./coin-ui':{CoinLabel:'CoinLabel'},'./studio-player': {StudioPlayer:'Player',prepareStudioPlayer:async()=>{}},'./burrow-back-button': {BurrowBackButton:'Back'},'./surprise-composer-ui': {SurpriseAction:'Action'},
    '../../../assets/surprise-studio/captions.json':captions,'../../../assets/surprise-studio/scenes.json':scenes,
  },{__DEV__:true});
  const tree=()=>hook.render(()=>StudioGiftScreen({intro,openId,giftOrigin,catalog,hasPlus,owner:'A',name:partnerName,scope:intro||!paired?undefined:scope,gallery:initial.length>0,onBack(){},onDone(){}}));
  function walk(x) {
    if(Array.isArray(x))return x.flatMap(walk);
    if(!x?.props || x.type==='Modal'&&!x.props.visible)return [];
    const p=x.props;
    const children=x.type==='FlatList'?[p.ListHeaderComponent,p.data.map(item=>p.renderItem({item})),p.ListFooterComponent]:p.children;
    return [x,...walk(children)];
  }
  const nodes=()=>walk(tree());
  const pick=predicate=>{const node=nodes().find(predicate);assert.ok(node);return node.props;};
  const press=title=>pick(n=>n.props.title===title).onPress();
  const capture=async()=>{if(intro)pick(n=>n.props.accessibilityLabel==='Continue').onPress();else press('Continue');pick(n=>n.type==='Camera').onPresent();await pick(n=>n.type==='Camera').onDone('fixture.jpg');};
  const action=label=>pick(n=>n.type==='Pressable'&&n.props.children?.props?.children===label);
  const setFramePrice=(id,price)=>{catalog=catalog.map(row=>row.stable_id==='studio:'+id?{...row,price}:row);};
  const setBackgroundPlus=(id,plus)=>{catalog=catalog.map(offer=>offer.stable_id==='studio:'+id?{...offer,plus_only:plus}:offer);};
  return {listeners,get dismissed(){return dismissed;},action,retries,paywalls,dialogs,options,notices,pick,press,capture,nodes,rows,saved,opened,confirmations,setFramePrice,setBackgroundPlus,setPlus:value=>{hasPlus=value;},allow:()=>{accept=true;},close:()=>hook.unmount()};
}

test('Gift Room groups empty frames into horizontal shelves and shows one price treatment per card',()=>{
  const c=composer(false,[],undefined,true,'Kim');
  const label=text=>node=>node.type==='Text' && node.props.children===text;
  c.pick(label('Choose a gift to Kim'));
  const shelves=c.nodes().filter(node=>node.type==='FlatList');
  assert.equal(shelves.length,4);
  assert.deepEqual(Array.from(shelves[1].props.data,f=>f.id),['F-08','F-03']);
  assert.ok(shelves.every(node=>node.props.horizontal && node.props.directionalLockEnabled));
  const headings=c.nodes().filter(node=>node.props.accessibilityRole==='header');
  assert.deepEqual(headings.map(node=>node.props.children),['HOLIDAY','SNACKS','DRINKS','BOUQUETS']);
  const card=id=>c.pick(node=>node.props.accessibilityLabel===id);
  assert.deepEqual(Array.from(card('F-03').children,child=>child.type),['View','Text','PlusBadge']);
  assert.equal(card('F-03').children[0].props.children.props.sample,false);
  assert.equal(card('F-15').children[2].type,'CoinLabel');
  card('F-15').onPress();
  assert.equal(card('F-15').accessibilityState.selected,true);
  assert.equal(card('F-03').accessibilityState.selected,false);
  c.close();
  const solo=composer(false,[],undefined,false,undefined,false);
  solo.pick(label('Choose a gift to your partner.'));
  const snacks=solo.nodes().filter(node=>node.type==='FlatList')[1];
  assert.deepEqual(Array.from(snacks.props.data,f=>f.id),['F-08','F-03']);
  solo.close();
  const fs=require('node:fs');
  const source=fs.readFileSync('apps/mobile/src/lib/surprise-studio-catalog.ts','utf8');
  const frames=source.split('\n').filter(line=>line.startsWith('  {')).map(line=>JSON.parse(line.trim().replace(/,$/,'')));
  for(const name of ['Party Hat','Gingerbread']) assert.equal(frames.find(frame=>frame.name===name)?.category,'HOLIDAY');
});

test('short screens scroll the Gift Room shelves without shrinking the cards or their artwork',()=>{
  function measure(height){
    const c=composer(false,[],undefined,false,'Kim',true,{width:390,height});
    const list=c.pick(node=>node.type==='ScrollView'&&!node.props.horizontal);
    assert.notEqual(list.scrollEnabled,false);
    const card=c.pick(node=>node.props.accessibilityLabel==='F-15');
    const size=card.style.find(style=>style?.minHeight);
    const slot=card.children[0].props;
    const art=slot.children.props;
    assert.equal(slot.style.alignItems,'center');
    assert.ok(Math.abs(art.width-slot.style.width*.9)<=1);
    c.close();
    return [size.width,size.minHeight,art.width,art.height];
  }
  const short=measure(620);
  assert.deepEqual(short,measure(900));
  assert.ok(short[1]>=short[0] && Math.abs(short[3]-short[0]*.54*.9)<=1);
});

test('starter selection, capture, playable preview and free durable gift use the chosen artwork and caption',async()=>{
  const c=composer(true);
  assert.deepEqual(Array.from(c.pick(n=>n.type==='FlatList').data, f=>f.id),['F-08','F-15','F-26']);
  const choices=captions.filter(x=>x.category==='Miss You').slice(0,10);
  assert.deepEqual(c.nodes().filter(n=>n.type?.name==='Option').map(n=>n.props.label),choices.map(x=>x.text));
  c.pick(n=>n.type?.name==='Option'&&n.props.label===choices[6].text).onPress();
  await c.capture();c.press('Preview Gift');
  const preview=c.pick(n=>n.type==='FullscreenPreview');assert.equal(preview.design.caption,choices[6].text);
  assert.equal(c.nodes().some(n=>n.props.title==='Done'),false);preview.onClose();c.press('Send');await flush();
  assert.equal(c.saved.length,1);
  assert.deepEqual([c.saved[0].studio.background,c.saved[0].studio.motion,c.saved[0].studio.key],['BG-002','default','stable']);
  assert.equal(c.saved[0].studio.starter,true);assert.equal(c.confirmations.length,0);c.close();
});

test('onboarding preview reveals the first painted frame directly and tapping anywhere dismisses it',()=>{
  const fill={position:'absolute',top:0,right:0,bottom:0,left:0};
  for(const frame of ['F-08','F-15','F-26']){
    const h=hooks();
    const {StudioFullscreenPreview}=load('apps/mobile/src/components/burrow/studio-fullscreen-preview.tsx',{
      react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{StyleSheet:{absoluteFill:fill},View:'View'},
      'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},
      '@/components/ui/screen-overlay':{ScreenOverlay:'ScreenOverlay'},
      '@/components/ui/feedback-pressable':{Pressable:'Pressable'},'./studio-player':{StudioPlayer:'Player'}
    });
    let closed=0;
    const design={frame,background:'BG-002',motion:'default',caption:'Hi'};
    const render=()=>h.render(()=>StudioFullscreenPreview({design,photo:'portrait',onClose:()=>closed++}));
    const overlay=render();
    assert.equal(overlay.type,'ScreenOverlay');
    const [layer,dismiss]=overlay.props.children.props.children;
    const player=layer.props.children;
    assert.equal(layer.props.style[1].opacity,0);
    assert.equal(player.props.safeTop,63);assert.equal(player.props.design,design);
    player.props.onReady();assert.equal(render().props.children.props.children[0].props.style[1].opacity,1);
    assert.equal(dismiss.props.style,fill);dismiss.props.onPress();assert.equal(closed,1);
    h.unmount();
  }
});

test('caption wrapping fits the paint width and preserves complete words, explicit breaks and joined emoji',()=>{
  const html=require('node:fs').readFileSync('apps/mobile/assets/surprise-studio/player.html','utf8');
  const source=html.slice(html.indexOf('function wrapCaptionLines('),html.indexOf('let captionLayoutKey'));
  const wrap=require('node:vm').runInNewContext(source+';wrapCaptionLines');
  const glyphs=new Intl.Segmenter(undefined,{granularity:'grapheme'});
  const probe={measureText(text){
    const width=Array.from(glyphs.segment(text)).length*10;
    return {width,actualBoundingBoxLeft:1,actualBoundingBoxRight:width};
  }};
  const lines=(text,width)=>Array.from(wrap(text,probe,width));
  assert.deepEqual(lines('Missing you is my least favorite hobby.',231),['Missing you is my least','favorite hobby.']);
  const family='👨‍👩‍👧‍👦';
  assert.deepEqual(lines(family.repeat(3)+'\n\n朋友',21),[family+family,family,'','朋友']);
  for(const {text} of captions){
    const actual=lines(text,201);
    assert.equal(actual.join('').replace(/\s/gu,''),text.replace(/\s/gu,''));
    assert.ok(actual.every(row=>probe.measureText(row).width+1<=201));
  }
});

test('editor blocks the back gesture, retakes with the existing design and clears the draft on Exit',async()=>{
  const c=composer(false);
  await c.capture();c.press('Continue');
  c.pick(n=>n.props.label==='Caption').onPress();
  c.pick(n=>n.type==='TextInput').onChangeText('Keep while retaking');
  c.pick(n=>n.type==='Back').onPress();
  assert.equal(c.options.at(-1).gestureEnabled,false);
  assert.equal(c.dialogs.at(-1).options?.dismissOnBackdrop,true);
  c.dialogs.at(-1).actions.find(b=>b.text==='Retake photo').onPress();
  await c.pick(n=>n.type==='Camera').onDone('new.jpg');c.press('Continue');
  assert.equal(c.pick(n=>n.type==='Player').design.caption,'Keep while retaking');
  c.pick(n=>n.type==='Back').onPress();c.dialogs.at(-1).actions.find(b=>b.text==='Exit').onPress();
  await c.capture();c.press('Continue');
  assert.equal(c.pick(n=>n.type==='Player').design.caption,'');
  assert.equal(c.rows.length,0);c.close();
});

test('both gift pickers show empty frames and a new regular gift warms its caption-free preview before editing',async()=>{
  const intro=composer(true),c=composer(false);
  assert.deepEqual(intro.nodes().filter(n=>n.type==='Frame').map(n=>n.props.sample),[false,false,false]);
  assert.equal(c.pick(n=>n.type==='Frame').sample,false);
  await c.capture();
  const warmed=c.pick(n=>n.type==='Player');
  assert.equal(warmed.warmup,true);
  assert.equal(warmed.design.background,scenes.backgrounds[0].id);
  assert.equal(warmed.design.motion,'default');
  assert.equal(warmed.design.caption,'');
  c.press('Continue');
  const visible=c.pick(n=>n.type==='Player');
  assert.equal(visible.warmup,false);
  assert.equal(visible.photo,warmed.photo);
  assert.equal(visible.design.caption,'');
  c.close();intro.close();
});

test('the Studio scene keeps invoking all portrait motions across loop boundaries',()=>{
  const html=require('node:fs').readFileSync('apps/mobile/assets/surprise-studio/player.html','utf8');
  const source=html.slice(html.indexOf('function scene(c,{bg,move'),html.indexOf('const by=id=>'));
  const draws=[];
  const engine={scenes:scenes.motions.slice(1).map(english=>({english,seconds:4})),
    render(_context,_image,move,t){draws.push([move,t]);}};
  const context={canvas:{width:360,height:780},save(){},restore(){},translate(){},setTransform(){},scale(){},
    drawImage(){draws.push('still');}};
  const scene=require('node:vm').runInNewContext(source+';scene',{
    W:360,H:640,isDiscoEntrance:()=>false,avatarMotionEngine:engine,
    renderDefaultAvatar(_context,_image,t){draws.push([null,t]);},
  });
  for(const move of [null,...engine.scenes.map((_,index)=>index)]){
    for(const t of [1,5,13]){
      scene(context,{bg:null,move,photo:{width:80,height:100},t});
      assert.deepEqual(draws.pop(),[move,t]);
    }
  }
  scene(context,{bg:null,move:null,photo:{width:80,height:100},t:3.6,reduce:true});
  assert.equal(draws.pop(),'still');
});

test('regular editor retains motion and caption, cancellation costs nothing, double confirm enqueues one immutable intent',async()=>{
  const c=composer(false);await c.capture();c.press('Continue');
  c.pick(n=>n.props.label==='Animation').onPress();
  c.pick(n=>n.props.label===scenes.motions[2]).onPress();
  c.pick(n=>n.props.label==='Caption').onPress();
  c.pick(n=>n.type==='TextInput').onChangeText('A note from me');
  const player=c.pick(n=>n.type==='Player');
  assert.equal(player.design.caption,'A note from me');assert.equal(player.design.motion,scenes.motions[2]);
  c.pick(n=>n.props.accessibilityLabel==='Send').onPress();await flush();assert.equal(c.rows.length,0);
  c.pick(n=>n.type==='ScreenOverlay').onRequestClose();assert.equal(c.rows.length,0);
  const send=c.pick(n=>n.props.accessibilityLabel==='Send').onPress;send();send();
  const height=()=>c.pick(n=>n.props.testID==='gift-send-card').style[1].height;
  const original=height(),confirm=c.action('Confirm').onPress;confirm();confirm();await flush();
  assert.equal(c.action('Sending...').disabled,true);assert.equal(height(),original);
  assert.equal(c.nodes().some(n=>n.type==='Confetti'),false);
  c.rows[0].id='receipt';assert.equal(c.action('Done').disabled,false);assert.equal(height(),original);
  assert.equal(c.nodes().filter(n=>n.type==='ScreenOverlay').length,1);
  assert.equal(c.pick(n=>n.type==='Confetti').theme,'gift-sent');
  c.pick(n=>n.type==='Confetti').onComplete();assert.equal(c.nodes().some(n=>n.type==='Confetti'),false);
  assert.deepEqual(c.confirmations,[]);assert.equal(c.rows[0].expectedPrice,37);assert.equal(c.rows.length,1);assert.equal(c.rows[0].key,'stable');c.close();
});

test('switching editor panels keeps the preview and tab bar at the same height',async()=>{
  const c=composer(false);
  const pageColor=()=>Object.assign({},...c.pick(n=>n.type==='View'&&n.props.style?.some?.(style=>style?.paddingTop===5&&style?.paddingBottom===12)).style.flat(Infinity).filter(Boolean)).backgroundColor;
  assert.equal(c.pick(n=>n.type==='Text'&&n.props.children==='Gift Room').children,'Gift Room');
  const home=pageColor();
  assert.equal(home,'#EEB1CF');
  const gradients=()=>c.nodes().filter(n=>n.type==='GiftRoomGradient').length;
  assert.equal(gradients(),1);
  await c.capture();c.press('Continue');
  assert.equal(pageColor(),home);
  for(const panel of ['Background','Animation','Caption','Background']){
    c.pick(n=>n.props.label===panel).onPress();
    const preview=c.pick(n=>n.props.children?.props?.children?.type==='Player');
    assert.equal(gradients(),1);
    assert.equal(preview.style.height,'36%');
    const tabs=c.pick(n=>n.props.accessibilityRole==='tablist').style;
    assert.equal(tabs.height,38);
    assert.equal(preview.style.marginHorizontal,tabs.marginHorizontal);
    for(const surface of [tabs,preview.style]){
      assert.equal(surface.backgroundColor,'#FFFFFF52');
      assert.equal(surface.borderWidth,1);
      assert.equal(surface.borderColor,'#FFFFFFA6');
    }
    assert.equal(tabs.height-2*(tabs.padding+tabs.borderWidth),32);
    assert.equal(preview.style.padding+preview.style.borderWidth,8);
    for(const option of c.nodes().filter(n=>n.props.kind==='tab')){
      const visual=option.type(option.props);
      const style=Object.assign({},...visual.props.style.flat(Infinity).filter(Boolean));
      assert.equal(style.backgroundColor,option.props.label===panel?'#FFFFFF':undefined);
    }
  }
  c.close();
});

test('Gallery uses white for the inactive tab and preserves header spacing when direction changes',()=>{
  const c=composer(false,[{id:'delivery',key:'delivery',received:true}]);
  assert.equal(c.nodes().some(n=>n.type==='GiftRoomGradient'),false);
  const tabs=c.pick(n=>n.props.accessibilityRole==='tablist');
  assert.equal(tabs.style.marginTop,24);
  function color(label){
    const option=c.nodes().find(n=>n.type?.name==='Option'&&n.props.label===label);
    const visual=option.type(option.props);
    return Object.assign({},...visual.props.style.flat(Infinity).filter(Boolean)).backgroundColor;
  }
  assert.equal(color('Sent'),'#FFFFFF');
  const active=color('Received');
  c.pick(n=>n.props.label==='Sent').onPress();
  assert.equal(color('Received'),'#FFFFFF');
  assert.equal(color('Sent'),active);
  c.close();
});

test('opening Gallery waits for the received player to display its first frame',async()=>{
  const c=composer(false,[{id:'delivery',key:'delivery',file:'photo.webp',received:true,frame:'F-08'}]);
  const list=c.pick(n=>n.type==='FlatList');
  list.renderItem({item:c.rows[0]}).props.onPress();await flush();
  assert.equal(c.nodes().some(n=>n.type==='FullscreenPreview'),false);assert.deepEqual(c.opened,[]);c.pick(n=>n.type==='Player').onReady();assert.deepEqual(c.opened,['delivery']);c.close();
});

test('direct gift playback skips Gallery before the file opens and enables full-surface dismissal at the first frame',async()=>{
  const c=composer(false,[{id:'delivery',key:'delivery',file:'photo.webp',received:true,frame:'F-08'}],'delivery');
  const has=(type)=>c.nodes().some(n=>n.type===type);
  assert.equal(has('FlatList'),false);await flush();
  assert.equal(has('FlatList'),false);assert.equal(has('Modal'),false);
  assert.equal(has('Action'),false);assert.deepEqual(c.opened,[]);
  const player=c.pick(n=>n.type==='Player');assert.equal(player.warmup,undefined);
  player.onReady();assert.equal(typeof c.pick(n=>n.props.accessibilityLabel==='Close gift animation').onPress,'function');
  assert.equal(has('Action'),false);assert.deepEqual(c.opened,['delivery']);
  c.close();
});

test('first Sweet Spot opening reveals the actual player on its first frame and leaves a failed gift unread',async()=>{
  for(const success of [false,true]){
    const c=composer(false,[{id:'gift',key:'gift',file:'photo.webp',received:true,frame:'F-08'}],'gift',false,undefined,true,undefined,{center:.4,size:72});
    c.nodes();assert.deepEqual(c.opened,[]);await flush();
    const player=c.pick(n=>n.type==='Player');
    assert.equal(player.warmup,true);assert.equal(c.pick(n=>n.type==='GiftReveal').ready,false);
    if(success){player.onReady();assert.equal(c.pick(n=>n.type==='GiftReveal').ready,true);assert.equal(c.pick(n=>n.type==='Player').warmup,false);}
    else player.onFailure();
    assert.deepEqual(c.opened,success?['gift']:[]);c.close();
  }
});

test('all frame openings stay on the camera centerline and within the recorded artwork',()=>{
  const catalog=load('apps/mobile/src/lib/surprise-studio-catalog.ts');
  const {cameraFrameLayout}=load('apps/mobile/src/lib/surprise-studio-frame.ts',{
    '@shopify/react-native-skia':{},'./studio-frame-art.json':require('../apps/mobile/src/lib/studio-frame-art.json'),'./surprise-studio-catalog':catalog,'./surprise-frame-art':{},'expo-asset':{},'./prepared-surprise-bitmap':{},'./metro-asset-uri':{},'./surprise-frame-sources':{}
  });
  for(const frame of catalog.giftFrames)for(const [w,h] of [[360,640],[390,844],[360,800]]){
    const box=cameraFrameLayout(frame,w,h),hole=box.opening;
    assert.ok(box.left>=0&&box.top>=0&&box.left+box.width<=w&&box.top+box.height<=h,frame.name);
    assert.ok(Math.abs(hole.x+hole.width/2-w/2)<1e-6);
    assert.ok(Math.abs(hole.y+hole.height/2-h*.43)<1e-6);
    assert.ok(Math.abs(box.width/box.height-frame.box[2]/frame.box[3])<1e-6);
  }
});

test('all supplied Studio frames have aligned clear openings and every full-resolution background card fits 10 KB',async()=>{
  const fs=require('node:fs'),path=require('node:path');
  const {sharp}=require('../apps/mobile/plugins/branding-assets.cjs');
  const {giftFrames}=load('apps/mobile/src/lib/surprise-studio-catalog.ts');
  const directory=path.join(__dirname,'../apps/mobile/assets/surprise-studio');
  for(const frame of giftFrames){
    const master=path.join(directory,'frames',frame.category+'-'+frame.id+'-'+frame.name.replaceAll(' ','-')+'.svg');
    const file=master;
    assert.ok(frame.sampleDiameter>=Math.max(frame.hole[2],frame.hole[3]),frame.id);
    const image=sharp(file);
    const meta=await image.metadata();
    const [x,y,w,h]=frame.box,[hx,hy,hw,hh]=frame.hole;
    assert.equal(meta.format,'svg');assert.equal(meta.hasAlpha,true);
    assert.ok(Math.abs(meta.width*h/w-meta.height)<=2,frame.id);
    const left=Math.floor((hx+hw/2-x)*meta.width/w),top=Math.floor((hy+hh/2-y)*meta.height/h);
    const pixel=await image.extract({left,top,width:1,height:1}).raw().toBuffer();
    assert.equal(pixel[3],0,frame.id);
  }
  assert.equal(scenes.backgrounds.length,54);
  const squareThumbnails=new Set(['TPL-08','TPL-23','TPL-24','TPL-29','TPL-45','TPL-46']);
  for(const bg of [...scenes.backgrounds,...templates]){
    const file=path.join(directory,'thumbnails',bg.id.toLowerCase()+'.webp');
    const meta=await sharp(file).metadata();
    assert.deepEqual([meta.format,meta.width,meta.height],['webp',432,squareThumbnails.has(bg.id)?432:360]);
    assert.ok(fs.statSync(file).size<=10000,bg.id);
  }
});

test('Pastel Heart Disco and Neon Pink Flow carry one contour out at a constant speed on every phone height',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),zlib=require('node:zlib');
  const html=fs.readFileSync('apps/mobile/assets/surprise-studio/player.html','utf8');
  const makeField=vm.runInNewContext(html.slice(html.indexOf('function exitPhaseField('),html.indexOf('function extendPhaseField('))+';exitPhaseField',{
    mod:(x,n)=>(x%n+n)%n,ease:x=>x*x*(3-2*x)
  });
  for(const key of ['pastel070','neon062']){
    const encoded=html.match(new RegExp('id="media-'+key+'">([^<]+)'))[1];
    const {phase,width,height}=JSON.parse(zlib.gunzipSync(Buffer.from(encoded,'base64')));
    const original=Buffer.from(phase,'base64'),inset=Math.round(height*.15);
    for(const pad of [0,Math.ceil(height*.11),Math.ceil(height*.125)]){
      const field=makeField(original,width,height,pad);
      for(const [anchor,side] of [[inset,-1],[height-1-inset,1]]){
        const row=(distance,x)=>field[(pad+anchor+side*distance)*width+x];
        const wrap=n=>(n+256)%256;
        const signed=n=>((n+384)%256)-128;
        const last=pad+inset;
        for(let x=0;x<width;x++){
          assert.equal(row(0,x),original[anchor*width+x]);
          let travel=0;
          for(let d=1;d<=last;d++){
            // Every point of the band must translate together, including the heart notch.
            assert.equal(wrap(row(d,x)-row(d,0)),wrap(row(0,x)-row(0,0)));
            travel+=signed(row(d,x)-row(d-1,x));
            const rate=signed(row(6,0)-row(0,0))/6;
            assert.ok(Math.abs(travel-d*rate)<=.51);
          }
          assert.ok(travel!==0);
        }
      }
    }
  }
});

test('free linked templates select their original scene, explain locked tabs and isolate the editable draft',async()=>{
  const c=composer(false);await c.capture();c.press('Continue');
  const option=label=>c.pick(n=>n.type?.name==='Option'&&n.props.label===label);
  option('Caption').onPress();c.pick(n=>n.type==='TextInput').onChangeText('My own caption');
  option('Animation').onPress();option('Vertical Swap').onPress();option('Background').onPress();
  assert.equal(c.nodes().filter(n=>n.type==='PlusBadge').length,1);
  assert.deepEqual(c.nodes().filter(n=>n.props.kind==='filter').map(n=>n.props.label).slice(0,2),['All','Template']);
  option('Template').onPress();
  assert.equal(c.nodes().some(n=>n.type==='PlusBadge'),false);
  assert.deepEqual(Array.from(c.pick(n=>n.type==='FlatList').data,b=>b.id),templates.map(t=>t.id));
  for(const t of templates){
    c.pick(n=>n.props.accessibilityLabel===t.name).onPress();
    const d=c.pick(n=>n.type==='Player').design;
    assert.deepEqual([d.background,d.motion,d.caption],[t.id,'default','']);
    for(const panel of ['Animation','Caption']){
      assert.equal(option(panel).locked,true);option(panel).onPress();
      assert.equal(c.notices.at(-1),'This template’s '+panel.toLowerCase()+' can’t be changed.');
      assert.equal(option('Background').chosen,true);
    }
  }
  option('All').onPress();c.pick(n=>n.props.accessibilityLabel==='Heart Wall').onPress();
  const d=c.pick(n=>n.type==='Player').design;
  assert.deepEqual([d.motion,d.caption],['Vertical Swap','My own caption']);
  c.pick(n=>n.props.accessibilityLabel===templates[0].name).onPress();
  c.allow();c.pick(n=>n.props.accessibilityLabel==='Send').onPress();await flush();
  c.action('Confirm').onPress();await flush();
  assert.deepEqual([c.rows[0].background,c.rows[0].motion,c.rows[0].caption],[templates[0].id,'default','']);
  c.close();
});

test('template sends and cloud backups validate locked fields against the same allowlist used for playback',()=>{
  const {studioPayload}=load('apps/api/src/lib/surprise-studio.mjs',{
    './burrow-surprise.mjs':{decodeSurpriseHead(){}},'./burrow-photo.mjs':{},
    './surprise-studio-ids.json':require('../apps/api/src/lib/surprise-studio-ids.json'),
    '@/lib/shop-offer-order':load('apps/mobile/src/lib/shop-offer-order.ts'),
    '@novame/domain/src/studio-templates.json':templates
  });
  const seen=new Set();
  const rows=load('packages/domain/src/surprise-collection.ts').SURPRISE_COLLECTION;
  for(const t of templates){
    assert.equal(rows.find(r=>r.id===t.animationId)?.name,t.name);seen.add(t.animationId);
    const body={version:1,frame:'F-08',background:t.id,motion:'default',caption:'',photo:'photo'};
    assert.equal(JSON.parse(studioPayload(body)).background,t.id);
    for(const patch of [{background:'TPL-00'},{motion:'Vertical Swap'},{caption:'custom'},{starter:true}]){
      assert.throws(()=>studioPayload({...body,...patch}),/invalid_request/);
    }
  }
  assert.equal(seen.size,12);
});

test('photo template players pass elapsed time beyond the intro to each original scene',async()=>{
  for(const {animationId} of templates){
    let tick,draw,sceneTime;
    const hooksForPlayer=hooks(),hooksForCanvas=hooks();
    const {SurpriseCatalogCanvas}=load('apps/mobile/src/components/burrow/surprise-collection-canvas.tsx',{
      react:{...hooksForCanvas.react,useId:()=>'session'},'react/jsx-runtime':{jsx},'react-native':{StyleSheet:{}},
      '@shopify/react-native-skia':{Canvas:'Canvas',Picture:'Picture'},
      '@/lib/prepared-surprise-bitmap':{},'@/lib/surprise-seasonal-assets':{},
      '@/lib/surprise-scene-picture':{recordSurpriseScenePicture:(_resources,_scene,_image,_art,_w,_h,time)=>{sceneTime=time;}},
      'react-native-reanimated':{
        useSharedValue:value=>({value}),useDerivedValue:fn=>{draw=fn;},useAnimatedReaction(){},
        useFrameCallback:fn=>{tick=fn;return {setActive(){}};}
      }
    });
    const {StudioTemplatePlayer}=load('apps/mobile/src/components/burrow/studio-template-player.tsx',{
      react:hooksForPlayer.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',StyleSheet:{create:v=>v}},
      './surprise-collection-canvas':{SurpriseCatalogCanvas},'@/lib/surprise-scene-picture':{surpriseSceneOpeningColor:()=>''},
      '@/lib/surprise-catalog-first-frame':{prepareSurpriseCatalogFirstFrame:async scene=>({...scene,resources:{},image:{},art:[],picture:{}})}
    });
    const render=()=>hooksForPlayer.render(()=>StudioTemplatePlayer({animationId,photo:'fixture',playing:true,reduce:false}));
    render().props.onLayout({nativeEvent:{layout:{width:390,height:844}}});render();await flush();
    const catalog=render().props.children;
    const scene=catalog.type(catalog.props);
    hooksForCanvas.render(()=>scene.type(scene.props));
    draw();
    for(let ms=0;ms<=20000;ms+=50){tick({timestamp:ms});draw();}
    assert.equal(sceneTime,20,'template '+animationId+' must retain its ending timeline');
    hooksForCanvas.unmount();hooksForPlayer.unmount();
  }
});

test('Plus frames retain their gate; a Plus background is last and previews before opening the paywall',async()=>{
  const c=composer(false,[],undefined,true);
  c.press('Continue');
  assert.equal(c.nodes().some(n=>n.type==='Camera'),false);
  c.pick(n=>n.props.accessibilityLabel==='F-08').onPress();
  await c.capture();c.press('Continue');
  const items=()=>c.pick(n=>n.type==='FlatList').data;
  assert.equal(items().at(-1).id,'BG-004');
  c.pick(n=>n.props.kind==='filter'&&n.props.label==='Party').onPress();
  assert.equal(items().at(-1).id,'BG-004');
  c.pick(n=>n.props.accessibilityLabel==='Disco Check').onPress();
  assert.equal(c.pick(n=>n.type==='Player').design.background,'BG-004');
  assert.equal(c.paywalls.length,1,'only the earlier frame tap opened a paywall');
  c.pick(n=>n.props.accessibilityLabel==='Join Plus').onPress();
  assert.equal(c.paywalls.length,2);assert.equal(c.rows.length,0);assert.equal(c.confirmations.length,0);
  c.pick(n=>n.props.kind==='filter'&&n.props.label==='All').onPress();
  c.pick(n=>n.props.accessibilityLabel==='Heart Wall').onPress();
  assert.equal(c.pick(n=>n.type==='Player').design.background,'BG-002');
  assert.ok(c.pick(n=>n.props.accessibilityLabel==='Send'));c.close();
});

test('background catalog updates reorder templates without clearing the active preview',async()=>{
  const c=composer(false), target=templates[0];
  await c.capture();c.press('Continue');
  c.pick(n=>n.props.kind==='filter'&&n.props.label==='Template').onPress();
  c.pick(n=>n.props.accessibilityLabel===target.name).onPress();
  c.setBackgroundPlus(target.id,true);
  assert.deepEqual(Array.from(c.pick(n=>n.type==='FlatList').data,b=>b.id),[...templates.slice(1),target].map(t=>t.id));
  c.pick(n=>n.props.accessibilityLabel===templates[1].name).onPress();
  c.pick(n=>n.props.accessibilityLabel===target.name).onPress();
  assert.equal(c.pick(n=>n.type==='Player').design.background,target.id);
  assert.ok(c.pick(n=>n.props.accessibilityLabel==='Join Plus'));assert.deepEqual(c.paywalls,[]);
  c.setBackgroundPlus(target.id,false);assert.ok(c.pick(n=>n.props.accessibilityLabel==='Send'));
  c.close();
});

test('gaining Plus in the editor keeps the preview and sends that background at the ordinary frame price',async()=>{
  const c=composer(false);
  await c.capture();c.press('Continue');
  c.pick(n=>n.props.accessibilityLabel==='Disco Check').onPress();
  assert.ok(c.pick(n=>n.props.accessibilityLabel==='Join Plus'));
  c.setPlus(true);
  assert.equal(c.pick(n=>n.type==='Player').design.background,'BG-004');
  c.allow();await c.pick(n=>n.props.accessibilityLabel==='Send').onPress();await flush();
  c.action('Confirm').onPress();await flush();assert.equal(c.rows.length,1);assert.equal(c.rows[0].background,'BG-004');
  assert.equal(c.rows[0].expectedPrice,37);assert.deepEqual(c.paywalls,[]);c.close();
});

test('eligible gallery retry confirms the original price and reuses the original gift key', async () => {
  const row={frame:'F-03',background:'BG-002',key:'original',expectedPrice:37,file:'saved.webp',
    starter:false,received:false,rejected:'economic_domain_mismatch'};
  const c=composer(false,[row]);
  c.pick(n=>n.props.label==='Sent').onPress();
  const tap=()=>c.pick(n=>n.props.accessibilityLabel==='Open F-03').onPress();
  tap();await flush();assert.deepEqual(c.retries,[]);
  c.pick(n=>n.type==='ScreenOverlay').onRequestClose();tap();await flush();
  assert.ok(c.pick(n=>n.props.children==='Sending F-03 to your partner for 37 coins?'));
  c.action('Confirm').onPress();await flush();assert.deepEqual(c.retries,['original']);
  assert.equal(c.action('Sending...').disabled,true);row.id='receipt';assert.ok(c.action('Done'));
  assert.deepEqual(c.confirmations,[]);assert.equal(c.rows.length,1);c.close();
});

for(const rejected of [false,true])test(rejected?'declined gift shows the reason in the same card without confetti':'pending gift can be left to sync without another confirmation',async()=>{
  const c=composer(false);
  await c.capture();c.press('Continue');c.pick(n=>n.props.accessibilityLabel==='Send').onPress();
  c.action('Confirm').onPress();await flush();
  if(rejected){
    c.rows[0].rejected='price_changed';
    assert.ok(c.pick(n=>n.props.children==='Gift could not be sent'));
    assert.ok(c.action('Done'));
  }else assert.equal(c.action('Sending...').disabled,true);
  assert.equal(c.nodes().some(n=>n.type==='Confetti'),false);
  c.pick(n=>n.type==='ScreenOverlay').onRequestClose();
  assert.equal(c.nodes().some(n=>n.type==='ScreenOverlay'),false);
  assert.equal(c.rows.length,1);c.close();
});

test('a changed frame price requires a fresh confirmation before recording the send',async()=>{
  const c=composer(false);
  await c.capture();c.press('Continue');c.pick(n=>n.props.accessibilityLabel==='Send').onPress();
  c.setFramePrice('F-03',45);c.action('Confirm').onPress();await flush();
  assert.equal(c.rows.length,0);assert.equal(c.nodes().some(n=>n.type==='ScreenOverlay'),false);
  c.pick(n=>n.props.accessibilityLabel==='Send').onPress();
  assert.ok(c.pick(n=>n.props.children==='Sending F-03 to your partner for 45 coins?'));
  c.action('Confirm').onPress();await flush();assert.equal(c.rows[0].expectedPrice,45);c.close();
});

test('Continue keeps the selection visible until the camera reports a displayable preview or permission UI',()=>{
 const c=composer(false);c.press('Continue');
 const host=()=>c.pick(n=>n.props.children?.type==='Camera');
 assert.equal(host().collapsable,false);
 const permanentStyle=host().style;
 assert.equal(host().pointerEvents,'none');
 assert.ok(c.nodes().some(n=>n.props.title==='Continue'));
 c.pick(n=>n.type==='Camera').onPresent();
 assert.equal(host().style,permanentStyle);
 assert.equal(host().pointerEvents,'auto');
 assert.ok(c.nodes().some(n=>n.type==='Camera'));assert.ok(!c.nodes().some(n=>n.props.title==='Continue'));
 c.close();
});

test('Gift Room gradient fills short and tall screens with pink, peach, blue and lilac corners',async()=>{
  const {sharp}=require('../apps/mobile/plugins/branding-assets.cjs');
  const {GiftRoomGradient}=load('apps/mobile/src/components/burrow/gift-room-gradient.tsx',{
    react:{memo:fn=>fn},'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{View:'View',StyleSheet:{absoluteFill:{position:'absolute'}}},
    'react-native-svg':{__esModule:true,default:'svg',Defs:'defs',LinearGradient:'linearGradient',
      Mask:'mask',Rect:'rect',RadialGradient:'radialGradient',Stop:'stop'}
  });
  const layer=GiftRoomGradient();
  assert.equal(layer.props.pointerEvents,'none');
  assert.equal(layer.props.style.position,'absolute');
  // Serialize the actual gradient stops and masks for a pixel check with librsvg.
  function svg(node){
    if(Array.isArray(node))return node.map(svg).join('');
    if(!node)return '';
    const {type,props:{children,...attrs}}=node;
    if(type==='radialGradient'){
      const cy=parseFloat(attrs.cy)/100,scale=parseFloat(attrs.ry)/parseFloat(attrs.rx);
      attrs.gradientTransform='translate(0 '+cy+') scale(1 '+scale+') translate(0 '+(-cy)+')';
      attrs.r=attrs.rx;delete attrs.rx;delete attrs.ry;
    }
    const pairs=Object.entries(attrs).map(([k,v])=>k.replace('stopColor','stop-color').replace('stopOpacity','stop-opacity')+'="'+v+'"');
    return '<'+type+' '+pairs.join(' ')+'>'+svg(children)+'</'+type+'>';
  }
  for(const [w,h] of [[320,568],[390,844],[430,932]]){
    const source='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'">'+svg(layer.props.children.props.children)+'</svg>';
    const pixels=await sharp(Buffer.from(source)).ensureAlpha().raw().toBuffer();
    for(const [x,y,r,g,b] of [[0,0,243,157,186],[w-1,0,250,199,208],[0,h-1,186,200,246],[w-1,h-1,195,177,218],[w/2,h/2,238,177,207]]){
      const i=(w*y+x)*4;
      assert.equal(pixels[i+3],255);
      assert.ok([r,g,b].every((c,n)=>Math.abs(pixels[i+n]-c)<8),String(pixels.slice(i,i+3).toJSON().data));
    }
  }
});

test('Animation and Caption share black-on-white options and retain the selected border',async()=>{
  const c=composer(false);
  await c.capture();c.press('Continue');
  for(const [panel,kind] of [['Animation','motion'],['Caption','caption']]){
    c.pick(n=>n.props.label===panel).onPress();
    const choices=()=>c.nodes().filter(n=>n.props.kind===kind);
    assert.ok(choices().length>1);
    choices()[1].props.onPress();
    const option=choices()[1];
    const row=option.type(option.props);
    const style=Object.assign({},...row.props.style.flat(Infinity).filter(Boolean));
    assert.equal(style.backgroundColor,'#FFFFFF');assert.equal(style.borderColor,'#F6CA69');
    const [icon,label,,check]=row.props.children;
    if(kind==='motion')assert.equal(icon.props.color,'#000000');
    assert.equal(label.props.style[0].color,'#000000');assert.equal(check.props.color,'#000000');
  }
  c.close();
});

test('Caption keeps multiline typing above keyboard, dismisses outside and restores preview',async()=>{
  for(const [os,height,top] of [['ios',844,508],['ios',568,268],['android',720,392]]){
    const c=composer(false,[],undefined,false,'Kim',true,{width:360,height},undefined,os);
    await c.capture();c.press('Continue');
    c.pick(n=>n.props.label==='Caption').onPress();
    const input=()=>c.pick(n=>n.type==='TextInput');
    const preview=()=>c.pick(n=>n.props.children?.props?.children?.type==='Player').style;
    const touch=target=>c.pick(n=>n.props.onTouchEnd).onTouchEnd({nativeEvent:{target}});
    const scroll=c.pick(n=>n.type==='ScrollView'&&n.props.onLayout);
    const positions=[];
    scroll.ref.current={scrollTo:({y})=>positions.push(y)};
    assert.equal(c.pick(n=>n.props.children?.[0]?.type==='TextInput').style.backgroundColor,'#FFFFFF');
    assert.equal(input().style[1].color,'#000000');assert.equal(input().scrollEnabled,true);
    input().onFocus({nativeEvent:{target:13}});
    c.listeners.get(os==='ios'?'keyboardWillChangeFrame':'keyboardDidShow')({endCoordinates:{screenY:top}});
    const layout=Object.assign({},...preview());
    const previewSpace=layout.position==='absolute'?0:layout.height+15;
    assert.ok(54+5+previewSpace+38+12+30+input().style[1].height+24<top);
    const text='multi-line 🐰\n'.repeat(12);
    input().onChangeText(text);input().onSelectionChange();
    assert.equal(Array.from(input().value).length,120);
    assert.ok(positions.length>=2&&positions.every(y=>y===0));
    const before=c.dismissed;
    touch(13);assert.equal(c.dismissed,before);
    touch(21);assert.equal(c.dismissed,before+1);
    c.listeners.get(os==='ios'?'keyboardWillHide':'keyboardDidHide')();
    assert.equal(preview().height,'36%');
    input().onBlur();
    c.pick(n=>n.props.label==='Animation').onPress();c.nodes();
    assert.equal(c.listeners.size,0);
    c.close();
  }
});

test('intro gift list brings the measured caption field above the keyboard',()=>{
  const c=composer(true);
  const list=c.pick(n=>n.type==='FlatList'&&n.props.onScroll);
  const field=c.pick(n=>n.props.children?.[0]?.type==='TextInput');
  const positions=[];
  list.ref.current={scrollToOffset:params=>positions.push(params.offset)};
  list.onScroll({nativeEvent:{contentOffset:{y:30}}});
  field.ref.current={measureInWindow:fn=>fn(16,400,320,108)};
  c.pick(n=>n.type==='TextInput').onFocus({nativeEvent:{target:24}});
  c.listeners.get('keyboardDidShow')({endCoordinates:{screenY:390}});
  c.nodes();
  assert.deepEqual(positions,[160]);
  c.close();
  assert.equal(c.listeners.size,0);
});
