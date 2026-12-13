const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
const jsx=(type,props)=>({type,props});
const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
const picked={uri:'file:///private-picked.jpg',width:1200,height:800},crop={originX:100,originY:0,width:603,height:870};
function harness(){
 const h=hooks(),picker=deferred(),save=deferred(),calls=[],alerts=[],identities=new Set();let epoch=1,closed=0,history=0;
 const props={visible:true,active:true,data:{profile:{id:'A'},partner:{id:'B'},pairVersion:'v1',roomPhotos:[],photoUsage:{frame:{remaining:1,limit:1}}},onClose:()=>closed++,onHistory:()=>history++};
 const Component=load('apps/mobile/src/components/burrow/frame-photo-flow.tsx',{
  '@/lib/room-photo-crop':{FRAME_PHOTO_OUTPUT_SIZE:{width:603,height:870}},react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/session-lifecycle':{sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>(identities.add(fn),()=>identities.delete(fn))},
  '@/lib/frame-photo-history':{readFrameHistory:async()=>({items:[]})},
  '@/components/ui/feedback-pressable':{Alert:{alert:(...args)=>alerts.push(args)}},
  './photo-frame-sheet':{PhotoFrameSheet:'Sheet'},'./frame-photo-cropper':{FramePhotoCropper:'Crop'},
  './room-photo':{pickRoomPhoto:(...args)=>{calls.push(['pick',...args]);return picker.promise;},uploadRoomPhoto:(...args)=>{calls.push(['save',...args]);return save.promise;}},
 }).FramePhotoFlow;
 const render=()=>h.render(()=>Component(props));render();
 return{h,props,picker,save,calls,alerts,render,get closed(){return closed;},get history(){return history;},switch(){epoch++;identities.forEach(fn=>fn());},
  async select(){render().props.onChoose('library');picker.resolve(picked);await flush();return render();}};
}
test('frame stays visible while the system picker is open; same-frame Upload taps open it only once',async()=>{
 const x=harness();x.render().props.onChoose('library');x.render().props.onChoose('library');
 let tree=x.render();assert.equal(tree.type,'Sheet');assert.equal(tree.props.visible,true);assert.equal(tree.props.busy,true);assert.equal(x.calls.length,1);assert.equal(x.closed,0);
 tree.props.onClose();tree.props.onHistory();assert.equal(x.closed,0);assert.equal(x.history,0);
 x.picker.resolve(picked);await flush();tree=x.render();assert.equal(tree.props.visible,true);assert.equal(tree.props.editor.type,'Crop');assert.equal(tree.props.editor.props.embedded,true);assert.equal(tree.props.busy,false);assert.equal(x.closed,0);x.h.unmount();
});
test('Gallery hands off once, suppresses the dismissal slide, and resets on the next opening',()=>{
 const x=harness(),sheet=x.render();sheet.props.onHistory();sheet.props.onHistory();
 assert.equal(x.history,1);
 const home=fs.readFileSync('apps/mobile/src/components/burrow/burrow-screen.tsx','utf8');
 assert.match(home,/onHistory=\{.*setFrameSheetOpen\(false\).*router.push\('\/\(main\)\/gallery'/);
 x.props.visible=false;assert.equal(x.render().props.skipDismissAnimation,true);
 x.props.visible=true;x.render();assert.equal(x.render().props.skipDismissAnimation,false);
 x.h.unmount();
});
test('picker cancellation and native failure stay in the original frame, without save/navigation or re-opening',async()=>{
 for(const result of ['cancel','error','invalid']){
  const x=harness();x.render().props.onChoose('library');
  if(result==='error')x.picker.reject(Error('picker_failed'));else x.picker.resolve(result==='cancel'?null:{...picked,width:0});
  await flush();const tree=x.render();assert.equal(tree.props.visible,true);assert.equal(tree.props.editor,undefined);assert.equal(tree.props.busy,false);assert.equal(x.closed,0);assert.equal(x.calls.length,1);
  assert.equal(x.alerts.length,result==='cancel'?0:1);x.h.unmount();
 }
});
test('crop cancellation removes only the embedded crop layer, leaving the same frame open',async()=>{
 const x=harness(),tree=await x.select();tree.props.editor.props.onCancel();assert.equal(x.render().props.editor,undefined);assert.equal(x.render().props.visible,true);assert.equal(x.closed,0);assert.equal(x.calls.length,1);
 x.render().props.onClose();assert.equal(x.closed,1);x.h.unmount();
});
test('crop confirm awaits local durable acceptance, not a screen close; only the accepted owner photo is shown',async()=>{
 const x=harness(),tree=await x.select(),request=tree.props.editor.props.onConfirm(crop);
 let busy=x.render();assert.equal(busy.props.visible,true);assert.equal(busy.props.busy,true);busy.props.onClose();assert.equal(x.closed,0);
 const args=x.calls.find(v=>v[0]==='save');assert.equal(args[1],x.props.data);assert.equal(args[2],'A');assert.equal(args[3],'frame');assert.equal(args[4],picked);assert.equal(args[5],crop);
 x.props.data={...x.props.data,roomPhotos:[{id:'partner',ownerId:'B',kind:'frame'},{id:'local-frame',ownerId:'A',kind:'frame',updatedAt:'now'}]};
 x.save.resolve();await request;const saved=x.render();assert.equal(saved.props.editor,undefined);assert.equal(saved.props.visible,true);assert.equal(saved.props.photo.id,'local-frame');assert.equal(x.closed,0);x.h.unmount();
});
test('local storage failure keeps the crop for retry and never closes or reopens the frame',async()=>{
 const x=harness(),tree=await x.select(),request=tree.props.editor.props.onConfirm(crop);x.save.reject(Error('disk_full'));await assert.rejects(request,/disk_full/);
 const failed=x.render();assert.equal(failed.props.visible,true);assert.equal(failed.props.busy,false);assert.equal(failed.props.editor.props.asset,picked);assert.equal(x.closed,0);x.h.unmount();
});
for(const reason of ['close','blur','identity','relationship','unmount'])test(`late picker result after ${reason} cannot restore an old crop or save a photo`,async()=>{
 const x=harness();x.render().props.onChoose('library');
 if(reason==='close'){x.props.visible=false;x.render();}else if(reason==='blur'){x.props.active=false;x.render();}
 else if(reason==='identity')x.switch();else if(reason==='relationship'){x.props.data={...x.props.data,pairVersion:'v2'};x.render();}else x.h.unmount();
 x.picker.resolve(picked);await flush();if(reason!=='unmount')assert.equal(x.render().props.editor,undefined);
 assert.equal(x.calls.some(v=>v[0]==='save'),false);assert.equal(x.closed,reason==='identity'?1:0);x.h.unmount();
});
test('actual Free/Plus remaining quota controls Upload without changing limits or allowing a zero-remaining request',()=>{
 for(const remaining of [0,1,2]){
  const x=harness();x.props.data.photoUsage.frame.remaining=remaining;x.render().props.onChoose('library');
  assert.equal(x.calls.length,remaining===0?0:1);assert.equal(x.render().props.remaining,remaining);x.h.unmount();
 }
});
test('History retains only the actual seven-day visibility explanation, with no changed server retention rule',()=>{
 const source=fs.readFileSync('apps/mobile/app/(main)/frame-photo-history.tsx','utf8');
 assert.match(source,/Photos older than 7 days are hidden/);assert.doesNotMatch(source,/Free photos older than 30 days|s\.note/);
 assert.match(fs.readFileSync('apps/mobile/src/lib/frame-photo-history.ts','utf8'),/now-7\*86400000/);
 const home=fs.readFileSync('apps/mobile/src/components/burrow/burrow-screen.tsx','utf8');assert.match(home,/<FramePhotoFlow/);assert.doesNotMatch(home,/chooseFramePhoto|frameCropAsset/);
});
test('frame crop is embedded into the original native modal and hides underlying preview from touch/readers',()=>{
 const sheet=load('apps/mobile/src/components/burrow/photo-frame-sheet.tsx',{'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{View:'View',Text:'Text',ScrollView:'ScrollView',StyleSheet:{create:x=>x}},'@/components/ui/feedback-pressable':{Pressable:'Button'},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},
  '@/lib/app-viewport':{useAppViewport:()=>({height:844})},'@/components/layout/app-modal':{AppModal:'Modal'},
  '@expo/vector-icons':{Feather:'Icon'},'./room-photo':{RoomPhoto:'Photo'},'@/lib/room-photo-crop':{FRAME_PHOTO_ASPECT:201/290}}).PhotoFrameSheet;
 const editor={type:'Crop'},tree=sheet({editor,visible:true,onClose(){},onChoose(){},onHistory(){}}),all=nodes(tree);
 assert.equal(all.filter(v=>v.type==='Modal').length,1);assert.ok(all.includes(editor));
 assert.equal(all.find(v=>v.props?.pointerEvents==='none').props.accessibilityElementsHidden,true);
});

test('My Photos add opens the same frame editor and dismisses back to the gallery',()=>{
 const h=hooks();
 const data={profile:{id:'A'},roomPhotos:[],photoUsage:{frame:{remaining:0,limit:1}}};
 const page={items:[],hasPlus:false,nextCursor:null};
 let scope='A::';
 const {default:Album}=load('apps/mobile/app/(main)/frame-photo-history.tsx',{
  react:{...h.react,memo:component=>component},'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{View:'View',Text:'Text',FlatList:'Grid',StyleSheet:{create:x=>x}},
  'expo-router':{router:{back(){},push(){}},useFocusEffect(){}},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},'@expo/vector-icons':{Feather:'Icon'},
  '@/lib/app-viewport':{useAppViewport:()=>({width:390})},'@/lib/burrow-store':{useBurrowSelector:select=>select({data})},
  '@/components/ui/feedback-pressable':{Pressable:'Button'},'@/components/burrow/burrow-image':{Image:'Image'},
  '@/components/burrow/burrow-back-button':{BurrowBackButton:'Back'},'@/components/burrow/frame-photo-flow':{FramePhotoFlow:'Editor'},
  '@/lib/session-lifecycle':{},'@/lib/ui-idle':{},'@/lib/use-room-photo-uri':{},'@/lib/room-photo-crop':{FRAME_PHOTO_ASPECT:201/290},
  '@/lib/frame-photo-history':{frameHistoryScope:()=>scope,cachedFrameHistory:()=>page,frameHistoryCacheCurrent:()=>true,visibleFrameHistory:items=>items},
 });
 const render=()=>nodes(h.render(()=>Album()));
 const add=()=>render().find(node=>node.props?.accessibilityLabel==='Open photo editor');
 assert.ok(render().some(node=>node.props?.children==='My Photos'));
 add().props.onPress();
 const editor=render().find(node=>node.type==='Editor');
 assert.equal(editor.props.data,data);assert.equal(editor.props.data.photoUsage.frame.remaining,0);
 assert.equal(editor.props.onHistory,undefined);
 editor.props.onClose();assert.equal(render().some(node=>node.type==='Editor'),false);
 add().props.onPress();scope='';
 assert.equal(add().props.disabled,true);assert.equal(render().some(node=>node.type==='Editor'),false);
 h.unmount();
});

test('empty Gallery starts one native selection directly, then crops without the frame preview',async()=>{
 const x=harness();
 x.props.renderLibraryButton=(choose,busy)=>jsx('Upload',{choose,busy});
 const button=()=>nodes(x.render()).find(n=>n.type==='Upload');
 button().props.choose();button().props.choose();
 assert.deepEqual(x.calls,[['pick','library','frame']]);
 assert.equal(button().props.busy,true);
 assert.equal(nodes(x.render()).some(n=>n.type==='Sheet'||n.type==='Crop'),false);
 x.picker.resolve(picked);await flush();
 x.props.renderLibraryButton=()=>null; // another photo arrived while selecting
 const editor=nodes(x.render()).find(n=>n.type==='Crop');
 assert.equal(editor.props.asset,picked);assert.ok(!editor.props.embedded);
 const pending=editor.props.onConfirm(crop);x.save.resolve();await pending;
 assert.equal(x.calls[1][3],'frame');assert.equal(x.calls[1][5],crop);
 assert.ok(!nodes(x.render()).some(n=>n.type==='Crop'));x.h.unmount();
});
test('Gallery cancellation, exhausted quota and late selection after blur never save',async()=>{
 for(const mode of ['cancel','limit','blur']){
  const x=harness();
  x.props.renderLibraryButton=choose=>jsx('Upload',{choose});
  if(mode==='limit')x.props.data.photoUsage.frame.remaining=0;
  nodes(x.render()).find(n=>n.type==='Upload').props.choose();
  if(mode==='blur'){x.props.active=false;x.render();}
  x.picker.resolve(mode==='cancel'?null:picked);await flush();
  assert.equal(x.calls.length,mode==='limit'?0:1);
  assert.ok(!nodes(x.render()).some(n=>n.type==='Crop'||n.type==='Sheet'));
  x.h.unmount();
 }
});
