const {test}=require('node:test');const assert=require('node:assert/strict');
const {load,hooks,deferred,flush,clock}=require('./lifecycle-test-utils.cjs');
const jsx=(type,props)=>({type,props});
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.type?.name==='SurpriseAnimationPicker'?x.type(x.props):x.type==='FramePicker'?[
 load('packages/domain/src/surprise-collection.ts').SURPRISE_COLLECTION.map(row=>row.frame).map(id=>jsx('Pressable',{accessibilityLabel:id[0].toUpperCase()+id.slice(1)+' frame',onPress:()=>x.props.onSelect(id)})),
 jsx('Continue',{title:x.props.continueTitle,onPress:x.props.onContinue}),
]:x.props?.children),...(['PlaybackSurface','PlaybackOverlay'].includes(x.type)?nodes([
  x.props.showRain!==false&&jsx('Rain',{frame:x.props.frame,uri:x.props.uri,playing:x.props.playing,transparent:true}),
  jsx('Pressable',{accessibilityLabel:x.props.closeLabel??'Close surprise',onPress:x.props.onClose}),
]):[])]:[];
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
function harness(options={}){
 const checkout=require('./coin-purchase-test-mock.cjs')({manual:options.manual});
 const h=hooks(),writes=[],sends=[],alerts=[],listeners=[],opened=[],navigation=[],nativeCalls=[],modes=[],outbox=[],released=[],toasts=[];let keys=0;
 let identity,recordStatus={isRecording:false,durationMillis:0},recordUri='recorded.m4a',recorderReleased=false,playerReleased=false,statusFails=false,stopFails=options.stopReject??false;
 let stoppedGeneration=0;
 let focusStart,focusCleanup,focusReleases=0,hardwareBack;
 const draft={userId:A,partnerId:B,pairVersion:'a'.repeat(32),key:'fixed-key',frame:'head_bedazzled',...options.draft};
 const data={catalogComplete:options.catalogComplete??true,pairAccessVerified:options.verified??true,profile:{id:A},partner:{id:B,display_name:'Alex'},pairVersion:'a'.repeat(32),catalog:load('packages/domain/src/surprise-collection.ts').SURPRISE_COLLECTION.map(row=>row.frame).map(id=>({stable_id:'surprise:'+id,item_type:'surprise',price:300,plus_only:false})),wallet:{balance:options.balance??1000}};
 const audio={playing:false,isLoaded:true,currentTime:0,duration:12,didJustFinish:false,playbackState:'readyToPlay'};
 const player={play:()=>{if(playerReleased)throw Error('Player shared object released');nativeCalls.push('play');if(!options.nativeAck)audio.playing=true;},pause:()=>{if(playerReleased)throw Error('Player shared object released');audio.playing=false;},seekTo:async value=>{nativeCalls.push('seek:'+value);if(options.seek)await options.seek();audio.currentTime=value;audio.didJustFinish=false;}};
 const recorder={getStatus:()=>{nativeCalls.push('getStatus');if(recorderReleased||statusFails)throw Error('Recorder shared object released');return recordStatus;},
  prepareToRecordAsync:async()=>{nativeCalls.push('prepare');if(options.prepare)await options.prepare;},record:()=>{nativeCalls.push('record');recordStatus={isRecording:true,durationMillis:0};},
  stop:()=>{nativeCalls.push('stop');if(recorderReleased||options.stopSyncThrow)throw Error('Recorder shared object released');if(stopFails)return Promise.reject(Error('Stop rejected'));recordStatus={...recordStatus,isRecording:false};return Promise.resolve();},get uri(){if(recorderReleased)throw Error('Recorder shared object released');return recordUri;}};
 const app={currentState:'active',addEventListener:(_name,fn)=>{listeners.push(fn);return{remove(){const index=listeners.indexOf(fn);if(index>=0)listeners.splice(index,1);}};}};
 const appState=state=>{app.currentState=state;listeners.slice().forEach(fn=>fn(state));};
 const api={normalizeSurpriseDraftFiles:d=>d,SURPRISE_FRAMES:['head_bedazzled','bunny','flower','heart','birthday','star'],readSurpriseDraft:()=>draft,saveSurpriseDraft:next=>writes.push(next),clearSurpriseDraft:()=>{},keepSurpriseFile:async uri=>options.keepPhoto?options.keepPhoto(uri):'private/'+uri,releaseSurpriseFile:async uri=>released.push(uri),
  sendSurprise:async value=>{sends.push(value);return options.send?options.send(value):{id:'sent-id'};},loadSurpriseMedia:async()=>options.media?options.media():({photoUrl:'private/received.jpg',audioUrl:'private/voice.m4a'}),openSurprise:async id=>{opened.push(id);},surpriseTime:ms=>`0:${Math.floor(ms/1000)}`};
 const queueSend=async job=>{job.state='sending';try{const receipt=await api.sendSurprise(job.draft);job.state='sent';job.sentId=receipt.id;writes.push({...job.draft,sentId:receipt.id});}catch(error){job.state='failed';job.error=error.body?.error??error.message;job.failureStage=error.status===400?'send':'receipt';}};
 const module=load('apps/mobile/src/components/burrow/surprise-room-screen.tsx',{
    "./burrow-back-button":{BackIcon:'BackIcon',BurrowBackButton:'BackButton'},
  './studio-gift-screen':{StudioGiftScreen:'Studio'},'@/lib/studio-gifts':{useStudioRevision(){},studioRows:()=>[]},
  ...checkout.imports,
  '@/lib/surprise-photo-preparation':load('apps/mobile/src/lib/surprise-photo-preparation.ts',{'expo-image-manipulator':{SaveFormat:{WEBP:'webp'},manipulateAsync:async()=>({uri:'encoded.webp'})},'expo-file-system/legacy':{deleteAsync:async()=>{}},'react-native':{Image:{getSize:async()=>({width:512,height:512})}},'./surprise-api':api}),
  '@/lib/surprise-history-cache':{configureSurpriseHistory(){},canReadCachedSurprise:()=>true,cachedSurpriseHistory:()=>({items:options.cachedItems??options.items??[]}),useSurpriseHistoryRevision:()=>0},
  '@/lib/async-lifecycle':load('apps/mobile/src/lib/async-lifecycle.ts',{},options.timers??{}),
  '@/components/ui/screen-overlay':{ScreenOverlay:'Overlay'},
  '@/lib/speculative-preload':{stageSpeculativeJobs:jobs=>{const batch={jobs,cancelled:false};options.warm?.push(batch);return()=>{batch.cancelled=true;};}},
  '@/lib/prepared-burrow-images':{prepareBurrowImage:async()=>{}},
  '@/lib/surprise-preview':{prepareSurprisePreview:async()=>options.preview?options.preview():'portrait.png',releaseSurprisePreview:async()=>{},useSurprisePreview:()=> 'portrait.png'},
  '@/lib/burrow-products':load('apps/mobile/src/lib/burrow-products.ts'),
  '@/lib/partner-pairing':{requirePartner:()=>false},'@/lib/use-partner-entry-gate':{usePartnerEntryGate(){}},
  '@/lib/room-history-entry':{prepareSurpriseHistoryEntry:async()=>options.hasHistory??false},
  '@/lib/burrow-toast':{showBurrowToast:message=>toasts.push(message)},
  '@/lib/insufficient-coins':load('apps/mobile/src/lib/insufficient-coins.ts',{'expo-router':{router:{navigate:href=>navigation.push(href)}}}),
  '@/lib/use-page-back-gesture':{usePageBackGesture:value=>options.gestures?.push(value)},
  './coin-ui':{CoinLabel:'Text'},
  './surprise-composer-ui':{RecordingOrb:'Orb',SurpriseGiftbox:'Giftbox',SurpriseAction:'Action',SurpriseCard:'Card',SURPRISE_CREAM:'#FAF3E5',SURPRISE_INK:'#4A2917'},
  './surprise-audio-resources':{useSurpriseAudioResources:()=>{
   h.react.useEffect(()=>()=>{playerReleased=true;recorderReleased=true;},[]);
   return{player,audio,recorder,recording:recordStatus,resources:null};
  }},
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{ActivityIndicator:'Spinner',Alert:{alert:(...args)=>alerts.push(args)},AppState:app,BackHandler:{addEventListener:(_event,callback)=>{hardwareBack=callback;return{remove(){hardwareBack=undefined;}};}},Linking:{openSettings:async()=>{}},Platform:{OS:options.platform??'ios'},Pressable:'Pressable',ScrollView:'ScrollView',StyleSheet:{create:x=>x},Text:'Text',View:'View'},
  'expo-router':{router:{back:()=>navigation.push('back'),push:route=>navigation.push(route)},useLocalSearchParams:()=>({...options.params,...(options.params?.history==='1'&&{legacy:'1'})}),useFocusEffect:fn=>h.react.useEffect(()=>{focusStart=fn;focusCleanup=fn();return()=>{const cleanup=focusCleanup;focusCleanup=null;cleanup?.();};},[fn])},
  '@react-navigation/native':{usePreventRemove:()=>{}},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},'@expo/vector-icons':{Feather:'Icon'},
  '@/lib/android-recording-permission':{recordingPermissionCheckpoint:()=>options.noActivityGuard?null:stoppedGeneration,recordingPermissionCurrent:token=>token===stoppedGeneration},
  'expo-audio':{AudioModule:{getRecordingPermissionsAsync:async()=>{nativeCalls.push('permission-state');return{granted:options.alreadyGranted===true};},requestRecordingPermissionsAsync:async()=>{nativeCalls.push('permission');return options.requestPermission?options.requestPermission(app):{granted:options.permission!==false};}},RecordingPresets:{HIGH_QUALITY:{}},
   setAudioModeAsync:mode=>{modes.push(mode);if(options.modeSyncThrow)throw Error('Audio mode unavailable');return options.mode?options.mode(mode):Promise.resolve();},
   useAudioPlayer:()=>{h.react.useEffect(()=>()=>{playerReleased=true;},[]);return player;},useAudioPlayerStatus:()=>audio,
   useAudioRecorder:()=>{h.react.useEffect(()=>()=>{recorderReleased=true;},[]);return recorder;},useAudioRecorderState:()=>recordStatus},
  'expo-crypto':{randomUUID:()=> 'new-key-'+(++keys)},'@/lib/burrow-store':{useBurrow:()=>({data}),refreshBurrow:async()=>{}},
  '@/lib/onboarding-gifts':{readStarter:()=>options.intro,writeStarter:(_owner,patch)=>Object.assign(options.intro,patch)},
  '@/lib/session-lifecycle':{sessionEpoch:()=>1,subscribeSessionIdentity:fn=>{identity=fn;return()=>{};}},'@/lib/surprise-api':api,
  '@/lib/surprise-inbox':{useSurpriseInbox:()=>options.items??[],refreshSurpriseInbox:()=>options.refreshInbox?.()??Promise.resolve(),markSurpriseOpened:()=>{}},
  '@/shared/storage/artifacts':{deleteSurpriseDraftFiles:async()=>{}},'./burrow-music':{acquireBurrowAudioFocus:()=>()=>{focusReleases++;}},
  '@/lib/surprise-send-queue':{useSurpriseOutbox:()=>outbox,enqueueSurprise:draft=>{let job=outbox.find(j=>j.draft.key===draft.key);if(!job){job={draft,state:'queued'};outbox.push(job);}void queueSend(job);},retrySurpriseSend:key=>void queueSend(outbox.find(j=>j.draft.key===key)),surpriseSendFailure:job=>job.error,canEditRejectedSurprise:job=>job.state==='failed'&&job.failureStage==='send',reviseRejectedSurprise:key=>{const index=outbox.findIndex(j=>j.draft.key===key);if(index<0)return null;return{...outbox.splice(index,1)[0].draft,key:'revised-key',locked:false};}},
  '@/lib/surprise-preparation':{acquirePreparedSurpriseAudio:()=>options.noLease?undefined:options.lease??(options.prepared?{player,release(){}}:undefined),preparedSurprise:()=>options.prepared,prepareSurprisePlayback:async(_scope,item)=>({prepared:options.prepared??{item,media:await api.loadSurpriseMedia()},audioLease:options.lease??{player,release(){}}}),inspectSurpriseAudio:async()=>options.fileDuration??recordStatus.durationMillis??12000},
  '@/lib/surprise-media-cache':{pinSurpriseMedia:()=>()=>{}},
  './surprise-art':{SurprisePortrait:'Portrait'},'./surprise-camera':{SurpriseCamera:'Camera'},'./surprise-rain':{SurpriseRain:'Rain'},
  './surprise-playback-overlay':{SurprisePlaybackOverlay:'PlaybackOverlay',SurprisePlaybackSurface:'PlaybackSurface',SURPRISE_PLAYBACK_BACKGROUND:'#342044'},
  './surprise-history':{SurpriseHistory:'History'},
  './surprise-frame-picker':{SurpriseFramePicker:'FramePicker'},
  '@/lib/surprise-frame-assets':{SURPRISE_FRAME_OPTIONS:load('packages/domain/src/surprise-collection.ts').SURPRISE_COLLECTION.map(row=>row.frame).map(id=>({id})),surpriseFrameName:id=>id[0].toUpperCase()+id.slice(1)},
 },{Date,setTimeout:options.timers?.setTimeout??setTimeout,clearTimeout:options.timers?.clearTimeout??clearTimeout});
 const render=()=>h.render(()=>{const tree=options.params?.receive==='1'||options.params?.history==='1'?(()=>{const root=module.SurpriseRoomScreen();return typeof root.type==='function'?root.type(root.props):root;})():module.LegacySurpriseRoom({data,...(options.intro&&{intro:{back(){},done(){}}})});return tree.type===undefined&&Array.isArray(tree.props?.children)?tree.props.children.at(-1):tree;});
 const renderWithImage=()=>{let tree=render();if(!options.deferImage){const surfaces=nodes(tree).filter(n=>['PlaybackSurface','PlaybackOverlay'].includes(n.type));surfaces.forEach(n=>n.props.onReady?.());if(surfaces.length)tree=render();}return tree;};
 const find=(tree,predicate)=>nodes(tree).find(predicate);
 const title=(tree,value)=>find(tree,node=>value==='Preview'&&node.props?.accessibilityLabel==='Preview your surprise'||node.props?.title===value||(node.type==='Pressable'&&nodes(node.props?.children).some(child=>child.type==='Text'&&child.props?.children===value)));
 const action=(tree,label)=>find(tree,node=>node.props?.accessibilityLabel===label);
 const recordAction=(tree,label)=>{if(!action(tree,label)&&title(tree,'Retake photo')){title(tree,'Continue').props.onPress();tree=render();}return action(tree,label);};
 const discard=()=>{const count=alerts.length;for(let i=0;i<5&&alerts.length===count;i++){const tree=render(),camera=find(tree,n=>n.type==='Camera');if(camera)camera.props.onBack();else action(tree,'Back').props.onPress();}};
 return {h,render:renderWithImage,find,title,action,recordAction,discard,writes,sends,alerts,opened,navigation,audio,player,recorder,app,nativeCalls,modes,checkout,data,released,toasts,outbox,retry:()=>queueSend(outbox[0]),
  hardwareBack:()=>hardwareBack?.(),
  statusFailure:value=>{statusFails=value;},stopFailure:value=>{stopFails=value;},focusReleases:()=>focusReleases,
  blur:()=>{const cleanup=focusCleanup;focusCleanup=null;cleanup?.();},focus:()=>{focusCleanup=focusStart();},
  duration:ms=>{recordStatus={...recordStatus,durationMillis:ms};},appState,background:()=>{stoppedGeneration++;appState('background');},signOut:()=>identity()};
}
test('Android already-granted mic skips the OS permission activity and starts exactly once',async()=>{
 const h=harness({platform:'android',alreadyGranted:true,draft:{photoUri:'face.jpg'}});const start=h.recordAction(h.render(),'Start recording').props.onPress;
 start();start();await flush();assert.equal(h.nativeCalls.includes('permission'),false);
 assert.equal(h.nativeCalls.filter(v=>v==='prepare').length,1);assert.equal(h.nativeCalls.filter(v=>v==='record').length,1);h.h.unmount();
});
for(const order of ['resume-first','grant-first'])test(`Android visible OS mic prompt resumes safely (${order}), with no second tap`,async()=>{
 const timer=clock(),permission=deferred(),h=harness({platform:'android',draft:{photoUri:'face.jpg'},timers:timer.globals,requestPermission:()=>permission.promise});
 h.recordAction(h.render(),'Start recording').props.onPress();await flush();h.appState('background');
 if(order==='resume-first')h.appState('active');
 permission.resolve({granted:true});await flush();
 if(order==='grant-first'){assert.equal(h.nativeCalls.includes('record'),false);h.appState('active');}
 await flush();assert.equal(h.nativeCalls.filter(v=>v==='record').length,1);assert.equal(timer.timers.size,0);h.h.unmount();
});
for(const stop of ['home','blur','unmount','account'])test(`Android permission cannot revive recording after ${stop}`,async()=>{
 const permission=deferred(),h=harness({platform:'android',draft:{photoUri:'face.jpg'},requestPermission:()=>permission.promise});
 h.recordAction(h.render(),'Start recording').props.onPress();await flush();h.appState('background');
 if(stop==='home')h.background();else if(stop==='blur'){h.blur();h.focus();}else if(stop==='unmount')h.h.unmount();else h.signOut();
 h.appState('active');permission.resolve({granted:true});await flush();assert.equal(h.nativeCalls.includes('prepare'),false);assert.equal(h.sends.length,0);
 if(stop!=='unmount')h.h.unmount();
});
test('Surprise uses the full shared back button and equally-sized header actions in selection and preview',()=>{
 for(const draft of [{},{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}]){
  const h=harness({draft}),tree=h.render(),back=h.action(tree,'Back');
  assert.equal(back.type,'BackButton');assert.equal(back.props.light,!draft.photoUri);assert.equal(back.props.style,undefined);
  const header=nodes(tree).find(n=>Array.isArray(n.props?.children)&&n.props.children.includes(back));
  const right=header.props.children.at(-1);assert.equal(right.props.style.width,44);assert.equal(right.props.style.height,44);
  h.h.unmount();
 }
});
test('53 animation choices proceed to frozen photo and voice, then priced preview',async()=>{
 const h=harness();let tree=h.render();assert.equal(nodes(tree).filter(node=>/ frame$/.test(node.props?.accessibilityLabel??'')).length,53);
 h.title(tree,'Use This Frame').props.onPress();tree=h.render();await h.find(tree,node=>node.type==='Camera').props.onDone('cropped.jpg');
 tree=h.render();assert.ok(h.title(tree,'Retake photo'));h.title(tree,'Continue').props.onPress();tree=h.render();h.recordAction(tree,'Start recording').props.onPress();await flush();tree=h.render();h.duration(12000);tree=h.render();
 h.action(tree,'Stop recording').props.onPress();await flush();tree=h.render();assert.ok(h.title(tree,'Record again'));h.title(tree,'Continue').props.onPress();tree=h.render();assert.ok(h.title(tree,'Send the surprise'));assert.equal(h.sends.length,0);assert.equal(h.writes.at(-1).durationMs,12000);assert.ok(h.writes.at(-1).audioUri.startsWith('private/'));h.h.unmount();
});
test('only Surprise root screens can edge-pop; camera/voice creation use their internal Back steps',async()=>{
 const gestures=[],h=harness({gestures});let tree=h.render();assert.equal(gestures.at(-1),true);
 h.title(tree,'Use This Frame').props.onPress();tree=h.render();assert.equal(gestures.at(-1),false);
 h.find(tree,n=>n.type==='Camera').props.onBack();tree=h.render();assert.equal(gestures.at(-1),true);
 h.title(tree,'Use This Frame').props.onPress();tree=h.render();
 await h.find(tree,n=>n.type==='Camera').props.onDone('face.jpg');tree=h.render();assert.equal(gestures.at(-1),false);
 h.discard();h.alerts.at(-1)[2].find(b=>b.text==='Discard').onPress();h.render();assert.equal(gestures.at(-1),true);h.h.unmount();
});
for(const cancel of ['back','unmount','account'])test(`late photo persistence cannot reopen recording after ${cancel}`,async()=>{
 const saved=deferred(),h=harness({keepPhoto:()=>saved.promise});let tree=h.render();
 h.title(tree,'Use This Frame').props.onPress();tree=h.render();const camera=h.find(tree,node=>node.type==='Camera');
 const pending=camera.props.onDone('cropped.jpg');
 if(cancel==='back')camera.props.onBack();else if(cancel==='unmount')h.h.unmount();else h.signOut();
 saved.resolve('private/cropped.jpg');await pending;await flush();assert.equal(h.writes.length,0);
 if(cancel==='back'){tree=h.render();assert.ok(h.title(tree,'Use This Frame'));assert.equal(h.recordAction(tree,'Start recording'),undefined);}
 if(cancel!=='unmount')h.h.unmount();
});
test('optimistic send responds immediately; retry preserves exact key and cannot reopen the success card after Done',async()=>{
 let attempts=0;const h=harness({draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000},send:async()=>{if(++attempts===1)throw Error('timeout');return{id:'receipt'};}});
 let tree=h.render();h.title(tree,'Send the surprise').props.onPress();await flush();tree=h.render();assert.ok(h.title(tree,'Done'));await flush();tree=h.render();assert.equal(h.outbox[0].state,'failed');assert.equal(h.writes.at(-1).locked,true);
 h.title(tree,'Done').props.onPress();await h.retry();await flush();tree=h.render();assert.ok(h.title(tree,'Use This Frame'));assert.equal(h.title(tree,'Done'),undefined);assert.deepEqual(h.sends[0],h.sends[1]);h.h.unmount();
 assert.equal(h.checkout.offers.length,1,'only the confirmed Send authorizes the durable intent');
});
test('Send confirmation freezes one priced photo and selection; cancel spends nothing and confirm persists once',async()=>{
 const pending=deferred(),h=harness({manual:true,draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000,animationId:7},send:()=>pending.promise});
 const button=h.title(h.render(),'Send the surprise');button.props.onPress();button.props.onPress();
 assert.equal(h.checkout.offers.length,1);assert.equal(h.sends.length,0);assert.equal(h.checkout.offers[0].title,'Send Bedazzled for 300 coins?');
 assert.equal(h.checkout.offers[0].artwork.props.frame,'head_bedazzled');assert.equal(h.checkout.offers[0].artwork.props.transparentCenter,true);h.checkout.approval.resolve(true);await flush();
 assert.equal(h.sends.length,1);assert.equal(h.sends[0].animationId,10);assert.equal(h.sends[0].deliveryVersion,1);assert.ok(h.title(h.render(),'Done'));
 h.title(h.render(),'Done').props.onPress();pending.resolve({id:'sent'});await flush();h.render();assert.equal(h.title(h.render(),'Done'),undefined);h.h.unmount();
 const cancelled=harness({manual:true,draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}});
 h.title(cancelled.render(),'Send the surprise')?.props.onPress();cancelled.checkout.approval.resolve(false);await flush();assert.equal(cancelled.sends.length,0);cancelled.h.unmount();
});
test('recipient downloads on Receive, acknowledges only after playing, and pauses on background',async()=>{
 const item={id:'surprise-id',sender_id:B,recipient_id:A,frame:'heart',duration_ms:12000,opened_at:null};
 const h=harness({items:[item],params:{id:item.id,receive:'1'}});h.audio.isLoaded=false;h.render();await flush();let tree=h.render();assert.ok(h.find(tree,node=>node.type==='Rain'));assert.equal(h.opened.length,0);
 h.audio.isLoaded=true;tree=h.render();await flush();tree=h.render();assert.equal(h.opened[0],item.id);assert.equal(h.audio.playing,true);h.background();assert.equal(h.audio.playing,false);h.h.unmount();
});
test('prepared Home receive paints playback on its first render and starts audio without another Receive tap',async()=>{
 const item={id:'warm-gift',sender_id:B,recipient_id:A,frame:'heart',duration_ms:12000,opened_at:null};
 const h=harness({platform:'android',params:{id:item.id,receive:'1'},prepared:{item,media:{photoUrl:'local-face.jpg',audioUrl:'local-voice.m4a',portraitUri:'local-composite.png'}},media:()=>{throw Error('Must not download again');}});
 let tree=h.render();assert.equal(tree.type,'PlaybackSurface');assert.equal(tree.props.showRain,true);assert.equal(tree.props.portraitUri,'local-composite.png');
 await flush();tree=h.render();assert.equal(h.audio.playing,true);assert.deepEqual(h.nativeCalls,['play']);assert.equal(h.opened.length,1);
 assert.equal(tree.props.allowImplicitDismiss,true);assert.equal(tree.props.hideClose,true);assert.equal(h.audio.playing,true);
 h.action(tree,'Pause surprise').props.onPress();tree=h.render();assert.equal(h.audio.playing,false);
 h.action(tree,'Resume surprise').props.onPress();tree=h.render();assert.equal(h.audio.playing,true);
 h.audio.playing=false;h.audio.didJustFinish=true;h.render();tree=h.render();
 assert.equal(tree.props.allowImplicitDismiss,true);assert.equal(h.title(tree,'Done'),undefined);tree.props.onClose();assert.deepEqual(h.navigation,['back']);h.h.unmount();
});
test('cached media without a live player re-enters preparation and plays without leaving the room',async()=>{
 const item={id:'cached-no-player',sender_id:B,recipient_id:A,frame:'head_bedazzled',duration_ms:12000};
 const h=harness({params:{id:item.id,receive:'1'},noLease:true,prepared:{item,media:{photoUrl:'local-face',audioUrl:'local-voice'}},media:()=>{throw Error('Cached files must not download again');}});
 assert.equal(h.render().props.showRain,false);await flush();h.render();await flush();h.render();
 assert.equal(h.audio.playing,true);assert.equal(h.nativeCalls.filter(x=>x==='play').length,1);assert.deepEqual(h.navigation,[]);h.h.unmount();
});
test('a cached Window message waits for both the actual first frame and native audio without showing a loading screen',async()=>{
 const item={id:'window-receipt',sender_id:B,recipient_id:A,frame:'heart',duration_ms:12000,opened_at:null};
 const media=deferred();
 const h=harness({catalogComplete:false,cachedItems:[item],params:{id:item.id,receive:'1',windowPair:'a'.repeat(32)},
  refreshInbox:async()=>{throw Error('offline');},media:()=>media.promise,nativeAck:true,deferImage:true});
 assert.equal(h.render().type,'PlaybackSurface');await flush();let tree=h.render();
 assert.equal(tree.props.concealed,true);assert.ok(h.find(tree.props.pending,node=>node.props.accessibilityLabel==='Back to window'));
 assert.ok(!h.find(tree.props.pending,node=>node.props.accessibilityRole==='alert'));
 media.resolve({photoUrl:'local-face.jpg',audioUrl:'local-voice.m4a'});await flush();tree=h.render();
 assert.equal(tree.props.showRain,true);assert.equal(tree.props.concealed,true);assert.deepEqual(h.nativeCalls,[]);
 tree.props.onReady();h.render();await flush();tree=h.render();assert.deepEqual(h.nativeCalls,['play']);
 assert.equal(tree.props.concealed,true);assert.deepEqual(h.opened,[]);
 h.audio.playing=true;tree=h.render();assert.equal(tree.props.concealed,false);assert.deepEqual(h.opened,[item.id]);
 h.audio.playing=false;assert.equal(h.render().props.concealed,false,'pause keeps the revealed playback surface');h.h.unmount();
});
test('back cancels hidden Window preparation and a late first frame cannot start or mark it read',async()=>{
 const item={id:'window-preparing',sender_id:B,recipient_id:A,frame:'head_bedazzled',duration_ms:12000};
 const h=harness({params:{id:item.id,receive:'1',windowPair:'a'.repeat(32)},deferImage:true,
  prepared:{item,media:{photoUrl:'local-face',audioUrl:'local-voice'}}});
 const tree=h.render();assert.equal(tree.props.concealed,true);
 h.action(tree.props.pending,'Back to window').props.onPress();tree.props.onReady();h.render();await flush();
 assert.deepEqual(h.navigation,['back']);assert.deepEqual(h.nativeCalls,[]);assert.deepEqual(h.opened,[]);h.h.unmount();
});
test('leaving while a selected history clip prepares releases its late audio lease and never starts or marks it read',async()=>{
 const pending=deferred(),item={id:'late-history',sender_id:B,recipient_id:A,frame:'head_bedazzled',duration_ms:12000};let releases=0;
 const h=harness({params:{history:'1'},media:()=>pending.promise,lease:{player:{id:'late'},release(){releases++;}}});
 h.find(h.render(),n=>n.type==='History').props.onSelect(item);h.blur();pending.resolve({photoUrl:'face',audioUrl:'voice'});await flush();h.render();
 assert.equal(releases,1);assert.equal(h.nativeCalls.includes('play'),false);assert.equal(h.opened.length,0);h.h.unmount();
});
test('the small playback orb resumes an interrupted received message without restarting its rain or recording a second open',async()=>{
 const item={id:'warm-gift',sender_id:B,recipient_id:A,frame:'heart',duration_ms:12000,opened_at:null};
 const h=harness({params:{id:item.id,receive:'1'},prepared:{item,media:{photoUrl:'local-face.jpg',audioUrl:'local-voice.m4a'}}});
 h.render();await flush();h.render();await flush();h.render();h.audio.currentTime=3;h.background();h.appState('active');let tree=h.render();
 assert.equal(h.audio.playing,false);const session=tree.props.session;h.action(tree,'Resume surprise').props.onPress();tree=h.render();assert.equal(h.audio.playing,true);assert.equal(tree.props.session,session);assert.equal(h.opened.length,1);h.h.unmount();
});
test('late Android Activity auto-resume is paused until the next explicit Resume tap',async()=>{
 const item={id:'warm-gift',sender_id:B,recipient_id:A,frame:'heart',duration_ms:12000,opened_at:null};
 const h=harness({platform:'android',params:{id:item.id,receive:'1'},prepared:{item,media:{photoUrl:'face',audioUrl:'audio'}}});
 h.render();await flush();h.render();await flush();h.render();h.audio.currentTime=3;
 h.background();h.appState('active');h.render();h.audio.playing=true;h.render();assert.equal(h.audio.playing,false,'native auto-resume is not a user playback intent');
 let tree=h.render();h.action(tree,'Resume surprise').props.onPress();tree=h.render();assert.equal(h.audio.playing,true);assert.equal(h.audio.currentTime,3);assert.equal(h.opened.length,1);h.h.unmount();
});
test('replay at EOF seeks to zero on the current player; rapid Replay taps start only one animation/audio session',async()=>{
 const item={id:'warm-gift',sender_id:B,recipient_id:A,frame:'heart',duration_ms:12000,opened_at:null};
 const h=harness({params:{id:item.id,receive:'1'},prepared:{item,media:{photoUrl:'face',audioUrl:'audio'}}});h.render();await flush();h.render();
 h.audio.playing=false;h.audio.currentTime=12;h.audio.didJustFinish=true;h.render();let tree=h.render();
 const tap=h.title(tree,'Replay').props.onPress;tap();tap();await flush();h.render();await flush();tree=h.render();
 assert.equal(h.audio.currentTime,0);assert.equal(h.audio.playing,true);assert.equal(h.nativeCalls.filter(x=>x==='seek:0').length,1);assert.equal(h.nativeCalls.filter(x=>x==='play').length,2);assert.equal(h.opened.length,1);h.h.unmount();
});
for(const stage of ['mode','seek'])test('background and foreground cannot revive a cancelled playback startup during '+stage,async()=>{
 const pending=deferred(),h=harness({draft:{photoUri:'face',audioUri:'audio',durationMs:12000},...(stage==='mode'?{mode:()=>pending.promise}:{seek:()=>pending.promise})});
 if(stage==='seek')h.audio.currentTime=3;
 h.title(h.render(),'Preview').props.onPress();await flush();h.render();await flush();
 h.background();h.appState('active');pending.resolve();await flush();h.render();await flush();
 assert.equal(h.audio.playing,false);assert.equal(h.nativeCalls.filter(x=>x==='play').length,0);h.h.unmount();
});
test('mic permission denial keeps photo and never records or charges',async()=>{
 const h=harness({draft:{photoUri:'face.jpg'},permission:false});let tree=h.render();h.recordAction(tree,'Start recording').props.onPress();await flush();tree=h.render();assert.ok(h.recordAction(tree,'Start recording'));assert.equal(h.sends.length,0);assert.equal(h.alerts[0][0],'Microphone access needed');h.h.unmount();
});
test('granting microphone permission while iOS is inactive automatically starts once on returning active, without a second tap',async()=>{
 const timer=clock(),permission=deferred(),h=harness({draft:{photoUri:'face.jpg'},timers:timer.globals,requestPermission:()=>permission.promise});
 let tree=h.render();const start=h.recordAction(tree,'Start recording').props.onPress;start();h.appState('inactive');permission.resolve({granted:true});await flush();
 assert.equal(h.nativeCalls.includes('prepare'),false);start();await flush();assert.equal(h.nativeCalls.filter(x=>x==='permission').length,1);
 h.appState('active');await flush();tree=h.render();assert.ok(h.action(tree,'Stop recording'));
 assert.equal(h.nativeCalls.filter(x=>x==='record').length,1);assert.equal(timer.timers.size,0);
 h.appState('active');await flush();assert.equal(h.nativeCalls.filter(x=>x==='record').length,1);h.h.unmount();await flush();
});
for(const cancel of ['background','blur','unmount','account','timeout'])test(`microphone grant never starts a pending recording after ${cancel}`,async()=>{
 const timer=clock(),permission=deferred(),h=harness({draft:{photoUri:'face.jpg'},timers:timer.globals,requestPermission:()=>permission.promise});
 let tree=h.render();h.recordAction(tree,'Start recording').props.onPress();h.appState('inactive');permission.resolve({granted:true});await flush();
 if(cancel==='background')h.background();else if(cancel==='blur'){h.blur();h.focus();}else if(cancel==='unmount')h.h.unmount();else if(cancel==='account')h.signOut();else timer.advance(5000);
 h.appState('active');await flush();assert.equal(h.nativeCalls.includes('record'),false);assert.equal(h.nativeCalls.includes('prepare'),false);assert.equal(timer.timers.size,0);
 if(cancel!=='unmount')h.h.unmount();await flush();
});
test('backgrounding before permission resolves cannot later start a hidden recording',async()=>{
 const permission=deferred(),h=harness({draft:{photoUri:'face.jpg'},requestPermission:()=>permission.promise});let tree=h.render();
 h.recordAction(tree,'Start recording').props.onPress();h.background();h.appState('active');permission.resolve({granted:true});await flush();
 assert.equal(h.nativeCalls.includes('record'),false);h.h.unmount();await flush();
});
test('microphone foreground timeout releases the lock so a fresh explicit tap can record',async()=>{
 const timer=clock(),h=harness({draft:{photoUri:'face.jpg'},timers:timer.globals});let tree=h.render();
 h.recordAction(tree,'Start recording').props.onPress();h.appState('inactive');await flush();timer.advance(5000);await flush();h.appState('active');tree=h.render();
 h.recordAction(tree,'Start recording').props.onPress();await flush();assert.equal(h.nativeCalls.filter(x=>x==='record').length,1);h.h.unmount();await flush();
});
test('a confirmed sent draft reopens at frame selection, never a stale Sent page or a new paid send',()=>{const h=harness({draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000,locked:true,sentId:'receipt'}});const tree=h.render();assert.ok(h.title(tree,'Use This Frame'));assert.equal(h.title(tree,'Retry send · {coin} 300'),undefined);assert.equal(h.sends.length,0);h.h.unmount();});

