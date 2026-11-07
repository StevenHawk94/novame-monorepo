const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,clock}=require('./lifecycle-test-utils.cjs');
const model=load('apps/mobile/src/lib/love-note-editor-layout.ts');
test('received paper matches the composer floor, grows with native text, caps and scrolls only beyond full-page capacity',()=>{
 for(const fullHeight of [568,667,844,932,1024]){
  const editorHeight=fullHeight-model.loveNoteKeyboardBudget(fullHeight),pageHeight=fullHeight-100;
  const args={fullHeight,editorHeight,pageHeight,fromHeight:53,footerHeight:60,bottomInset:34};
  const short=model.loveNoteReadPaperLayout({...args,contentHeight:27}),medium=model.loveNoteReadPaperLayout({...args,contentHeight:300}),long=model.loveNoteReadPaperLayout({...args,contentHeight:2000});
  assert.equal(short.height,short.min);assert.equal(short.scroll,false);assert.ok(short.min<short.max);
  assert.ok(medium.height>=short.height);assert.equal(long.height,long.max);assert.equal(long.scroll,true);
  assert.ok(long.height+53+60+34+20+32<=pageHeight+.1,'from/footer/safe-area remain visible');
  const next=model.loveNoteReadPaperLayout({...args,footerHeight:125,contentHeight:2000});assert.ok(next.max<long.max);
 }
});
const frame={x:0,y:0,width:390,height:844},keyboard={screenX:0,screenY:544,width:390,height:300};
test('all letter entries inherit the normal sliding card; other room/back gestures remain unchanged',()=>{
 const {roomInteractionOptions:options}=load('apps/mobile/src/lib/main-navigation-options.ts',{'react-native':{Platform:{OS:'ios'}},
  './page-edge-gesture':load('apps/mobile/src/lib/page-edge-gesture.ts'),'./burrow-surface':{ADVENTURE_LOG_BACKGROUND:'#5c2c19'},
 });
 assert.equal(options({kind:'letter',compose:'1'},true).animation,undefined);assert.equal(options({kind:'letter'},false).animation,undefined);
 for(const [params,unread] of [[{kind:'letter'},true],[{kind:'toy'},false],[{kind:'water'},false],[undefined,true]]){
  const v=options(params,unread);assert.equal(v.animation,undefined);assert.equal(v.gestureEnabled,undefined);assert.equal(v.contentStyle.backgroundColor,'#FFFAF2');
 }
});
function host(platform='ios',initialMetrics){
 const h=hooks(),time=clock(),events=new Map();let epoch=1,enabled=true,focused=true,ready=false,scope='one',visible=false,metrics=initialMetrics;
 const geometry={left:0,top:0,width:390,height:844,nativeWidth:390,nativeHeight:844};
 const api=load('apps/mobile/src/lib/use-love-note-editor-layout.ts',{
  react:h.react,'react-native':{Platform:{OS:platform},Keyboard:{metrics:()=>metrics,isVisible:()=>visible,addListener:(name,fn)=>{events.set(name,fn);return{remove:()=>events.delete(name)};}}},
  './app-viewport':{useAppWindowGeometry:()=>geometry},'./session-lifecycle':{sessionEpoch:()=>epoch},'./love-note-editor-layout':model,
 },time.globals);
 const render=()=>h.render(()=>api.useLoveNoteEditorLayout(enabled,focused,scope));
 return{h,time,events,geometry,render,emit:(name,endCoordinates=keyboard)=>events.get(name)?.({endCoordinates}),
  focusReady(){ready=true;},blur(){focused=false;},disable(){enabled=false;},change(){epoch++;scope='two';},epoch(){epoch++;}};
}
test('keyboard geometry reserves docked overlap, not Android adjustResize, floating keyboards or another pane',()=>{
 assert.equal(model.loveNoteKeyboardInset(frame,keyboard),300);
 assert.equal(model.loveNoteKeyboardInset({...frame,height:544},keyboard),0);
 assert.equal(model.loveNoteKeyboardInset(frame,{...keyboard,width:200}),0);
 assert.equal(model.loveNoteKeyboardInset(frame,{...keyboard,screenY:200,height:200}),0);
 assert.equal(model.loveNoteKeyboardInset(frame,{...keyboard,screenX:600}),0);
 assert.equal(model.loveNoteKeyboardInset({...frame,x:100,y:100,width:390,height:700},{...keyboard,width:1000}),256);
});
test('first composer has a fixed compact envelope before focus; keyboard frames only change the scroll viewport',()=>{
 const c=host();let initial=c.render();const height=initial.availableHeight;assert.equal(initial.ready,true);assert.equal(initial.bottomInset,0);assert.equal(height,844-337.6);c.focusReady();c.render();
 c.emit('keyboardWillChangeFrame');c.render();let view=c.render();assert.equal(view.ready,true);assert.equal(view.bottomInset,300);assert.equal(view.availableHeight,height);
 c.emit('keyboardDidShow');view=c.render();assert.equal(view.ready,true);assert.equal(view.bottomInset,300);assert.equal(c.time.timers.size,0);
 c.emit('keyboardDidHide');view=c.render();assert.equal(view.bottomInset,0);assert.equal(view.availableHeight,height,'hide cannot expand the paper');assert.equal(view.ready,true);c.h.unmount();assert.equal(c.events.size,0);
});
test('stale zero-height metrics and the previous keyboard hide cannot expand an incoming editor to full height',()=>{
 const c=host('ios',{screenX:0,screenY:844,width:390,height:0});const height=c.render().availableHeight;assert.equal(c.render().bottomInset,0);
 c.emit('keyboardDidHide');assert.equal(c.render().availableHeight,height);
 c.emit('keyboardWillChangeFrame',{screenX:0,screenY:844,width:390,height:0});assert.equal(c.render().bottomInset,0);
 c.emit('keyboardWillChangeFrame',{screenX:0,screenY:844,width:390,height:300});assert.equal(c.render().bottomInset,0,'offscreen hide is not a keyboard');
 c.emit('keyboardWillChangeFrame');c.render();assert.equal(c.render().bottomInset,300);
 c.emit('keyboardDidShow');c.render();c.emit('keyboardDidHide');assert.equal(c.render().availableHeight,height);
 c.emit('keyboardDidShow',{screenX:0,screenY:810,width:390,height:34});c.render();assert.equal(c.render().availableHeight,height,'accessory frames do not resize the paper');c.h.unmount();
});
test('measured native frame handles resized and letterboxed canvases without double keyboard avoidance',()=>{
 const c=host('android');let view=c.render();c.emit('keyboardDidShow');view=c.render();
 const fixed=view.availableHeight;
 view.ref.current={measureInWindow:fn=>fn(0,0,390,544)};view.onLayout();view=c.render();assert.equal(view.bottomInset,0);assert.equal(view.availableHeight,fixed);c.h.unmount();
});
test('oversize keyboards scroll rather than shrinking paper; compact/standard/tall/tablet estimates are bounded',()=>{
 for(const height of [568,667,700,780,844,896,932,1200]){
  const reserve=model.loveNoteKeyboardBudget(height);assert.ok(reserve>0&&reserve<=360&&height-reserve>280);
 }
 assert.equal(model.loveNoteKeyboardBudget(1200,true),420);
 const c=host(),initial=c.render();c.emit('keyboardDidShow',{screenX:0,screenY:394,width:390,height:450});
 const v=c.render();assert.equal(v.availableHeight,initial.availableHeight);assert.equal(v.overflow,true);c.h.unmount();
});
test('Android cold small-phone budget includes Gboard toolbar/navigation while iOS keeps its original envelope',()=>{
 for(const height of [568,640,667,780,844,914]){
  const ios=model.loveNoteKeyboardBudget(height,false,false),android=model.loveNoteKeyboardBudget(height,false,true);
  assert.ok(android>ios);assert.ok(height-android>=280);
 }
 assert.equal(model.loveNoteKeyboardBudget(640,false,true),320);
 assert.equal(model.loveNoteKeyboardBudget(640,false,false),268.8);
 assert.equal(model.loveNoteKeyboardBudget(1200,true,true),model.loveNoteKeyboardBudget(1200,true,false));
 const c=host('android'),initial=c.render();c.emit('keyboardDidShow',{screenX:0,screenY:450,width:390,height:394});
 assert.equal(c.render().availableHeight,initial.availableHeight,'keyboard show cannot shrink the paper');c.h.unmount();
});
test('external keyboard/no show has a usable editor immediately, no recovery timer or blank state',()=>{
 const c=host();assert.equal(c.render().ready,true);assert.equal(c.time.timers.size,0);
 c.focusReady();c.render();c.time.advance(5000);assert.equal(c.render().ready,true);assert.equal(c.time.timers.size,0);c.h.unmount();
});
test('read page registers no keyboard listeners; web never waits for a native keyboard',()=>{
 const c=host();c.disable();assert.equal(c.render().ready,true);assert.equal(c.events.size,0);c.h.unmount();
 const w=host('web');assert.equal(w.render().ready,true);w.h.unmount();
});
test('old identity events cannot move a new composer; cleanup removes all subscriptions',()=>{
 const c=host();c.focusReady();const before=c.render().bottomInset,show=c.events.get('keyboardDidShow');c.epoch();show({endCoordinates:keyboard});assert.equal(c.render().bottomInset,before);
 c.h.unmount();show({endCoordinates:keyboard});assert.equal(c.events.size,0);assert.equal(c.time.timers.size,0);
});
test('composer date uses a full correctly-spelled month and display timezone, not an economic date or history time',()=>{
 const {loveNoteToday,loveNoteDate}=load('apps/mobile/src/lib/love-note-model.ts',{}, {Intl,Date});
 assert.equal(loveNoteToday(Date.parse('2026-10-29T16:00:00Z'),'America/Los_Angeles'),'October 29, 2026');
 assert.equal(loveNoteToday(Date.parse('2026-10-29T01:00:00Z'),'America/Los_Angeles'),'October 28, 2026');
 assert.equal(loveNoteDate('2026-10-29T16:00:00Z','UTC',true),'Oct 29, 2026 · 4:00 PM');
});
