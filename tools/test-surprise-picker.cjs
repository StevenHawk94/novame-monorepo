// Approved 22-product Surprise flow: selection precedes camera, defaults are raw heads.
const {test}=require('node:test'),assert=require('node:assert/strict');
const{load,hooks,clock,flush}=require('./lifecycle-test-utils.cjs');
const collection=load('packages/domain/src/surprise-collection.ts').SURPRISE_COLLECTION;
const jsx=(type,props)=>({type,props}),nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children),...(x.type==='List'?(x.props.data??[]).flatMap(item=>nodes(x.props.renderItem({item}))):[])]:[];
function harness(seen=true){const h=hooks(),timer=clock(),listeners=[],chosen=[],acks=[];let continued=0;
 const{SurpriseFramePicker}=load('apps/mobile/src/components/burrow/surprise-frame-picker.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Image:{resolveAssetSource:()=>({uri:'bundled:head.webp'})},AppState:{addEventListener:(_,fn)=>{listeners.push(fn);return{remove:()=>listeners.splice(listeners.indexOf(fn),1)}}},FlatList:'List',ScrollView:'ScrollView',StyleSheet:{create:x=>x},Text:'Text',View:'View'},
  '../../../assets/burrow-webp/surprise-room/how.webp':'how.webp','@/lib/metro-asset-uri':{normalizeMetroAssetUri:u=>u},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34})},'./burrow-image':{Image:'Image'},'./shop-item-price':{ShopItemPrice:'Price'},'./surprise-playback-overlay':{SurprisePlaybackOverlay:'Playback'},'@/components/ui/screen-overlay':{ScreenOverlay:'Guide'},'@/lib/surprise-guide':{hasSeenSurpriseGuide:()=>seen,acknowledgeSurpriseGuide:id=>acks.push(id)},'@/lib/surprise-frame-assets':{SURPRISE_DEFAULT_FACE:42,SURPRISE_FRAME_OPTIONS:collection.map(a=>({id:a.frame,name:a.name,source:a.file}))},
 },timer.globals);
 const render=(props={})=>h.render(()=>SurpriseFramePicker({userId:'A',frame:collection[0].frame,onSelect:id=>chosen.push(id),onContinue:()=>continued++,offers:Object.fromEntries(collection.map(a=>[a.frame,{price:200,plus_only:false}])),...props}));
 const action=(t,label)=>nodes(t).find(n=>n.props?.accessibilityLabel===label||n.props?.children?.props?.children===label);
 const tap=(t,label)=>action(t,label).props.onPress({nativeEvent:{timestamp:timer.globals.Date.now()}});
 return{h,timer,render,chosen,acks,continued:()=>continued,background:()=>listeners.forEach(fn=>fn('background')),action,tap};}