test('unmount after Expo releases native objects never reads recorder status or throws',async()=>{
 const h=harness();h.render();assert.doesNotThrow(()=>h.h.unmount());await flush();
 assert.equal(h.nativeCalls.includes('getStatus'),false);assert.equal(h.nativeCalls.includes('stop'),false);
 assert.equal(h.focusReleases(),0);assert.equal(h.modes.length,0,'silent browsing does not configure the system audio session');
});
test('active recording unmount tolerates a synchronous native stop exception and releases audio focus',async()=>{
 const h=harness({draft:{photoUri:'face.jpg'}});let tree=h.render();h.recordAction(tree,'Start recording').props.onPress();await flush();
 assert.ok(h.nativeCalls.includes('record'));assert.doesNotThrow(()=>h.h.unmount());await flush();
 assert.ok(h.nativeCalls.includes('stop'));assert.equal(h.nativeCalls.includes('getStatus'),false);
 assert.equal(h.focusReleases(),1);assert.equal(h.modes.at(-1).allowsRecording,false);assert.equal(h.writes.length,0);
});
test('blur handles rejected stop promises without an unhandled rejection or stranded audio focus',async()=>{
 const h=harness({draft:{photoUri:'face.jpg'},stopReject:true});let tree=h.render();h.recordAction(tree,'Start recording').props.onPress();await flush();
 h.blur();await flush();assert.equal(h.focusReleases(),1);assert.equal(h.nativeCalls.includes('getStatus'),false);
 h.h.unmount();await flush();assert.equal(h.focusReleases(),1);
});
test('silent browsing does not touch an unavailable audio session during teardown',async()=>{
 const h=harness({modeSyncThrow:true});h.render();assert.doesNotThrow(()=>h.h.unmount());await flush();assert.equal(h.focusReleases(),0);assert.equal(h.modes.length,0);
});
test('native status failure while saving stays inside try/finally and unlocks a new recording',async()=>{
 const h=harness({draft:{photoUri:'face.jpg'}});let tree=h.render();h.recordAction(tree,'Start recording').props.onPress();await flush();h.duration(12000);tree=h.render();
 h.statusFailure(true);assert.doesNotThrow(()=>h.action(tree,'Stop recording').props.onPress());await flush();tree=h.render();
 assert.ok(nodes(tree).some(n=>n.props?.children==='Recording could not be saved. Please record again.'));
 assert.equal(h.recordAction(tree,'Start recording').props.disabled,false);assert.equal(h.writes.length,0);
 h.statusFailure(false);h.recordAction(tree,'Start recording').props.onPress();await flush();assert.equal(h.nativeCalls.filter(x=>x==='record').length,2);h.h.unmount();await flush();
});
test('failed native stop remains retryable and cannot save an incomplete recording',async()=>{
 const h=harness({draft:{photoUri:'face.jpg'},stopReject:true});let tree=h.render();h.recordAction(tree,'Start recording').props.onPress();await flush();h.duration(12000);tree=h.render();
 h.action(tree,'Stop recording').props.onPress();await flush();tree=h.render();assert.equal(h.action(tree,'Stop recording').props.disabled,false);assert.equal(h.writes.length,0);
 h.stopFailure(false);h.action(tree,'Stop recording').props.onPress();await flush();tree=h.render();
 assert.ok(h.title(tree,'Record again'));assert.equal(h.writes.at(-1).durationMs,12000);h.h.unmount();await flush();
});
test('late recorder preparation cannot start after blur and refocus',async()=>{
 const preparing=deferred(),h=harness({draft:{photoUri:'face.jpg'},prepare:preparing.promise});let tree=h.render();h.recordAction(tree,'Start recording').props.onPress();await flush();
 assert.ok(h.nativeCalls.includes('prepare'));h.blur();h.focus();preparing.resolve();await flush();
 assert.equal(h.nativeCalls.includes('record'),false);assert.equal(h.writes.length,0);h.h.unmount();await flush();
});

