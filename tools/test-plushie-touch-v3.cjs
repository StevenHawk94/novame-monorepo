const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const domain=load('packages/domain/src/plushie-touch.ts'),rec=load('apps/mobile/src/lib/plushie-touch-recorder.ts',{'@novame/domain':domain});
const tactile=load('apps/mobile/src/lib/touch-note-haptics.ts'),copy=load('apps/mobile/src/lib/touch-note-presentation.ts');
const warp=load('apps/mobile/src/lib/burrow-toy-warp.ts'),motion=load('apps/mobile/src/lib/squishy-toy-motion.ts',{'./burrow-toy-warp':warp});
const playback=load('apps/mobile/src/lib/plushie-touch-motion.ts',{'@novame/domain':domain,'./squishy-toy-motion':motion});
const geometry={baseX:256,baseY:512,headWidth:202,scale:.7,bounds:[106,13,406,512]};
const clip3=()=>({version:3,durationMs:30000,touches:60,events:[[0,0,0,500,500],[30000,3,0,500,500]]});
test('v3 is 30s only; old v1/v2 remain 60s and are not reinterpreted',()=>{
 assert.equal(domain.TOUCH_RULES.durationMs,30000);assert.equal(domain.touchDuration(3),30000);assert.ok(domain.validateTouchClip(clip3()));
 for(const version of [1,2]){const r=rec.createTouchRecorder(null,version);r.input([0,4,0,0,0]);assert.equal(r.finishElapsed(30000),null);assert.ok(domain.validateTouchClip(r.finishElapsed(60000)));}
 for(const c of [{...clip3(),durationMs:60000},{...clip3(),version:2},{...clip3(),touches:150},{...clip3(),events:[[0,4,0,0,0],[30000,5,0,0,0]]},{...clip3(),events:[[0,0,0,500,500],[30001,3,0,500,500]]}])assert.equal(domain.validateTouchClip(c),false);
});
test('v3 interrupted checkpoints preserve elapsed/count, resume only remaining active time and never convert old drafts',()=>{
 const r=rec.createTouchRecorder(null,3);r.input([0,0,400,500,500]);r.pause(19000);const disk=r.checkpoint(19000);assert.ok(rec.validTouchCheckpoint(disk));
 const resumed=rec.createTouchRecorder(JSON.parse(JSON.stringify(disk)),3);assert.equal(resumed.touches,39);assert.equal(resumed.finishElapsed(29999),null);assert.ok(domain.validateTouchClip(resumed.finishElapsed(30000)));
 for(const version of [1,2]){const old=rec.createTouchRecorder(null,version);old.input([0,4,0,0,0]);old.pause(45000);const restored=rec.createTouchRecorder(old.checkpoint(45000),3);assert.equal(restored.finishElapsed(30000),null);assert.equal(restored.finishElapsed(60000).durationMs,60000);}
});
test('200ms Light holds are independent of 500ms counts; two arbitrary pointer IDs share one haptic clock; release and cancel stop',()=>{
 const s=tactile.createTouchHaptics();assert.equal(tactile.touchHapticEvent(s,0,257,0,0),'medium');
 assert.equal(tactile.advanceTouchHaptics(s,199),null);assert.equal(tactile.advanceTouchHaptics(s,200),'light');
 tactile.touchHapticEvent(s,0,289,250,250);assert.equal(s.pointers.length,2);assert.equal(tactile.advanceTouchHaptics(s,400),'light');
 tactile.touchHapticEvent(s,2,257,420,420);assert.equal(tactile.advanceTouchHaptics(s,600),'light');
 tactile.touchHapticEvent(s,3,289,601,601);assert.equal(tactile.advanceTouchHaptics(s,1000),null);
 for(const k of [4,5])assert.equal(tactile.touchHapticEvent(s,k,0,1000+k*200,1000+k*200),'soft');
 const held=rec.createTouchRecorder(null,3);held.input([0,0,0,500,500]);held.advance(1000);assert.equal(held.touches,3,'not six touches at 200ms');
});
test('record and replay request identical Medium/200ms Light/Soft without adding hearts or catch-up queues',()=>{
 const c=clip3(),s=playback.createTouchPlayback(),m=motion.createToyMotion(geometry),effects=[],hearts=[];
 for(let t=0;t<=1000;t+=20){const r=playback.advanceTouchPlayback(s,m,c,t,20,false);if(r.haptic)effects.push([t,r.haptic]);if(r.pulse)hearts.push(t);}
 assert.deepEqual(effects,[[0,'medium'],[200,'light'],[400,'light'],[600,'light'],[800,'light'],[1000,'light']]);assert.deepEqual(hearts,[0,500,1000]);
 playback.pauseTouchPlayback(s,true);const before=JSON.stringify(s);assert.equal(playback.advanceTouchPlayback(s,m,c,90000,16,false).haptic,null);assert.equal(JSON.stringify(s),before);
 playback.pauseTouchPlayback(s,false);playback.advanceTouchPlayback(s,m,c,100000,16,false);assert.equal(s.elapsed,1000);
 const stalled=playback.advanceTouchPlayback(s,m,c,120000,20000,false);assert.ok(stalled.haptic===null||stalled.haptic==='light','at most one current pulse, never the missed hundred');
 playback.advanceTouchPlayback(s,m,c,129000,16,false);assert.equal(s.done,true);assert.equal(s.elapsed,30000);assert.equal(s.count,60);
 const button={version:3,durationMs:30000,touches:2,events:[[0,4,0,0,0],[500,5,0,0,0]]},b=playback.createTouchPlayback();
 assert.equal(playback.advanceTouchPlayback(b,m,button,0,0,false).haptic,'soft');assert.equal(playback.advanceTouchPlayback(b,m,button,500,16,false).haptic,'soft');
});
test('countdown uses message duration, rounds up, clamps at zero and formats both old/new timelines',()=>{
 assert.equal(tactile.touchCountdown(30000,0),'00:30');assert.equal(tactile.touchCountdown(30000,1),'00:30');assert.equal(tactile.touchCountdown(30000,1000),'00:29');
 assert.equal(tactile.touchCountdown(60000,0),'01:00');assert.equal(tactile.touchCountdown(30000,40000),'00:00');
});
test('exact approved intro and all four quota/guide variants share one presentation source',()=>{
 assert.equal(copy.TOUCH_NOTE_INTRO,'Tap, rub, squeeze, and bonk your plushie. Every move is saved as a Touch Note and sent to your partner, so they can see and feel it through vibration in your room, just the way you played.');
 assert.deepEqual({...copy.touchNoteEntryCopy(true,false)},{body:'You’ve used your free Touch Note for this month. Get Plus to send one every day.',button:'Get Plus',footer:''});
 assert.deepEqual({...copy.touchNoteEntryCopy(true,true)},{body:'You’ve already sent a Touch Note today. Your next one unlocks tomorrow.',button:'OK',footer:''});
 for(const plus of [true,false]){const v=copy.touchNoteEntryCopy(false,plus);assert.equal(v.body,copy.TOUCH_NOTE_INTRO);assert.equal(v.button,'Start');assert.equal(v.footer,plus?'1 Touch Note left today.':'1 Touch Note left this month.');}
 for(const file of ['touch-note-entry.tsx','plushie-touch-screen.tsx'])assert.match(fs.readFileSync('apps/mobile/src/components/burrow/'+file,'utf8'),/touchNoteEntryCopy/);
});
test('v3 API negotiates read/seen independently, rejects protocol spoofing and keeps the original send writer',async()=>{
 const calls=[],route=load('apps/api/src/app/api/vnext/plushie-touch/route.js',{
  'next/server':{NextResponse:Response},'@novame/domain':domain,
  '@/lib/app-major-update':{authenticatedUserId:async()=> 'A',majorUpdateEnabled:async()=>true,appMajorUpdateServiceClient:()=>({rpc:async(name,args)=>{calls.push({name,args});return {data:{success:true,version:1}};}})},
  '@/lib/security-boundary':{securityRateLimit:async()=>{},securityFailure:()=>Response.json({}, {status:503})},
 },{URL,TextEncoder,Response});
 const id='11111111-1111-4111-8111-111111111111',pair='a'.repeat(32),get=p=>new Request(`https://isolated.invalid/api/vnext/plushie-touch?pair=${pair}&v=3${p}`);
 await route.GET(get(''));assert.equal(calls.at(-1).name,'plushie_touch_state_v3');await route.GET(get('&id='+id));assert.equal(calls.at(-1).name,'read_plushie_touch_v3');assert.equal(calls.at(-1).args.p_seen,false);
 const post=b=>route.POST(new Request('https://isolated.invalid/api/vnext/plushie-touch',{method:'POST',body:JSON.stringify(b)}));
 await post({action:'seen',protocol:3,pairVersion:pair,messageId:id});assert.equal(calls.at(-1).name,'read_plushie_touch_v3');
 const body={action:'send',partnerId:id,key:id,photoId:id,toyId:'toy',pairVersion:pair,localDate:'2026-10-29',clip:clip3()};
 assert.equal((await post({...body,protocol:2})).status,400);assert.equal((await post({...body,protocol:3})).status,200);assert.equal(calls.at(-1).name,'send_plushie_touch_v1');assert.equal(calls.at(-1).args.p_user,'A');
});