test('all 22 animation products keep equal-row two-line minimum labels and aligned price footers without truncating future long names',()=>{const h=harness(),tree=h.render(),cards=nodes(tree).filter(n=>n.props?.accessibilityRole==='radio');assert.equal(cards.length,22);for(const c of cards){assert.equal(c.props.style[0].alignSelf,'stretch');const label=nodes(c).find(n=>n.type==='Text');assert.equal(label.props.numberOfLines,undefined);assert.equal(label.props.style.minHeight,34);assert.equal(label.props.style.flexGrow,1);}const footers=nodes(tree).filter(n=>n.props?.testID==='surprise-offer-slot');assert.equal(footers.length,22);assert.ok(footers.every(n=>n.props.style.minHeight===30&&n.props.style.marginTop==='auto'));h.h.unmount();});
test('the title and double-tap hint sit above the virtualized grid; Continue stays below it',()=>{const h=harness(),tree=h.render(),list=nodes(tree).find(n=>n.type==='List');assert.equal(list.props.numColumns,3);assert.equal(list.props.initialNumToRender,6);assert.equal(list.props.maxToRenderPerBatch,3);assert.equal(list.props.style.minHeight,0);assert.equal(nodes(tree).some(n=>n.type==='Playback'),false);assert.equal(nodes(tree).filter(n=>n.type==='Image').length,22);assert.ok(nodes(tree).some(n=>n.props?.children==='Double Tap to Preview'));h.tap(tree,collection[1].name);assert.deepEqual(h.chosen,[collection[1].frame]);h.action(tree,'Continue').props.onPress();assert.equal(h.continued(),1);h.h.unmount();});
test('first-use guide matches the approved copy/icon and acknowledges only this account after Got it',()=>{
 const h=harness(false);let t=h.render(),g=nodes(t).find(n=>n.type==='Guide');
 assert.equal(g.props.visible,true);assert.equal(g.props.transparent,true);
 for(const copy of ['How it works:','• Choose an animation\n• Take a selfie photo\n• Record your message','We’ll turn it into a little animated surprise for your person.'])assert.ok(nodes(g).some(n=>n.props?.children===copy));
 const icon=nodes(g).find(n=>n.type==='Image');assert.equal(icon.props.source,'how.webp');assert.equal(icon.props.contentFit,'contain');
 const scroll=nodes(g).find(n=>n.type==='ScrollView');assert.equal(scroll.props.contentContainerStyle[0].flexGrow,1);
 h.tap(t,collection[1].name);assert.deepEqual(h.chosen,[]);assert.equal(nodes(h.render()).some(n=>n.type==='Playback'),false);
 assert.deepEqual(h.acks,[]);const button=h.action(t,'Got it');assert.equal(button.props.style.backgroundColor,'#4A2917');button.props.onPress();
 t=h.render();g=nodes(t).find(n=>n.type==='Guide');assert.equal(g.props.visible,false);assert.equal(nodes(g).some(n=>n.type==='Image'),false);assert.deepEqual(h.acks,['A']);
 h.tap(t,collection[1].name);assert.deepEqual(h.chosen,[collection[1].frame]);h.h.unmount();
});
test('first tap selects immediately; a second tap on the same card opens its own bundled-head preview',()=>{
 const h=harness(),item=collection[1],tap=()=>h.tap(h.render(),item.name);
 const playback=()=>nodes(h.render()).find(n=>n.type==='Playback');
 tap();assert.deepEqual(h.chosen,[item.frame]);assert.equal(playback(),undefined);
 h.timer.advance(200);tap();const p=playback();
 assert.equal(p.props.frame,item.frame);assert.equal(p.props.animationId,item.id);assert.equal(p.props.portraitUri,'bundled:head.webp');assert.equal(p.props.playing,true);
 assert.deepEqual(h.chosen,[item.frame]);assert.equal(h.continued(),0);
 h.timer.advance(60000);assert.ok(playback());
 assert.equal(h.action(h.render(),'Replay'),undefined,'selection previews expose no Replay button');
 assert.equal(p.props.children,undefined);
 p.props.onClose();assert.equal(playback(),undefined);
 tap();assert.equal(playback(),undefined);tap();assert.equal(playback().props.playing,true);
 h.background();assert.equal(playback(),undefined);h.h.unmount();assert.equal(h.timer.timers.size,0);
});
test('different cards, expired taps, scroll, and background cannot complete a double tap',()=>{
 const h=harness(),tap=i=>h.tap(h.render(),collection[i].name);
 const playback=()=>nodes(h.render()).find(n=>n.type==='Playback');
 tap(0);h.timer.advance(100);tap(1);assert.equal(playback(),undefined);
 h.timer.advance(301);tap(1);assert.equal(playback(),undefined);
 nodes(h.render()).find(n=>n.type==='List').props.onScrollBeginDrag();tap(1);assert.equal(playback(),undefined);
 h.background();tap(1);assert.equal(playback(),undefined);
 assert.deepEqual(h.chosen,[collection[0].frame,...Array(4).fill(collection[1].frame)]);
 h.h.unmount();
});
test('screen readers can open the focused card preview using its named action',()=>{
 const h=harness(),item=collection[2],card=h.action(h.render(),item.name);
 assert.ok(card.props.accessibilityActions.some(a=>a.name==='preview'&&a.label==='Preview animation'));
 card.props.onPress({nativeEvent:{}});card.props.onPress({nativeEvent:{}});
 assert.equal(nodes(h.render()).find(n=>n.type==='Playback'),undefined);
 card.props.onAccessibilityAction({nativeEvent:{actionName:'preview'}});
 assert.equal(nodes(h.render()).find(n=>n.type==='Playback').props.frame,item.frame);
 assert.deepEqual(h.chosen,Array(3).fill(item.frame));h.h.unmount();
});
test('current server prices sort Free then Plus without granting ownership or inventing unavailable offers',()=>{const h=harness(),offers=Object.fromEntries(collection.map((a,i)=>[a.frame,{price:200+i,plus_only:i===1}]));let t=h.render({offers}),prices=nodes(t).filter(n=>n.type==='Price');assert.equal(prices.length,22);assert.equal(prices.at(-1).props.item.plus_only,true);assert.ok(prices.every(n=>n.props.owned===false));assert.deepEqual(prices.map(p=>p.props.item.price),[200,...collection.slice(2).map((_,i)=>202+i),201]);t=h.render({offers,hasPlus:true,locked:true});assert.ok(nodes(t).filter(n=>n.props?.accessibilityRole==='radio').every(n=>n.props.disabled));assert.equal(nodes(t).filter(n=>n.type==='Price').at(-1).props.hasPlus,true);t=h.render({offers:{}});assert.equal(h.action(t,'Continue').props.disabled,true);h.h.unmount();});