test('recorded preview plays the full clip; EOF keeps animation visible until a tap dismisses it and keeps Replay available',async()=>{
 const timer=clock(),h=harness({timers:timer.globals,draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}});
 let tree=h.render();h.title(tree,'Preview').props.onPress();await flush();h.render();await flush();let tree2=h.render();tree=tree2;
 assert.equal(h.find(tree,node=>node.type==='PlaybackOverlay').props.playing,true);
 timer.advance(3001);tree=h.render();assert.equal(h.find(tree,n=>n.type==='PlaybackOverlay').props.allowImplicitDismiss,true);assert.equal(h.audio.playing,true);
 h.audio.playing=false;h.audio.didJustFinish=true;h.render();tree=h.render();assert.ok(h.title(tree,'Replay'));assert.equal(h.title(tree,'Done'),undefined);const overlay=h.find(tree,n=>n.type==='PlaybackOverlay');assert.equal(overlay.props.playing,true);overlay.props.onClose();assert.equal(h.find(h.render(),n=>n.type==='PlaybackOverlay'),undefined);h.h.unmount();
});
test('discard confirmation keeps media on No, deletes photo/audio on Yes, and returns to frame selection',async()=>{
 const h=harness({draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}});
 h.discard();assert.equal(h.alerts.length,1);assert.equal(h.released.length,0);
 h.alerts[0][2].find(b=>b.style==='cancel').onPress();assert.ok(h.title(h.render(),'Record again'));assert.equal(h.writes.length,0);
 h.discard();h.alerts.at(-1)[2].find(b=>b.text==='Discard').onPress();await flush();
 assert.ok(h.title(h.render(),'Use This Frame'));assert.deepEqual(h.released,['face.jpg','voice.m4a']);assert.equal(h.sends.length,0);assert.deepEqual(h.navigation,[]);h.h.unmount();
});
test('photo confirmation Back prompts once about the photo only; Keep stays and Discard goes straight to selection, not camera',()=>{
 const h=harness({draft:{photoUri:'face.jpg'}});let tree=h.render();assert.ok(h.title(tree,'Retake photo'));
 h.action(tree,'Back').props.onPress();h.action(tree,'Back').props.onPress();assert.equal(h.alerts.length,1);
 assert.equal(h.alerts[0][0],'Discard this surprise?');assert.equal(h.alerts[0][1],'Your photo will not be saved.');
 h.alerts[0][2].find(b=>b.text==='Keep editing').onPress();tree=h.render();assert.ok(h.title(tree,'Retake photo'));assert.equal(h.released.length,0);
 h.action(tree,'Back').props.onPress();h.alerts.at(-1)[2].find(b=>b.text==='Discard').onPress();tree=h.render();
 assert.ok(h.title(tree,'Use This Frame'));assert.equal(h.find(tree,n=>n.type==='Camera'),undefined);assert.deepEqual(h.navigation,[]);
 assert.equal(h.writes.at(-1).photoUri,undefined);assert.equal(h.released.includes('face.jpg'),true);h.h.unmount();
});
for(const active of [false,true])test(`Record a message Back confirms at that page, including active recording (${active})`,async()=>{
 const h=harness({draft:{photoUri:'face.jpg'}});h.title(h.render(),'Continue').props.onPress();let tree=h.render();
 if(active){h.action(tree,'Start recording').props.onPress();await flush();tree=h.render();}
 h.action(tree,'Back').props.onPress();assert.equal(h.alerts.length,1);assert.match(h.alerts[0][1],/photo and voice recording/);
 h.alerts[0][2].find(b=>b.text==='Keep editing').onPress();tree=h.render();
 assert.ok(h.action(tree,active?'Stop recording':'Start recording'));assert.equal(h.nativeCalls.filter(x=>x==='stop').length,0);
 h.action(tree,'Back').props.onPress();h.alerts.at(-1)[2].find(b=>b.text==='Discard').onPress();tree=h.render();
 assert.ok(h.title(tree,'Use This Frame'));assert.equal(h.find(tree,n=>n.type==='Camera'),undefined);assert.equal(h.sends.length,0);
 await flush();if(active)assert.ok(h.nativeCalls.includes('stop'));assert.equal(h.writes.at(-1).audioUri,undefined);h.h.unmount();
});
test('discard while microphone permission is pending cannot later start recording or return to the abandoned page',async()=>{
 const permission=deferred(),h=harness({draft:{photoUri:'face.jpg'},requestPermission:()=>permission.promise});
 h.title(h.render(),'Continue').props.onPress();h.action(h.render(),'Start recording').props.onPress();
 h.action(h.render(),'Back').props.onPress();h.alerts.at(-1)[2].find(b=>b.text==='Discard').onPress();assert.ok(h.title(h.render(),'Use This Frame'));
 permission.resolve({granted:true});await flush();assert.equal(h.nativeCalls.includes('record'),false);
 assert.ok(h.title(h.render(),'Use This Frame'));h.h.unmount();
});
test('Oops preserves the draft across coin-shop focus changes; after top-up the original draft can be confirmed and sent',async()=>{
 const h=harness({manual:true,balance:100,draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}});
 h.title(h.render(),'Send the surprise').props.onPress();await flush();assert.deepEqual(h.navigation,['/(main)/insufficient-coins']);assert.equal(h.checkout.offers.length,0);
 h.blur();h.data.wallet.balance=600;h.focus();assert.ok(h.title(h.render(),'Preview'));
 h.title(h.render(),'Send the surprise').props.onPress();assert.equal(h.checkout.offers.length,1);assert.equal(h.sends.length,0);h.checkout.approval.resolve(true);await flush();assert.equal(h.sends.length,1);
 const tree=h.render();assert.ok(h.title(tree,'Done'));h.title(tree,'Done').props.onPress();assert.ok(h.title(h.render(),'Use This Frame'));assert.equal(h.writes.at(-1).photoUri,undefined);h.h.unmount();
});
test('definitive server insufficient balance returns the immutable rejected draft to checkout and reuses Oops',async()=>{
 const h=harness({draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000},send:async()=>{throw{status:400,body:{error:'insufficient_balance'}};}});
 h.title(h.render(),'Send the surprise').props.onPress();await flush();h.render();const tree=h.render();
 assert.deepEqual(h.navigation,['/(main)/insufficient-coins']);assert.ok(h.title(tree,'Send the surprise'));assert.equal(h.sends.length,1);assert.equal(h.released.length,0);h.h.unmount();
});
test('recipient rain is audio-driven, never stopped by the three-second demo timer',async()=>{
 const timer=clock(),item={id:'surprise-id',sender_id:B,recipient_id:A,frame:'heart',duration_ms:12000,opened_at:null};
 const h=harness({timers:timer.globals,items:[item],params:{id:item.id,receive:'1'}});h.render();await flush();h.render();await flush();let tree=h.render();
 timer.advance(3000);tree=h.render();assert.equal(h.find(tree,node=>node.type==='Rain').props.playing,true);assert.equal(h.find(tree,node=>node.type==='Rain').props.transparent,true);
 h.audio.didJustFinish=true;tree=h.render();tree=h.render();assert.ok(h.title(tree,'Replay'));h.h.unmount();
});
test('recorded preview keeps the original composer under its rain overlay, then closes without changing/charging the draft',async()=>{
  const h=harness({draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}});
  h.title(h.render(),'Preview').props.onPress();await flush();h.render();let tree=h.render();
  assert.equal(h.find(tree,n=>n.type==='PlaybackOverlay').props.allowImplicitDismiss,true);
  assert.ok(nodes(tree).some(n=>n.type==='View'&&n.props.importantForAccessibility==='no-hide-descendants'));
  assert.ok(h.title(tree,'Send the surprise'),'real original preview remains below');
  h.action(tree,'Close surprise').props.onPress();tree=h.render();
  assert.equal(h.find(tree,n=>n.type==='PlaybackOverlay'),undefined);assert.equal(h.audio.playing,false);
  assert.ok(h.title(tree,'Send the surprise'));assert.equal(h.writes.length,0);assert.equal(h.sends.length,0);h.h.unmount();
});
test('Home receive never paints a brown composer or leaks the sender draft during loading, playing or replay',async()=>{
  const pending=deferred(),item={id:'surprise-id',sender_id:B,recipient_id:A,frame:'heart',duration_ms:12000,opened_at:null};
  const h=harness({items:[item],params:{id:item.id,receive:'1'},media:()=>pending.promise,
    draft:{photoUri:'my-own-draft.jpg',audioUri:'my-own-voice.m4a',durationMs:12000}});
  let tree=h.render();assert.equal(tree.type,'PlaybackSurface');assert.equal(tree.props.showRain,false);
  assert.equal(tree.props.uri,undefined);assert.equal(h.find(tree,n=>n.type==='FramePicker'),undefined);
  assert.equal(h.audio.playing,false);h.render();
  pending.resolve({photoUrl:'received-face.jpg',audioUrl:'received-voice.m4a'});await flush();h.render();await flush();tree=h.render();
  assert.equal(tree.type,'PlaybackSurface');assert.equal(tree.props.uri,'received-face.jpg');assert.equal(tree.props.playing,true);
  h.audio.didJustFinish=true;h.render();tree=h.render();assert.equal(tree.type,'PlaybackSurface');assert.ok(h.title(tree,'Replay'));
  h.action(tree,'Close surprise').props.onPress();assert.deepEqual(h.navigation,['back']);assert.equal(h.audio.playing,false);h.h.unmount();
});
test('closing Home surprise during pending media stops future autoplay and never changes the draft',async()=>{
  const pending=deferred(),item={id:'surprise-id',sender_id:B,recipient_id:A,frame:'heart',duration_ms:12000,opened_at:null};
  const h=harness({items:[item],params:{id:item.id,receive:'1'},media:()=>pending.promise});
  let tree=h.render();h.render();h.action(tree,'Close surprise').props.onPress();assert.deepEqual(h.navigation,['back']);h.blur();
  pending.resolve({photoUrl:'late-face.jpg',audioUrl:'late-voice.m4a'});await flush();tree=h.render();
  assert.equal(tree.props.showRain,false);assert.equal(h.audio.playing,false);assert.equal(h.opened.length,0);assert.equal(h.writes.length,0);h.h.unmount();
});
test('history has its own top-right entry and replay returns to history, not the create flow',async()=>{
 const entry=harness({hasHistory:true});entry.action(entry.render(),'Surprise history').props.onPress();await flush();
 assert.equal(entry.navigation[0].params.history,'1');entry.h.unmount();
 const h=harness({params:{history:'1'}});let tree=h.render();
 const history=h.find(tree,node=>node.type==='History');assert.ok(history);
 history.props.onSelect({id:'surprise-id',sender_id:B,recipient_id:A,frame:'head_bedazzled',duration_ms:12000});await flush();tree=h.render();
 const playback=h.find(tree,n=>n.type==='PlaybackOverlay');assert.equal(playback.props.allowImplicitDismiss,true);
 assert.ok(h.title(tree,'Replay'));playback.props.onClose();tree=h.render();assert.ok(h.find(tree,node=>node.type==='History'));h.h.unmount();
});
test('back during cold history preparation releases its lock so the same row remains playable on a later visit',async()=>{
 const pending=deferred(),item={id:'cold-gift',sender_id:B,recipient_id:A,frame:'head_bedazzled',duration_ms:12000},h=harness({params:{history:'1'},media:()=>pending.promise});
 let tree=h.render();h.find(tree,n=>n.type==='History').props.onSelect(item);h.render();
 h.action(h.render(),'Back').props.onPress();h.blur();h.focus();tree=h.render();
 h.find(tree,n=>n.type==='History').props.onSelect(item);pending.resolve({photoUrl:'face',audioUrl:'voice'});await flush();h.render();await flush();tree=h.render();
 assert.equal(h.find(tree,n=>n.type==='PlaybackOverlay').props.allowImplicitDismiss,true);assert.equal(h.audio.playing,true);h.h.unmount();
});
test('empty Surprise history does not navigate and shows the shared toast',async()=>{
 const h=harness();h.action(h.render(),'Surprise history').props.onPress();await flush();
 assert.deepEqual(h.navigation,[]);assert.deepEqual(h.toasts,['No history yet']);h.h.unmount();
});
test('changing the frame discards the mismatched photo and requires a new aligned photo',()=>{
 const h=harness({draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}});let tree=h.render();
 h.discard();h.alerts.at(-1)[2].find(b=>b.text==='Discard').onPress();tree=h.render();
 h.action(tree,'Head_holo_crush frame').props.onPress();tree=h.render();assert.equal(h.writes.at(-1).photoUri,undefined);
 h.title(tree,'Use This Frame').props.onPress();tree=h.render();assert.ok(h.find(tree,node=>node.type==='Camera'));h.h.unmount();
});