test('closing Plus quota keeps the same dialog content through the native fade',()=>{
 const h=hooks(),jsx=(type,props)=>({type,props}),routes=[];
 const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props.children)]:[];
 let meta={version:domain.TOUCH_RULES.version,hasPlus:true,sameDomain:true,remaining:0};
 const {TouchNoteEntry}=load('apps/mobile/src/components/burrow/touch-note-entry.tsx',{
  './touch-note-art':{HeartPicker:'Picker'},
  '@/lib/touch-notes':{useNotes:()=>({scope:'scope',failed:[],delta:0,meta:{period:'2026-12-01',reset:'2099-01-01',enabled:true,plus:meta.hasPlus,left:meta.remaining}}),noteScope:()=> 'scope',syncNotes:async()=>{},noteLeft:n=>n.meta.left},
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Text:'Text'},'@novame/domain':domain,
  'expo-router':{router:{push:route=>routes.push(route)}},'@react-navigation/native':{useIsFocused:()=>true},
  '@/components/ui/feedback-pressable':{Pressable:'Pressable'},
  '@/lib/partner-pairing':{requirePartner:()=>false},'@/lib/touch-note-presentation':copy,
  '@/lib/plushie-touch-store':{usePlushieTouches:()=>({scope:'scope',meta}),touchDraft:()=>null,touchRecording:()=>null,refreshPlushieTouch:async()=>{}},
  './touch-note-ui':{TouchNoteButton:'Button',TouchNoteDialog:'Dialog',TouchNoteIcon:'Icon',touchNoteStyles:{}},
  './touch-note-entry-label':{TouchNoteEntryLabel:'Label'},
 });
 const render=()=>nodes(h.render(()=>TouchNoteEntry({scope:'scope'})));
 render().find(n=>n.type==='Pressable').props.onPress();
 let tree=render();
 assert.equal(tree.find(n=>n.type==='Dialog').props.visible,true);
 tree.find(n=>n.type==='Button'&&n.props.label==='OK').props.onPress();
 meta={...meta,hasPlus:false,remaining:1};
 tree=render();
 assert.equal(tree.find(n=>n.type==='Dialog').props.visible,false);
 assert.ok(tree.some(n=>n.props.children===copy.touchNoteEntryCopyV7(true,true,false,'January 1').body));
 assert.ok(tree.some(n=>n.props.label==='OK'));
 assert.deepEqual(routes,[]);h.unmount();
});
