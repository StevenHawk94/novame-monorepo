const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict'), ts = require('typescript');
function load(file, imports = {}, globals = {}) {
  // Native wallet/queue boundaries added by the unified wallet. Keep old
  // component tests isolated; explicit implementations always take precedence.
  let coinSeams;
  const coinFeedback={start(){},stop(){}};
  const module = { exports: {} };
  const source = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, console, AbortController, setTimeout, clearTimeout, setInterval, clearInterval,
    require(name) {
      if(name==='@/lib/page-view-state'&&!imports[name])return load('apps/mobile/src/lib/page-view-state.ts',{
        './session-lifecycle':imports['@/lib/session-lifecycle']??{subscribeSessionIdentity(){},sessionEpoch:()=>0,sessionUserId:()=>null}
      });
      if(name==='./display-refresh')return load('apps/mobile/src/lib/display-refresh.ts',{},globals);
      if(name==='./home-request-trace')return load('apps/mobile/src/lib/home-request-trace.ts',{},globals);
      if(['./plushie-room-layout','@/lib/plushie-room-layout'].includes(name))return {...load('apps/mobile/src/lib/plushie-room-layout.ts'),...(imports[name]??{})};
      if(['./room-photo-presentation','@/lib/room-photo-presentation'].includes(name)&&!Object.hasOwn(imports,name))return load('apps/mobile/src/lib/room-photo-presentation.ts',{
        './session-lifecycle':imports['./session-lifecycle']??imports['@/lib/session-lifecycle']??{sessionUserId:()=>null},
      });
      if(['./couple-journal','@/lib/couple-journal'].includes(name)&&Object.hasOwn(imports,name))return{localCoupleJournal:()=>null,coupleJournalDisplayVersion:()=>undefined,rememberCoupleJournalRead(){},invalidateCoupleJournalDisplay(){},...imports[name]};
      if(['./notification-preferences','@/lib/notification-preferences'].includes(name)&&Object.hasOwn(imports,name))return{ensureNotificationDefaults:()=>true,...imports[name]};
      if(name==='next/server'&&Object.hasOwn(imports,name))return{after(){},...imports[name]};
      if(name==='../shared/storage/keys'&&Object.hasOwn(imports,name))return {kPersonalRoomEdits:{keyFor:owner=>'personal-room-edits:'+owner},kShopPurchases:{name:'burrow.shop-purchases.v1'},kLoveNoteOutbox:{keyFor:owner=>'love-note-outbox:'+owner},kFramePhotoOutbox:{keyFor:owner=>'frame-outbox:'+owner},kPlushiePhotoOutbox:{keyFor:owner=>'plushie-outbox:'+owner},...imports[name]};
      if(name==='./coin-reward-store'&&file.endsWith('burrow-store.ts')&&Object.hasOwn(imports,name))return{
        projectCoinSpend(){},settleCoinSpend(){},rejectCoinSpend(){},getCoinRewardSnapshot:()=>({balance:null}),...imports[name]};
      if(['./ui-idle','@/lib/ui-idle'].includes(name)&&Object.hasOwn(imports,name))return {yieldToUi:async()=>{},...imports[name]};
      // Old route fixtures isolate the host control, not shared tactile/audio
      // behavior. Dedicated interaction-feedback tests exercise the real adapters.
      if(['./haptics','@/lib/haptics'].includes(name)&&Object.hasOwn(imports,name))return {
        withSoftPress:action=>action(),...imports[name],
        haptics:{soft:imports[name].haptics?.light??(()=>Promise.resolve()),touchImpact:style=>(imports[name].haptics?.[style]??imports[name].haptics?.touchPulse??(()=>Promise.resolve()))(),...imports[name].haptics},
      };
      if(name==='@/lib/moments-cache'&&imports[name]?.momentsCache)return {momentsCache:{localDisplay:()=>null,...imports[name].momentsCache}};
      if(name==='./burrow-cache'&&Object.hasOwn(imports,name))return{persistBurrowNotificationIndex(){},...imports[name]};
      if(name==='./update-badge'||name==='../burrow/update-badge')return {
        ...load('apps/mobile/src/components/burrow/update-badge.tsx',{'react-native':{StyleSheet:{create:x=>x},Text:'Text',View:'View'},'react/jsx-runtime':{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})},'@/lib/burrow-attention':{badgeLabel:count=>count>0?(count>9?'9+':String(count)):null}}),
        ...(imports[name]??{UpdateBadge:'UpdateBadge'}),
      };
      if(['@/lib/adventure-journal-jobs','./adventure-journal-jobs'].includes(name)&&Object.hasOwn(imports,name))return {readAdventureJournalJob:()=>undefined,...imports[name]};
      if(['@/lib/burrow-store','./burrow-store'].includes(name)&&Object.hasOwn(imports,name)&&!imports[name].getBurrowSnapshot&&imports[name].useBurrowSnapshot)return {...imports[name],getBurrowSnapshot:imports[name].useBurrowSnapshot};
      if(['./avatar-upload-queue','@/lib/avatar-upload-queue'].includes(name)&&Object.hasOwn(imports,name))return {pendingOnboardingAvatarUri:()=>null,retainOnboardingAvatar:()=>()=>{},subscribeOnboardingAvatar:()=>()=>{},...imports[name]};
      if(['@/lib/burrow-shop-thumbnails','./burrow-shop-thumbnails'].includes(name)&&Object.hasOwn(imports,name))return {shopThumbnailSize:()=>256,...imports[name]};
      if(name==='react-native'&&Object.hasOwn(imports,name))return {Platform:{OS:'ios'},...imports[name]};
      if(name==='./surprise-media-cache'&&Object.hasOwn(imports,name))return{removeLegacySurpriseMedia:async()=>{},...imports[name]};
      if(Object.hasOwn(imports,name))return imports[name];
      if(name==='./onboarding-gifts'||name==='@/lib/onboarding-gifts')return {projectStarter:data=>data,readStarter:()=>null,subscribeStarterAppearance:()=>()=>{}};
      if(name==='@/components/onboarding/starter-experience')return {StarterExperience:'StarterExperience',IntroSurprise:'IntroSurprise'};
      if(name==='@/components/me/anniversary-setting')return {AnniversarySetting:'AnniversarySetting'};
      if(name==='@/lib/onboarding-gift-delivery')return {startStarterDelivery:()=>()=>{}};
      // General room fixtures have no Gym Bro selection or native storage.
      if(name==='@/lib/plushie-appearance')return {useLivePlushieCostume:()=>undefined,plushieSkinEnabled:()=>false,usePlushieAppearance:asset=>asset,useOwnerPlushieAppearance:asset=>asset,usePlushieSkinTone:()=>null};
      if(name==='./wallpaper-roll')return {WallpaperRoll:'WallpaperRoll'};
      if(name==='./plushie-thumbnail')return {PlushieThumbnail:'PlushieThumbnail'};
      if(name==='@/components/burrow/plushie-skin-tones')return {PlushieSkinTones:'PlushieSkinTones'};
      if(file.endsWith('surprise-frame-assets.ts')&&name.endsWith('.webp'))return name;
      if(name==='@/lib/surprise-frame-assets')return load('apps/mobile/src/lib/surprise-frame-assets.ts',{},globals);
      if(name==='./surprise-collection-canvas')return{SurpriseCollectionCanvas:'SurpriseCollectionCanvas'};
      if(name==='@/lib/affection-heart-motion')return load('apps/mobile/src/lib/affection-heart-motion.ts');
      if(name==='@/components/burrow/live-touch-banner')return {LiveTouchBanner:()=>null};
      if(name==='./affection-heart-particles')return {ReceiveHeartMotion:'ReceiveHeartMotion'};
      if(name==='@/lib/surprise-avatar-motion')return load('apps/mobile/src/lib/surprise-avatar-motion.ts');
      if(name==='./sweet-spot-unboxing')return {GiftReveal:'GiftReveal',readGiftOrigin:()=>undefined};
      if(name==='./surprise-animation-picker')return load('apps/mobile/src/components/burrow/surprise-animation-picker.tsx',{
        'react/jsx-runtime':imports['react/jsx-runtime'],'react-native':imports['react-native'],
        './surprise-composer-ui':imports['./surprise-composer-ui'],
      });
      if(name==='@/lib/adventure-clock-calibration')return {useAdventureClockCalibration:()=>undefined,adventureIntentRemaining:()=>undefined,calibrateAdventureClock(){}};
      // Legacy page fixtures do not own the fresh-onboarding visual guide.
      // Its dedicated suite injects the real managed state and lifecycle.
      if(['@/lib/home-room-guide','./home-room-guide'].includes(name))return {armHomeRoomGuide(){},clearHomeRoomGuide(){},useHomeRoomGuide:()=>null,dismissHomeRoomGuide(){}};
      // Older fixtures do not model native photo acknowledgement or a verified
      // room DTO. Dedicated room-photo-display tests inject the real modules.
      if(['./room-photo-display','@/lib/room-photo-display'].includes(name))return {
        configureRoomPhotoDisplay(){},roomPhotoDisplayKey:()=>'',displayedRoomPhoto:()=>null,
        markRoomPhotoDisplayed(){},forgetDisplayedRoomPhoto(){},reconcileRoomPhotoFailure(){},subscribeRoomPhotoDisplay:()=>()=>{},
      };
      if(['./current-room-photo','@/lib/current-room-photo'].includes(name))return load('apps/mobile/src/lib/current-room-photo.ts');
      if(['./pairing-presentation-scope','@/lib/pairing-presentation-scope'].includes(name))return load('apps/mobile/src/lib/pairing-presentation-scope.ts',{
        './session-lifecycle':imports['./session-lifecycle']??imports['@/lib/session-lifecycle'],
        './burrow-store':{burrowPairGeneration:()=>0,getBurrowSnapshot:()=>({receivedAt:0}),...(imports['./burrow-store']??imports['@/lib/burrow-store'])},
      });
      if(['./partner-connection-presented','@/lib/partner-connection-presented'].includes(name)){
        const values=new Map(),session=imports['./session-lifecycle']??imports['@/lib/session-lifecycle']??{};
        return load('apps/mobile/src/lib/partner-connection-presented.ts',{
          './storage':{storage:{getString:k=>values.get(k),set:(k,v)=>values.set(k,v)}},
          '../shared/storage/keys':{kPartnerConnectionPresented:{name:'pair-presentation'}},
          './session-lifecycle':{sessionUserId:()=>null,subscribeSessionIdentity(){},...session},
        });
      }
      if(['./touch-note-haptics','@/lib/touch-note-haptics','./touch-note-presentation','@/lib/touch-note-presentation'].includes(name))return load('apps/mobile/src/lib/'+name.split('/').at(-1)+'.ts');
      if(name==='./touch-note-runtime'&&file.endsWith('/use-squishy-toy.ts'))return {
        createLiveTouchHaptics:()=>({prepare(){},playAction(){},stop(){}}),
      };
      if(name==='./plushie-heart-effects'&&file.endsWith('.tsx'))return {PlushieHeartEffects:'PlushieHeartEffects'};
      if(['./plushie-heart-gestures','./plushie-heart-effects','@/lib/plushie-heart-effects'].includes(name))return load('apps/mobile/src/lib/'+name.split('/').at(-1)+'.ts');
      if(name==='@/lib/plushie-love-flavors')return load('apps/mobile/src/lib/plushie-love-flavors.ts',{'@novame/domain':load('packages/domain/src/plushie-touch.ts')});
      if(name==='@novame/domain')return {...load('packages/domain/src/app-major-update.ts'),...load('packages/domain/src/room-care.ts'),...load('packages/domain/src/profile-name.ts'),...load('packages/domain/src/surprise-animation.ts'),...load('packages/domain/src/plushie-touch.ts')};
      if(['./room-care-model','@/lib/room-care-model'].includes(name))return load('apps/mobile/src/lib/room-care-model.ts');
      if(name==='./burrow-care-cooldown')return load('apps/mobile/src/lib/burrow-care-cooldown.ts');
      if(name==='@/lib/room-care-contract.mjs')return load('apps/api/src/lib/room-care-contract.mjs');
      if(name==='@/lib/shop-gift-availability')return load('apps/mobile/src/lib/shop-gift-availability.ts');
      // Route fixtures isolate native public-art decoding; dedicated preparation tests exercise the real warmer.
      if(name==='@/lib/decoration-preview-preparation')return {createDecorationPreviewWarmer:()=>({warm(){},cancel(){}}),decorationPreviewNeighbours:()=>[]};
      if(name==='@react-navigation/native')return {useIsFocused:()=>true};
      if(['./shop-offer-order','@/lib/shop-offer-order'].includes(name))return load('apps/mobile/src/lib/shop-offer-order.ts');
      if(name==='@/lib/burrow-audio-focus')return load('apps/mobile/src/lib/burrow-audio-focus.ts');
      if(name==='@/components/ui/feedback-pressable')return imports['react-native'];
      if(name==='@/lib/use-coin-flight-feedback')return {useCoinFlightFeedback:()=>coinFeedback};
      // Legacy page fixtures do not own native audio. The scene-sound suite
      // injects the real bank/hook and verifies preparation, focus and cleanup.
      if(name==='@/lib/use-scene-sounds')return {useSceneSounds:()=>({play(){},stop(){},loop(){}}),useSceneSoundPreparation(){}};
      // Release fixtures that isolate business state do not own native audio;
      // the retrigger suite injects the actual controller and hook explicitly.
      if(name==='@/lib/use-monster-attack-sound')return {useMonsterAttackSound:()=>()=>false};
      if(name==='@/lib/launch-notice-contract.mjs')return load('apps/api/src/lib/launch-notice-contract.mjs');
      if(['./adventure-friend-identity','@/lib/adventure-friend-identity'].includes(name))return load('apps/mobile/src/lib/adventure-friend-identity.ts');
      if(name==='./generated/retired-shop-ids.json')return require('../apps/mobile/src/lib/generated/retired-shop-ids.json');
      if(name==='./adventure-friend-welcome.json')return require('../apps/mobile/src/lib/adventure-friend-welcome.json');
      if(name==='./friend-visit-welcome.json')return require('../apps/mobile/src/lib/friend-visit-welcome.json');
      if(name==='./adventure-friend-identities.json')return require('../apps/mobile/src/lib/adventure-friend-identities.json');
      if(['./friend-text-layout','@/lib/friend-text-layout','./friend-visit-presentation','@/lib/friend-visit-presentation'].includes(name))return load('apps/mobile/src/lib/'+name.split('/').at(-1)+'.ts');
      if(['./adventure-friend-bounds.json','./adventure-friend-body-anchors.json'].includes(name))return require('../apps/mobile/src/lib/'+name.slice(2));
      if(name==='./friend-text-panel')return load('apps/mobile/src/components/burrow/friend-text-panel.tsx',{
        react:imports.react??{createContext:value=>({value}),useContext:c=>c.value},'react/jsx-runtime':imports['react/jsx-runtime'],
        'react-native':{Pressable:'Button',ScrollView:'Scroll',Text:'Text',View:'View',StyleSheet:{create:x=>x}},
        './adventure-reveal':{AdventureReveal:'Reveal'},'./burrow-back-button':{BackIcon:'BackIcon'},
      });
      if(name==='@/lib/adventure-progress-assets') {
        const files=['process-start','process-end','process-icon-biscuit','process-icon-pinky'].map(stem=>'../../assets/burrow-webp/adventure-page/'+stem+'.webp');
        for(const f of files)assert.ok(fs.existsSync(path.resolve(__dirname,'../apps/mobile/src/lib',f)));
        return imports[name]??load('apps/mobile/src/lib/adventure-progress-assets.ts',Object.fromEntries(files.map(f=>[f,path.basename(f)])));
      }
      if(name==='../../../assets/burrow-webp/adventure-page/map.webp'){
        assert.ok(fs.existsSync(path.resolve(__dirname,'../apps/mobile/assets/burrow-webp/adventure-page/map.webp')));
        return 'map.webp';
      }
      // Older UI fixtures have no authenticated transport. Dedicated entry
      // tests inject the real narrow prefetch controller and lifecycle hook.
      if(['./adventure-team-prefetch','@/lib/adventure-team-prefetch'].includes(name))return{prefetchAdventureTeam:async()=>{},preparedAdventureTeam:()=>undefined,preparedActiveAdventureCoordination:()=>undefined,readActiveAdventureCoordination:async()=>{throw Error('unavailable');}};
      if(name==='@/lib/use-adventure-start-presentation')return{useAdventureStartPresentation:()=>({holding:false,preparing:false,enter:false,blocked:false,start:commit=>commit()})};
      if(name==='@/lib/use-adventure-team-prefetch')return{useAdventureTeamPrefetch(){}};
      if(name==='@/lib/doodle-invite-signal')return load('apps/mobile/src/lib/doodle-invite-signal.ts');
      if(name==='@/lib/plushie-touch-signals')return load('apps/mobile/src/lib/plushie-touch-signals.ts');
      if(name==='@/lib/bunny-adventure-contract.mjs')return load('apps/api/src/lib/bunny-adventure-contract.mjs');
      if(['./cooperative-adventure','@/lib/cooperative-adventure'].includes(name))return load('apps/mobile/src/lib/cooperative-adventure.ts');
      // Legacy tests isolate account-identity/native assets. Dual-bunny tests
      // inject the real identity store and generated registry explicitly.
      if(['./bunny-identity','@/lib/bunny-identity'].includes(name))return{bunnyVariant:()=> 'biscuit',useBunnyVariant:()=> 'biscuit',useAdventureBunnyVariant:()=> 'biscuit',useBunnyIdentity:()=>undefined,adoptBunnyOnHome:async()=>{},syncPendingBunnySelection:async()=>{}};
      if(name==='@/lib/adventure-nudge')return{useAdventureNudge:()=> 'idle',queueAdventureNudge(){}};
      if(name==='@/lib/burrow-toast')return{showBurrowToast(){}};
      if(['./bunny-variant-assets','@/lib/bunny-variant-assets'].includes(name)){
        const generated='apps/mobile/src/lib/bunny-variant-assets.ts';
        const assets=Object.fromEntries([...fs.readFileSync(path.resolve(__dirname,'..',generated),'utf8').matchAll(/require\('([^']+)'\)|require\("([^"]+)"\)/g)].map(([,a,b])=>[a??b,a??b]));
        return load(generated,{'./burrow-outfit-assets':imports['./burrow-outfit-assets']??imports['@/lib/burrow-outfit-assets']??{OUTFIT_LAYERS:{}},...assets},globals);
      }
      // Legacy component/route tests isolate the limiter and store-queue
      // boundary. Dedicated security tests import the REAL implementations.
      if(name==='@/lib/security-boundary')return{
        securityRateLimit:async()=>{},
        securityFailure:error=>(imports['next/server']?.NextResponse??Response).json({error:error.message},{status:error.status??503}),
      };
      if(name==='@/lib/store-finish-jobs.mjs')return{drainStoreFinishJobs:async()=>({processed:0})};
      if(name==='@/lib/store-entitlement')return load('apps/api/src/lib/store-entitlement.js');
      if(['./native-image-decoder','../../lib/native-image-decoder','@/lib/native-image-decoder'].includes(name))return {
        decodeNativeImage:(...args)=>imports['expo-image'].Image.loadAsync(...args),
      };
      if(name==='@/lib/use-room-photo-uri')return load('apps/mobile/src/lib/use-room-photo-uri.ts',{
        react:imports.react,'react-native':imports['react-native'],'@react-navigation/native':imports['expo-router'],
        './burrow-room-photo-cache':imports['@/lib/burrow-room-photo-cache'],
        './session-lifecycle':imports['@/lib/session-lifecycle'],
      },globals);
      if(name==='./plushie-face-mask'&&file.includes('/components/'))return {PlushieFaceMask:'PlushieFaceMask'};
      if(['@/lib/plushie-face-mask','./plushie-face-mask'].includes(name))return load('apps/mobile/src/lib/plushie-face-mask.ts',{'./generated/plushie-face-masks.json':require('../apps/mobile/src/lib/generated/plushie-face-masks.json')});
      if(name==='@/lib/bunny-identity-model')return load('apps/mobile/src/lib/bunny-identity-model.ts');
      if(name==='./game-read-coordinator')return load('apps/mobile/src/lib/game-read-coordinator.ts');
      if(name==='./idle-snapshot-sharing')return load('apps/mobile/src/lib/idle-snapshot-sharing.ts');
      if(name==='./coin-operation-queue')return load('apps/mobile/src/lib/coin-operation-queue.ts');
      if(name==='./burrow-shop-categories')return load('apps/mobile/src/lib/burrow-shop-categories.ts');
      // Legacy native-boundary tests isolate quest display state; dedicated
      // quest-progress tests inject the real model/store and monetary outbox.
      if(['./quest-progress-store','@/lib/quest-progress-store'].includes(name))return{
        questProgress:{fact(){},rejectPendingFact(){},claim(){},project:d=>d,unproject:d=>d,observe(){},reset(){}},
        confirmSentRoomQuest(){},refreshRoomQuests(){},captureQuestFact:()=>undefined,currentQuestData:()=>null,guardQuestClaim(){},configureQuestProgress(){},subscribeQuestProgress:()=>()=>{},
      };
      if(['./quest-progress-model','@/lib/quest-progress-model'].includes(name))return load('apps/mobile/src/lib/quest-progress-model.ts');
      if(['./adventure-entry-state','@/lib/adventure-entry-state'].includes(name))return load('apps/mobile/src/lib/adventure-entry-state.ts',{'./burrow-local-day':load('apps/mobile/src/lib/burrow-local-day.ts')});
      // Legacy fixtures have no durable delivery journal; dedicated Adventure
      // lifecycle tests inject the real reader, queue and scoped storage.
      if(['./adventure-delivery-state','@/lib/adventure-delivery-state'].includes(name))return{readAdventureDeliveryRows:()=>[],subscribeAdventureDelivery:()=>()=>{},useAdventureDeliveryRevision(){}};
      if(name==='./adventure-delivery'&&file.endsWith('adventure-journal-jobs.ts'))return{finishAdventureDeliveryBeforeStart:async()=>true};
      if(name==='@/lib/use-adventure-completion-guard')return{useAdventureCompletionGuard:()=>false};
      if(name==='./burrow-daily-entry')return load('apps/mobile/src/lib/burrow-daily-entry.ts',{'./burrow-local-day':load('apps/mobile/src/lib/burrow-local-day.ts')});
      if((name==='./burrow-local-day'||name==='@/lib/burrow-local-day')&&!Object.hasOwn(imports,name))return load('apps/mobile/src/lib/burrow-local-day.ts',{}, {Intl,Date});
      if(name==='./coin-reward-store'&&file.endsWith('toy-interaction-records.ts'))return{
        coinRewardDefinitelyRejected:e=>['invalid_request','own_toy_only','pair_changed','not_paired'].includes(e?.body?.error??e?.message),
      };
      if(name==='./generated/shop-catalog-version')return load('apps/mobile/src/lib/generated/shop-catalog-version.ts');
      // Use the real generated permanent-ID bindings with the same native asset
      // values supplied by each old registry fixture (not an empty mock map).
      if(name==='./generated/shop-product-art'){
        const generated='apps/mobile/src/lib/generated/shop-product-art.ts';
        const assets=Object.fromEntries([...fs.readFileSync(path.resolve(__dirname,'..',generated),'utf8')
          .matchAll(/require\("([^\"]+)"\)/g)].map(([,asset])=>[asset,
            imports[asset.replace('../../../assets/','../../assets/')]??asset.replace('../../../assets/','../../assets/')]));
        return load(generated,assets,globals);
      }
      if(name==='@/lib/shop-catalog-release.mjs')return load('apps/api/src/lib/shop-catalog-release.mjs',{
        '../../../../packages/domain/src/generated/shop-catalog-release.json':require('../packages/domain/src/generated/shop-catalog-release.json')});
      if(name==='./adventure-duration')return load('apps/mobile/src/lib/adventure-duration.ts');
      if(name==='@/components/main/partner-connection-gate')return{PartnerConnectionGate:'PartnerConnectionGate'};
      if(name==='@/components/burrow/burrow-notification-launch-gate')return{BurrowNotificationLaunchGate:'BurrowNotificationLaunchGate'};
      if(['./account-profile-local','@/lib/account-profile-local'].includes(name))return {
        accountProfileRevision:()=>0,projectAccountProfile:p=>p,subscribeAccountProfile:()=>()=>{},
        syncAccountProfile:async()=>{},cachedAccountProfile:()=>null,accountProfileSyncError:()=>'',
      };
      // Legacy component fixtures have a phone-sized RN window. Dedicated
      // viewport tests exercise the real provider and native-overlay boundary.
      if(['@/lib/app-viewport','./app-viewport'].includes(name))return {
        useAppViewport:()=>imports['react-native'].useWindowDimensions(),
        useAppWindowGeometry:()=>({left:0,top:0}),
        getAppViewport:()=>imports['react-native'].Dimensions.get('window'),
      };
      if(name==='@/components/ui/screen-overlay')return {ScreenOverlay:'ScreenOverlay'};
      if(['@/components/layout/app-modal','./app-modal'].includes(name))return {AppModal:imports['react-native']?.Modal??'Modal'};
      if(['@/components/layout/app-window-layer','./app-window-layer'].includes(name))return {AppWindowLayer:'AppWindowLayer'};
      if(name==='@/lib/push-notifications')return{drainPushNotificationOutbox:async()=>({sent:0})};
      if(name==='./widget-policy')return{widgetUpdatesEnabled:()=>false};
      if(name==='./system-notification-copy.mjs')return load('apps/api/src/lib/system-notification-copy.mjs');
      if(name==='./burrow-motion')return load('apps/mobile/src/lib/burrow-motion.ts');
      // Legacy host fixtures bypass only the new user-driven permission child
      // flow. test-release-ui-readiness exercises the real hook/continuation.
      if(name==='@/components/notifications/use-pairing-notification-completion')return {usePairingNotificationCompletion:({onComplete})=>({requestClose:onComplete,invitation:null,preferences:false,checking:false})};
      if(name==='./pairing-completion-page')return {PairingCompletionPage:imports['./partner-pairing-ui']?.PairingConnectedPage??'PairingCompletionPage'};
      if(['./adventure-treasure-reward','@/lib/adventure-treasure-reward'].includes(name))return load('apps/mobile/src/lib/adventure-treasure-reward.ts');
      if(['./adventure-treasure-art','@/lib/adventure-treasure-art'].includes(name))return load('apps/mobile/src/lib/adventure-treasure-art.ts',{'../../assets/burrow-webp/Coin-purchase-page/400.webp':'400.webp'});
      // Avatar persistence is covered with the real module in dedicated tests.
      if(name==='@/lib/profile-avatar-local')return{localProfileAvatarUri:()=>null,subscribeLocalProfileAvatar:()=>()=>{},syncLocalProfileAvatar:async()=>{},onProfileAvatarCommitted:()=>()=>{}};
      if(name==='@/components/me/profile-avatar-editor')return{ProfileAvatarEditor:'AvatarEditor'};
      if(name==='@/lib/redeem-offer')return{openOfficialRedeemCode:async()=>{}};
      if(file.endsWith('(main)/_layout.tsx')&&name==='@/lib/session-lifecycle')return{sessionUserId:()=>null};
      if(file.endsWith('(main)/_layout.tsx')&&name==='@/lib/me-stats')return{invalidateMeStats(){},fetchMeStats:async()=>{}};
      if(file.endsWith('(main)/_layout.tsx')&&name==='@/lib/burrow-store')return{scheduleBurrowRefresh(){}};
      if(name==='@/components/burrow/plushie-room-background')return{PlushieRoomBackground:'PlushieRoomBackground'};
      if(name==='@/lib/plushie-room-layout')return load('apps/mobile/src/lib/plushie-room-layout.ts');
      if(name==='./plushie-photo-outbox')return load('apps/mobile/src/lib/plushie-photo-outbox.ts',{},globals);
      if(name==='./love-note-outbox')return load('apps/mobile/src/lib/love-note-outbox.ts',{},globals);
      if(name==='./journal-outbox')return load('apps/mobile/src/lib/journal-outbox.ts',{},globals);
      // Other store tests isolate this independently persisted text domain.
      if(name==='./couple-journal'&&file.endsWith('burrow-store.ts'))return{configureJournal(){},observeJournalAppState(){},invalidateCoupleJournalDisplay(){}};
      if(name==='./burrow-text-drafts'&&file.endsWith('couple-journal.ts'))return{removeBurrowTextDraft(){}};
      if(name==='./love-note-model')return load('apps/mobile/src/lib/love-note-model.ts',{},globals);
      if(name==='@/lib/affection-inbox')return load('apps/mobile/src/lib/affection-inbox.ts',{},globals);
      // Native file I/O is isolated in legacy store tests. Dedicated photo
      // cache + store tests provide the real adapter and filesystem seams.
      if(name==='./burrow-room-photo-cache'&&file.endsWith('burrow-store.ts'))return {
        keepRoomPhotoPreview:async()=>{},adoptRoomPhotoPreview(){},invalidateRoomPhotoCache(){},
      };
      if(['./avatar','@/lib/avatar'].includes(name))return load('apps/mobile/src/lib/avatar.ts');
      if(name==='@/components/ui/user-avatar')return{UserAvatar:'UserAvatar'};
      if(name==='./plushie-photo-cropper')return{PlushiePhotoCropper:'PlushiePhotoCropper'};
      if(name==='@/lib/room-header-typography')return load('apps/mobile/src/lib/room-header-typography.ts',{'react-native':{Platform:{OS:'ios'}}});
      if(name==='./burrow-moment-names.json')return require('../apps/mobile/src/lib/burrow-moment-names.json');
      if(name==='@/components/burrow/burrow-toast-host')return{BurrowToastHost:'BurrowToastHost'};
      if(name==='@/lib/tap-day-display-order'){
        const engine=load('packages/engine/src/items/tap-your-day.ts',Object.fromEntries(
          ['v1','v2','v4','local'].map(v=>['./tap-your-day-'+v+'.json',require('../packages/engine/src/items/tap-your-day-'+v+'.json')])));
        return load('apps/mobile/src/lib/tap-day-display-order.ts',{'@novame/engine':engine});
      }
      if(['@/lib/burrow-toast','./burrow-toast'].includes(name))return{showBurrowToast(){},clearBurrowToast(){}};
      if(name==='@/lib/room-history-entry')return{prepareGameHistoryEntry:async()=>false,prepareSurpriseHistoryEntry:async()=>false};
      if(name==='@/lib/use-page-back-gesture')return{usePageBackGesture(){}};
      if(name==='./adventure-gift-collection')return{AdventureGiftCollection:'AdventureGiftCollection'};
      if(name==='@/lib/burrow-shop-gifts.mjs')return load('apps/api/src/lib/burrow-shop-gifts.mjs');
      if(name==='./shop-gift-preparation')return{prepareShopGifts:async()=>{},shopGiftsPrepared:()=>false,preparedShopGiftIds:()=>[]};
      if(name==='./shop-gift-queue')return load('apps/mobile/src/lib/shop-gift-queue.ts',{
        './shop-gift-model':load('apps/mobile/src/lib/shop-gift-model.ts'),
        './notification-content-version':load('apps/mobile/src/lib/notification-content-version.ts')});
      if(name==='./shop-gift-model')return load('apps/mobile/src/lib/shop-gift-model.ts');
      if(name==='./shop-gift-inbox')return{ShopGiftInbox:'ShopGiftInbox'};
      if(['./burrow-surface','@/lib/burrow-surface'].includes(name))return load('apps/mobile/src/lib/burrow-surface.ts');
      if(name==='./native-vertical-gradient')return{NativeVerticalGradient:'Gradient'};
      if(name==='@/lib/burrow-destination-preload')return{useBurrowDestinationPreload(){}};
      if(name==='@/lib/burrow-map-model')return load('apps/mobile/src/lib/burrow-map-model.ts');
      if(name==='@/lib/burrow-destination-model')return load('apps/mobile/src/lib/burrow-destination-model.ts');
      if(name==='@/lib/game-room-layout')return load('apps/mobile/src/lib/game-room-layout.ts');
      if(name==='@/lib/adventure-presentation-clock')return load('apps/mobile/src/lib/adventure-presentation-clock.ts');
      if(['./notification-content-version','@/lib/notification-content-version','./notification-readiness','@/lib/notification-readiness'].includes(name))
        return load('apps/mobile/src/lib/'+name.split('/').at(-1)+'.ts',{},globals);
      // Existing unrelated domain fixtures do not own encrypted pending-content
      // storage. Cold-restart integration tests explicitly inject the real cache.
      if(['./notification-content-cache','@/lib/notification-content-cache'].includes(name))return{readNotificationContent:()=>null,readHistoryDisplayContent:()=>null,saveNotificationContent(){},clearNotificationContent(){}};
      // Navigation tests can isolate non-target destinations. Dedicated
      // notification tests exercise the real preparation and cache adapters.
      if(file.endsWith('burrow-page-entry.ts')&&name==='./couple-journal')return{localCoupleJournal:()=>null,cachedCoupleJournal:()=>null,preparedCoupleJournalVersion:()=>undefined,prepareCoupleJournal:async()=>{}};
      if(file.endsWith('burrow-page-entry.ts')&&name==='./use-love-notes')return{prepareLoveNotes:async()=>{},loveNotesReady:()=>true};
      if(file.endsWith('burrow-page-entry.ts')&&name==='./burrow-attention')return{unreadBurrowUpdateIds:()=>[]};
      if(file.endsWith('burrow-foreground-prewarm.ts')&&name==='./burrow-route-modules')return{burrowRouteModuleJobs:()=>[]};
      if(file.endsWith('burrow-sync-gate.tsx')&&name==='@/lib/burrow-notification-preparation')return{prepareBurrowNotifications:async()=>{}};
      if(['./ui-work-priority','@/lib/ui-work-priority','./interaction-timing','@/lib/interaction-timing',
        './retained-page-model','@/lib/home-design-handoff'].includes(name))
        return load('apps/mobile/src/lib/'+name.split('/').at(-1)+'.ts',{},globals);
      if(file.endsWith('surprise-animation.ts')&&name==='./surprise-collection')return load('packages/domain/src/surprise-collection.ts',{},globals);
      if(name==='@/lib/bunny-idle-scheduling')return load('apps/mobile/src/lib/bunny-idle-scheduling.ts',{},globals);
      if(name==='@/lib/love-note-editor-layout')return load('apps/mobile/src/lib/love-note-editor-layout.ts',{},globals);
      // The actual RN AnimatedProps graph is covered separately against the
      // installed runtime; lifecycle tests keep the host as a plain element.
      if(name==='./retained-tab-scene')return{AnimatedTabScene:'AnimatedView'};
      if(['./ui-idle','@/lib/ui-idle'].includes(name))return {
        yieldToUi:async()=>{},
        afterUiSettles(task){let live=true;Promise.resolve().then(()=>{if(live)task();});return()=>{live=false;};},
        stageForegroundJobs(){return()=>{};},
      };
      if(['./user-error-message','@/lib/user-error-message'].includes(name))return load('apps/mobile/src/lib/user-error-message.ts');
      if(['./interaction-preferences','@/lib/interaction-preferences'].includes(name))return load('apps/mobile/src/lib/interaction-preferences.ts',{
        './storage':{storage:{getString(){},set(){}}},'../shared/storage/keys':{kInteractionPreferences:{name:'preferences'}}
      });
      if(['./room-edit-queue','./room-edit-design','@/lib/room-edit-design'].includes(name)){
        const base='apps/mobile/src/lib/';
        const presentation=imports['./burrow-presentation']??imports['@/lib/burrow-presentation']??load(base+'burrow-presentation.ts',{'@novame/engine':{}});
        return load(base+(name.endsWith('room-edit-queue')?'room-edit-queue':'room-edit-design')+'.ts',{'./burrow-presentation':presentation});
      }
      if(name==='@/lib/home-art-preparation')return {prepareHomeArt:async()=>{},isHomeArtPrepared:()=>false};
      if(name==='./api'&&file.endsWith('burrow-store.ts'))return{apiClient:{post:async()=>{throw Error('offline');}}};
      if(name==='./storage'&&file.endsWith('burrow-store.ts'))return{storage:{getString(){},set(){}}};
      if(name==='../shared/storage/keys'&&file.endsWith('burrow-store.ts'))return{kPersonalRoomEdits:{keyFor:owner=>'personal-room-edits:'+owner},kShopPurchases:{name:'burrow.shop-purchases.v1'},kLoveNoteOutbox:{keyFor:owner=>'love-note-outbox:'+owner},kFramePhotoOutbox:{keyFor:owner=>'frame-outbox:'+owner},kPlushiePhotoOutbox:{keyFor:owner=>'plushie-outbox:'+owner},kBurrowRoomEdits:{keyFor:owner=>'room-edits:'+owner}};
      if(name==='@/lib/limited-shop-clock')return load('apps/mobile/src/lib/limited-shop-clock.ts');
      if(name==='@/lib/shop-offer-order')return load('apps/mobile/src/lib/shop-offer-order.ts');
      if(name==='@/lib/limited-shop.mjs')return load('apps/api/src/lib/limited-shop.mjs');
      if(name==='@/lib/personal-room-contract.mjs')return load('apps/api/src/lib/personal-room-contract.mjs');
      if(name==='./coin-purchase-prompt'&&file.endsWith('burrow-store.ts'))return{showCoinPurchaseSuccess(){},showCoinPurchaseNotice(){}};
      if(name==='./official-rating-milestones'&&file.endsWith('burrow-store.ts'))return{trackItemPurchaseForRating:p=>p};
      if(name==='./official-rating-milestones'&&file.endsWith('coin-command-outbox.ts'))return{recordRatingMilestone(){}};
      // Layered artwork has its own pixel/renderer tests; lifecycle tests keep
      // native image/decode boundaries inert unless explicitly provided.
      if(name==='./window-artwork')return{WindowArtwork:'WindowArtwork',SeasonalWindowArtwork:'SeasonalWindowArtwork'};
      if(name==='./surprise-window-hit-target')return{SurpriseWindowHitTarget:'SurpriseWindowHitTarget'};
      if(name==='@/lib/surprise-inbox'&&!Object.hasOwn(imports,name)&&file.endsWith('burrow-screen.tsx'))return{verifiedSurpriseScope:()=>''};
      if(name==='./flower-arrangement-artwork')return{FlowerArrangementArtwork:'FlowerArrangementArtwork'};
      if(['./flower-arrangement','@/lib/flower-arrangement'].includes(name)){
        const art=imports['./burrow-art-assets']??imports['@/lib/burrow-art-assets']??{};
        return load('apps/mobile/src/lib/flower-arrangement.ts',{'./burrow-art-assets':{
          burrowArtFor:category=>({source:category,width:500,height:500,bounds:[0,0,500,500]}),
          burrowArtForItem:()=>undefined,...art,
        }});
      }
      // Fixed background geometry/decoded-ref parity has its own renderer suite.
      if(name==='./affection-background')return{AffectionBackground:'AffectionBackground'};
      if(name==='./emotion-jar' && !Object.hasOwn(imports,name))return {RoomEmotionJar:'RoomEmotionJar'};
      if(name==='./room-photo-placeholder')return{RoomPhotoPlaceholder:'RoomPhotoPlaceholder'};
      if(['./coin-wallet','./coin-wallet-face','@/lib/coin-wallet-layout','./coin-wallet-context','@/lib/coin-wallet-registry',
        '@/components/layout/adaptive-app-frame','./coin-command-outbox','@/lib/coin-command-outbox'].includes(name)){
        coinSeams??=require('./coin-test-imports.cjs')(load,imports);return coinSeams[name];
      }
      assert.fail(name);
    }, ...globals });
  return module.exports;
}
function clock(initial = 10000) {
  let now = initial, next = 0;
  const timers = new Map();
  const globals = {
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } },
    setTimeout(fn, ms) { const id = ++next; timers.set(id, { at: now + ms, fn }); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  return { globals, timers, advance(ms) {
    const end = now + ms;
    let count = 0;
    while (true) {
      const entry = [...timers].sort((a,b) => a[1].at - b[1].at)[0];
      if (!entry || entry[1].at > end) break;
      assert.ok(count++ < 1000, 'timer loop'); now = entry[1].at; timers.delete(entry[0]); entry[1].fn();
    }
    now = end;
  } };
}
function hooks() {
  const slots = [], effects = [];
  let cursor = 0, dirty = false;
  const react = {
    createContext(value){return {value,Provider:({children})=>children};},useContext(context){return context.value;},
    memo(component) { return component; },
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
    useState(initial) { const i = cursor++; slots[i] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [slots[i].value, value => { const next=typeof value === 'function' ? value(slots[i].value) : value;
        if(!Object.is(slots[i].value,next)){slots[i].value=next;dirty=true;} }]; },
    useCallback(fn, deps) { const i=cursor++, old=slots[i];
      if (!old || deps.some((v,n) => v !== old.deps[n])) slots[i] = { deps, fn }; return slots[i].fn; },
    useMemo(factory, deps) { const i=cursor++, old=slots[i];
      if (!old || deps.some((v,n) => v !== old.deps[n])) slots[i] = { deps, value: factory() }; return slots[i].value; },
    useSyncExternalStore(_subscribe,getSnapshot) { return getSnapshot(); },
    useEffect(fn, deps) { const i=cursor++, old=slots[i];
      if (!old || deps.some((v,n) => v !== old.deps[n])) {
        const slot = slots[i] = { deps };
        effects.push(() => { old?.cleanup?.(); slot.cleanup=fn(); });
      } },
  };
  react.useLayoutEffect=react.useEffect;
  const render=fn=>{cursor=0;dirty=false;const result=fn();effects.splice(0).forEach(fn=>fn());return result;};
  return { react, render,
    settle(fn){let result;for(let i=0;i<25;i++){result=render(fn);if(!dirty)return result;}throw Error('hook effects did not settle');},
    unmount() { slots.forEach(slot=>slot?.cleanup?.()); } };
}
const deferred = () => { let resolve, reject; const promise = new Promise((a,b)=>{resolve=a;reject=b;}); return {promise,resolve,reject}; };
module.exports = { load, clock, hooks, deferred, flush: () => new Promise(setImmediate) };