test('rapid taps cannot start a second microphone session before recorder state catches up',async()=>{
 const h=harness({draft:{photoUri:'face.jpg'}});let tree=h.render();const start=h.recordAction(tree,'Start recording').props.onPress;
 start();await flush();start();await flush();assert.equal(h.nativeCalls.filter(call=>call==='record').length,1);h.h.unmount();await flush();
});
test('Surprise low balance opens Oops before uploads, leaving the photo and voice draft intact',async()=>{
 const h=harness({balance:299,draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}}),tree=h.render();
 h.title(tree,'Send the surprise').props.onPress();await flush();
 assert.deepEqual(h.navigation,['/(main)/insufficient-coins']);assert.equal(h.sends.length,0);assert.equal(h.writes.length,0);
 assert.ok(h.title(h.render(),'Send the surprise'));h.h.unmount();
});
test('background balance rejection stays a saved failed job, without forcing navigation or changing its retry key',async()=>{
 const h=harness({draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000},send:async()=>{throw {body:{error:'insufficient_balance'}};}});
 h.title(h.render(),'Send the surprise').props.onPress();await flush();const tree=h.render();
 assert.deepEqual(h.navigation,[]);assert.equal(h.outbox[0].state,'failed');assert.ok(h.title(tree,'Done'));
 assert.equal(h.writes.at(-1).key,'fixed-key');assert.equal(h.writes.at(-1).photoUri,'face.jpg');assert.equal(h.writes.at(-1).audioUri,'voice.m4a');h.h.unmount();
});

test('native playback waits for the actual canvas image, never an unrelated image prefetch',async()=>{
 const item={id:'visual-gift',sender_id:B,recipient_id:A,frame:'head_bedazzled',duration_ms:12000};
 const h=harness({deferImage:true,params:{id:item.id,receive:'1'},prepared:{item,media:{photoUrl:'face',audioUrl:'voice',portraitUri:'composite'}}});
 let tree=h.render();await flush();tree=h.render();assert.equal(h.nativeCalls.includes('play'),false);assert.equal(h.opened.length,0);
 tree.props.onReady();h.render();await flush();h.render();assert.equal(h.audio.playing,true);assert.equal(h.opened.length,1);h.h.unmount();
});
test('a native play command without a playing acknowledgement times out in place and a fresh Replay recovers',async()=>{
 const timer=clock(),item={id:'silent-first',sender_id:B,recipient_id:A,frame:'head_bedazzled',duration_ms:12000};
 const h=harness({timers:timer.globals,params:{id:item.id,receive:'1'},prepared:{item,media:{photoUrl:'face',audioUrl:'voice'}}});
 h.player.play=()=>h.nativeCalls.push('no-ack');h.render();await flush();h.render();assert.equal(h.nativeCalls.filter(x=>x==='no-ack').length,1);
 timer.advance(15001);await flush();let tree=h.render();assert.ok(h.title(tree,'Replay'));assert.equal(h.audio.playing,false);assert.equal(h.opened.length,0);
 h.player.play=()=>{h.nativeCalls.push('play');h.audio.playing=true;};h.title(tree,'Replay').props.onPress();await flush();h.render();await flush();h.render();
 assert.equal(h.audio.playing,true);assert.equal(h.navigation.length,0);assert.equal(h.opened.length,1);h.h.unmount();
});
test('a hung preparation restores the history row and releases its late lease, without requiring exit/reentry',async()=>{
 const timer=clock(),pending=deferred(),item={id:'slow-preparation',sender_id:B,recipient_id:A,frame:'head_bedazzled',duration_ms:12000};let release=0;
 const h=harness({timers:timer.globals,params:{history:'1'},media:()=>pending.promise,lease:{player:{},release(){release++;}}});
 h.find(h.render(),n=>n.type==='History').props.onSelect(item);h.render();timer.advance(15001);await flush();let tree=h.render(),list=h.find(tree,n=>n.type==='History');
 assert.equal(list.props.openingId,null);assert.match(list.props.error,/Retry/);pending.resolve({photoUrl:'face',audioUrl:'voice'});await flush();h.render();assert.equal(release,1);assert.equal(h.audio.playing,false);assert.equal(h.opened.length,0);h.h.unmount();
});

test('a removed or excess received link stops its spinner instead of waiting forever',async()=>{
 const h=harness({params:{id:'expired-gift',receive:'1'}});h.render();await flush();const tree=h.render();
 assert.equal(h.find(tree,n=>n.type==='Spinner'),undefined);assert.ok(h.find(tree,n=>n.type==='Text'&&String(n.props.children).includes('no longer available')));assert.equal(h.opened.length,0);h.h.unmount();
});
test('a late canvas callback from the preceding play cannot ready or overwrite a new replay session',async()=>{
 const item={id:'visual-replay',sender_id:B,recipient_id:A,frame:'head_bedazzled',duration_ms:12000};
 const h=harness({deferImage:true,params:{id:item.id,receive:'1'},prepared:{item,media:{photoUrl:'face',audioUrl:'voice'}}});
 const first=h.render();first.props.onReady();h.render();await flush();h.render();assert.equal(h.nativeCalls.filter(x=>x==='play').length,1);
 h.audio.playing=false;h.audio.currentTime=12;h.audio.didJustFinish=true;h.render();let tree=h.render();h.title(tree,'Replay').props.onPress();await flush();tree=h.render();
 first.props.onReady();h.render();await flush();assert.equal(h.nativeCalls.filter(x=>x==='play').length,1);
 tree.props.onReady();h.render();await flush();h.render();assert.equal(h.nativeCalls.filter(x=>x==='play').length,2);h.h.unmount();
});
test('closing a Sent replay preserves the Sent tab instead of remounting Received',async()=>{
 const h=harness({params:{history:'1'}});let list=h.find(h.render(),n=>n.type==='History');list.props.onTabChange('sent');
 list=h.find(h.render(),n=>n.type==='History');assert.equal(list.props.initialTab,'sent');list.props.onSelect({id:'sent-gift',sender_id:A,recipient_id:B,frame:'head_bedazzled',duration_ms:12000});await flush();h.render();await flush();
 h.action(h.render(),'Close surprise').props.onPress();list=h.find(h.render(),n=>n.type==='History');assert.equal(list.props.initialTab,'sent');h.h.unmount();
});

for(const platform of ['ios','android'])test(`${platform} preserves the new scene ID through preview, send, receive and both histories`,async()=>{
 const item={id:'love-gift',sender_id:B,recipient_id:A,frame:'head_brain_full_of_you',duration_ms:12000,animation_id:32};
 const sender=harness({platform,draft:{frame:item.frame,photoUri:'face.webp',audioUri:'voice.m4a',durationMs:12000,animationId:32}});
 sender.title(sender.render(),'Preview').props.onPress();await flush();
 assert.equal(sender.find(sender.render(),n=>n.type==='PlaybackOverlay').props.animationId,32);
 sender.action(sender.render(),'Close surprise').props.onPress();
 sender.title(sender.render(),'Send the surprise').props.onPress();await flush();
 assert.equal(sender.sends[0].animationId,32);assert.equal(sender.sends[0].frame,item.frame);sender.h.unmount();

 const receiver=harness({platform,items:[item],params:{id:item.id,receive:'1'}});
 receiver.render();await flush();assert.equal(receiver.find(receiver.render(),n=>n.type==='PlaybackSurface').props.animationId,32);
 await flush();receiver.render();
 assert.deepEqual(receiver.opened,[item.id]);receiver.h.unmount();

 for(const direction of ['received','sent']){
  const history=harness({platform,params:{history:'1'}});
  let list=history.find(history.render(),n=>n.type==='History');list.props.onTabChange(direction);
  list=history.find(history.render(),n=>n.type==='History');list.props.onSelect(direction==='received'?item:{...item,sender_id:A,recipient_id:B});
  await flush();history.render();await flush();
  assert.equal(history.find(history.render(),n=>n.type==='PlaybackOverlay').props.animationId,32);
  history.h.unmount();
 }
});
test('first-step animation choice persists its exact product/ID and survives camera, voice, preview and confirmation cancellation',async()=>{
 const h=harness({manual:true});let t=h.render();const picker=h.find(t,n=>n.type==='FramePicker');picker.props.onSelect('head_holo_crush');assert.equal(h.writes.at(-1).animationId,11);
 h.title(h.render(),'Use This Frame').props.onPress();t=h.render();await h.find(t,n=>n.type==='Camera').props.onDone('head.webp');t=h.render();h.title(t,'Continue').props.onPress();h.recordAction(h.render(),'Start recording').props.onPress();await flush();h.duration(12000);h.action(h.render(),'Stop recording').props.onPress();await flush();h.title(h.render(),'Continue').props.onPress();
 const checkout=h.find(h.render(),n=>n.type?.name==='SurpriseAnimationPicker');
 const checkoutView=checkout.type(checkout.props);
 assert.ok(checkoutView.props.children.every(child=>typeof child!=='string'&&typeof child!=='number'),'The checkout View must not receive raw text, including whitespace');
 h.title(h.render(),'Preview').props.onPress();await flush();t=h.render();assert.equal(h.find(t,n=>n.type==='PlaybackOverlay').props.animationId,11);h.action(t,'Close surprise').props.onPress();h.title(h.render(),'Send the surprise').props.onPress();assert.equal(h.sends.length,0);h.checkout.approval.resolve(false);await flush();assert.equal(h.sends.length,0);assert.equal(h.writes.at(-1).animationId,11);h.h.unmount();
});
for(const cancel of ['blur','account','unmount'])test(`confirmation cannot send after ${cancel}; focus cancellation releases the selector`,async()=>{
 const h=harness({manual:true,draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}});
 h.title(h.render(),'Send the surprise').props.onPress();assert.equal(h.sends.length,0);
 if(cancel==='blur'){h.blur();h.focus();}else if(cancel==='account')h.signOut();else h.h.unmount();
 h.checkout.approval.resolve(true);await flush();assert.equal(h.sends.length,0);
 if(cancel==='blur'){const picker=h.find(h.render(),n=>n.type?.name==='SurpriseAnimationPicker');assert.equal(picker.props.disabled,false);}
 if(cancel!=='unmount')h.h.unmount();
});
test('sender preview has a bounded preparation and retries in place without sending',async()=>{
 const timer=clock(),pending=deferred();let calls=0;
 const h=harness({timers:timer.globals,preview:()=>++calls===1?pending.promise:Promise.resolve('ready.png'),draft:{photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}});
 h.title(h.render(),'Preview').props.onPress();await flush();let tree=h.render();
 assert.equal(h.find(tree,n=>n.type?.name==='SurpriseAnimationPicker').props.preparing,true);
 timer.advance(15001);await flush();tree=h.render();assert.match(h.find(tree,n=>n.type?.name==='SurpriseAnimationPicker').props.error,/Preview could not start/);
 assert.equal(h.find(tree,n=>n.type?.name==='SurpriseAnimationPicker').props.disabled,false);
 h.title(tree,'Preview').props.onPress();await flush();tree=h.render();assert.ok(h.find(tree,n=>n.type==='PlaybackOverlay'));assert.equal(h.sends.length,0);
 pending.resolve('late.png');await flush();assert.ok(h.find(h.render(),n=>n.type==='PlaybackOverlay'));h.h.unmount();
});
for(const id of [1,6])test(`retired animation ${id}: editable draft adopts the first head animation; frozen intent and received history retain original playback`,async()=>{
 for(const locked of [false,true]){
  const h=harness({draft:{animationId:id,locked,photoUri:'face.jpg',audioUri:'voice.m4a',durationMs:12000}});
  h.title(h.render(),'Preview').props.onPress();await flush();let tree=h.render();assert.equal(h.find(tree,n=>n.type==='PlaybackOverlay').props.animationId,locked?id:10);
  h.action(tree,'Close surprise').props.onPress();tree=h.render();h.title(tree,'Send the surprise').props.onPress();await flush();assert.equal(h.sends[0].animationId,locked?id:10);h.h.unmount();
 }
 const item={id:'retired-'+id,sender_id:B,recipient_id:A,frame:'head_bedazzled',duration_ms:12000,animation_id:id};
 const h=harness({params:{id:item.id,receive:'1'},prepared:{item,media:{photoUrl:'face',audioUrl:'voice'}}});assert.equal(h.render().props.animationId,id);h.h.unmount();
});

test('next-step preparation follows the active Surprise flow and cancels on blur/background',async()=>{
 const warm=[],h=harness({warm});let tree=h.render();
 assert.equal(warm.at(-1).jobs.length,0,'picker owns selected first-picture preparation without duplicate room jobs');
 const pickerBatch=warm.at(-1);h.title(tree,'Use This Frame').props.onPress();tree=h.render();
 assert.equal(pickerBatch.cancelled,true);assert.equal(warm.at(-1).jobs.length,0,'camera does not warm unrelated pages');
 await h.find(tree,n=>n.type==='Camera').props.onDone('face.jpg');tree=h.render();
 assert.equal(warm.at(-1).jobs.length,2,'photo review prepares selected portrait and next gift');
 assert.ok(h.find(tree,n=>n.type==='Orb'&&n.props.running===false));
 assert.equal(h.action(tree,'Start recording'),undefined,'hidden pre-mounted orb is not an accessible recording action');
 assert.equal(h.nativeCalls.includes('permission'),false);assert.equal(h.nativeCalls.includes('record'),false);
 const photoBatch=warm.at(-1);h.title(tree,'Continue').props.onPress();tree=h.render();
 assert.equal(photoBatch.cancelled,true);assert.ok(h.action(tree,'Start recording'));
 const recordBatch=warm.at(-1);h.blur();h.render();assert.equal(recordBatch.cancelled,true);
 h.focus();h.render();const activeBatch=warm.at(-1);h.background();h.render();assert.equal(activeBatch.cancelled,true);
 h.h.unmount();assert.ok(warm.every(batch=>batch.cancelled));
});

test('onboarding confirms a local surprise without charging or sending before pairing',async()=>{
 const intro={surprise:{userId:A,partnerId:'',pairVersion:'',key:'intro-key',frame:'head_pov_you_miss_me',animationId:17,photoUri:'private/photo.webp',audioUri:'private/audio.m4a',durationMs:12000}};
 const h=harness({intro,balance:0,verified:false});
 const view=h.render();
 assert.ok(h.action(view,'Preview surprise'));
 h.title(view,'Send when paired').props.onPress();
 await flush();
 assert.equal(intro.submitted,true);
 assert.equal(intro.surprise.animationId,17);
 assert.equal(intro.surprise.key,'intro-key');
 assert.equal(h.sends.length,0);
 assert.equal(h.outbox.length,0);
 assert.ok(h.alerts.some(([title])=>title==='Your surprise is ready!'));
 h.h.unmount();
});
