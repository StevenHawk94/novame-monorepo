import {GiftReveal,type GiftOrigin} from './sweet-spot-unboxing';
import {GiftRoomGradient} from './gift-room-gradient';
import {GIFT_ROOM_BACKGROUND} from '@/lib/burrow-map-model';
import {router,useNavigation} from 'expo-router';
import {HORIZONTAL_EDGE_BACK_OPTIONS} from '@/lib/page-edge-gesture';
import {appAlert} from '@/components/ui/app-dialog';
import {useLayoutEffect,useEffect,useMemo,useRef,useState} from 'react';
import {BackHandler,FlatList,Image,Keyboard,Platform,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {AppModal as Modal} from '../layout/app-modal';
import {Alert,Pressable} from '@/components/ui/feedback-pressable';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {randomUUID} from 'expo-crypto';
import {ImageFormat} from '@shopify/react-native-skia';
import * as FS from 'expo-file-system/legacy';
import {useAppViewport} from '@/lib/app-viewport';
import {compareShopOffers} from '@/lib/shop-offer-order';
import {giftFrameCategories,giftFrames,starterFrames} from '@/lib/surprise-studio-catalog';
import {composeGiftFrame,type GiftFrame} from '@/lib/surprise-studio-frame';
import {prepareSurpriseBitmap} from '@/lib/prepared-surprise-bitmap';
import {enqueueStudio,retryStudioGift,markStudioOpened,saveStudioPhoto,studioRows,studioUri,syncStudio,useStudioRevision,type StudioRow,type StudioScope,type StudioDesign} from '@/lib/studio-gifts';
import {writeStarter} from '@/lib/onboarding-gifts';
import {useCoinPurchaseConfirmation} from '@/lib/use-coin-purchase-confirmation';
import type {MajorUpdateCatalogItem} from '@/lib/app-major-update-api';
import {usePairEconomyAllowed,getBurrowSnapshot,refreshBurrow} from '@/lib/burrow-store';
import {showInsufficientCoins} from '@/lib/insufficient-coins';
import {sessionUserId} from '@/lib/session-lifecycle';
import {SurpriseCamera,FrameIllustration,type CaptureOpening} from './surprise-camera';
import {StudioPlayer,prepareStudioPlayer} from './studio-player';
import {StudioFullscreenPreview} from './studio-fullscreen-preview';
import {backgroundThumbnails} from '@/lib/surprise-background-thumbnails';
import {Image as BundledImage} from './burrow-image';
import {Feather} from '@expo/vector-icons';
import {CoinLabel} from './coin-ui';
import {BurrowBackButton} from './burrow-back-button';
import {SurpriseAction} from './surprise-composer-ui';
import studioTemplates from '@novame/domain/src/studio-templates.json';
import {ScreenOverlay} from '@/components/ui/screen-overlay';
import {RoomCelebration} from './room-celebration';
import {ShopPlusBadge} from './shop-item-price';
import {showBurrowToast} from '@/lib/burrow-toast';
import captions from '../../../assets/surprise-studio/captions.json';
import scenes from '../../../assets/surprise-studio/scenes.json';

type Stage='choice'|'camera'|'review'|'edit'|'gallery'|'result';
type SendQuote={price:number;recipient:string;frameName:string;design:StudioDesign;artUri:string;retryKey?:string;isCurrent:()=>boolean};
type Panel='Background'|'Animation'|'Caption';
const backgroundGroups=['All','Template','Hearts','Stars','Patterns','Party'] as const;
function backgroundGroup(name:string){
  if(/heart|kiss|crush/i.test(name))return 'Hearts';
  if(/star|sparkle|twinkle|cosmic|fairy|glitter/i.test(name))return 'Stars';
  if(/disco|party|confetti|burst|pop|lol|rain/i.test(name))return 'Party';
  return 'Patterns';
}
const backgrounds=[
  ...scenes.backgrounds.map(b=>({...b,group:backgroundGroup(b.name)})),
  ...studioTemplates.map(t=>({...t,colors:['#392E29'],group:'Template'}))
];
const initialCaptions=captions.filter(row=>row.category==='Miss You').slice(0,10);
const firstBackground=scenes.backgrounds[0];
const frameName=(id:string)=>giftFrames.find(frame=>frame.id===id)?.name??'Gift';
const motionIcons:Record<string, keyof typeof Feather.glyphMap>={
  default:'square','Corner Cuts':'maximize','Three-Step Rise':'trending-up','Slow-Mo Dash':'wind',
  'Forward Hops':'activity','Jump & Twist':'rotate-cw','Vertical Swap':'repeat','Layer Exchange':'layers',
  'Fan Out':'share-2','V Formation':'git-merge','Grid Expand':'grid','Triangle Turn':'triangle',
  'Line to Column':'columns','Corner Chase':'crosshair','Four-Loop Trail':'link','Radial Flip':'sun',
  'Alternating Drift':'shuffle','Two-Step Trio':'more-horizontal','Double Nod':'chevrons-down',
  'Shuffle Steps':'shuffle','Round Dance':'circle','Formation Dance':'users','Dance Canon':'copy',
  'Group Side-Eye':'eye','Avatar Drizzle':'cloud-drizzle','Avatar Cloudburst':'cloud-rain'
};
const captionCategories=[...new Set(captions.map(row=>row.category))];
function Option({label,chosen,onPress,kind,icon,locked}:{label:string;chosen:boolean;onPress:()=>void;kind:'tab'|'filter'|'caption'|'gallery'|'motion'|'category';icon?:keyof typeof Feather.glyphMap;locked?:boolean}){
  const tab=kind==='tab'||kind==='gallery';
  const filter=kind==='filter'||kind==='category';
  const row=kind==='motion'||kind==='caption';
  return <Pressable accessibilityRole={tab?'tab':'radio'} accessibilityLabel={label} accessibilityState={{selected:chosen}} accessibilityHint={locked?"Locked by this template":undefined} onPress={onPress}
    style={[
      locked&&s.lockedTab,
      kind==='gallery'&&[s.galleryTab,chosen&&s.gold],
      kind==='tab'&&[s.editorTab,chosen&&s.activeTab],
      filter&&s.filter,
      row&&[s.editorRow,kind==='motion'&&s.motionRow,chosen&&s.selectedEdge],

    ]}>
    {icon&&<Feather name={icon} size={18} color="#000000"/>}
    <Text style={[
      tab||filter?s.controlText:s.rowText,
      filter&&s.ink,
      kind==='category'&&s.categoryText,
      row&&s.growText,
      (kind==='gallery'||kind==='tab'&&chosen)&&s.activeText
    ]}>{label}</Text>
    {chosen&&filter&&<View style={s.underline}/>}
    {chosen&&row&&<Feather name="check" size={15} color="#000000"/>}
  </Pressable>;
}
function Section({title,subtle=false}:{title:string;subtle?:boolean}){return <Text style={subtle?s.introSection:s.section}>{title}</Text>;}
function giftFailure(code:string) {
  switch(code){
    case 'economic_domain_mismatch': return 'These accounts use different purchase environments. Sending gifts is unavailable for this pair.';
    case 'insufficient_balance': return 'Your balance is too low.';
    case 'price_changed': return 'The frame price changed. Review the new price before sending again.';
    case 'plus_required': return 'This gift now requires Plus.';
    case 'not_for_sale': return 'This gift is no longer available.';
    case 'ineligible': return 'This starter gift is no longer available.';
    default: return 'Please review your gift and try again.';
  }
}
type Props={catalog?:MajorUpdateCatalogItem[];hasPlus?:boolean;owner:string;scope?:StudioScope;name?:string;intro?:boolean;gallery?:boolean;openId?:string;giftOrigin?:GiftOrigin;requestPair?:()=>void;onBack:()=>void;onDone:()=>void};

export function StudioGiftScreen({owner,scope,catalog,hasPlus=false,name='your partner',intro=false,gallery=false,openId,giftOrigin,requestPair,onBack,onDone}:Props){
  const insets=useSafeAreaInsets();
  const {width,height}=useAppViewport();
  const cardWidth=Math.min(168,Math.max(96,Math.round(width*.315)));
  const navigation=useNavigation();
  const pairAllowed=usePairEconomyAllowed(scope?.version);
  const [warmingCamera,setWarmingCamera]=useState(false);
  const [stage,setStage]=useState<Stage>(gallery?'gallery':'choice');
  const [frame,setFrame]=useState<GiftFrame>(intro?starterFrames[0]:giftFrames[0]);
  const offers=useMemo(()=>new Map((catalog??[]).filter(row=>
    (row.category==='gift_frames'||row.category==='gift_backgrounds')&&row.status!=='retired'&&row.stable_id.startsWith('studio:')
  ).map(row=>[row.stable_id.slice(7),row])),[catalog]);
  const sortedFrames=useMemo(()=>[...giftFrames].sort((a,b)=>
    compareShopOffers(offers.get(a.id)??{},offers.get(b.id)??{})),[offers]);
  const sortedBackgrounds=useMemo(()=>[...backgrounds].sort((a,b)=>
    compareShopOffers(offers.get(a.id)??{},offers.get(b.id)??{})),[offers]);
  const [chosenBackground,setBackground]=useState('');
  const defaultBackground=sortedBackgrounds.find(b=>offers.has(b.id));
  const background=intro?'BG-002':chosenBackground||defaultBackground?.id||firstBackground.id;
  const previewRequiresPlus=!intro&&!hasPlus&&offers.get(background)?.plus_only===true;
  const editorAction=previewRequiresPlus?'Join Plus':'Send';
  const [motion,setMotion]=useState('default');
  const [caption,setCaption]=useState(intro?(initialCaptions[0]?.text??''):''),[panel,setPanel]=useState<Panel>('Background');
  const [category,setCategory]=useState('Miss You'),[received,setReceived]=useState(true);
  const [custom,setCustom]=useState('');
  const captionScroll=useRef<ScrollView>(null);
  const starterList=useRef<FlatList<GiftFrame>>(null);
  const starterOffset=useRef(0);
  const field=useRef<View>(null);
  const inputTag=useRef<number|null>(null);
  const [keyboardTop,setKeyboardTop]=useState<number|null>(null);
  const hasInput=intro?stage==='choice':stage==='edit'&&panel==='Caption';
  function revealInput(){
    if(inputTag.current===null)return;
    if(!intro){captionScroll.current?.scrollTo({y:0,animated:false});return;}
    if(keyboardTop!==null)field.current?.measureInWindow((_,y,_width,h)=>{
      if(inputTag.current===null)return;
      const delta=Math.max(y+h+12-keyboardTop,0)+Math.min(y-insets.top-64,0);
      if(Math.abs(delta)>1)starterList.current?.scrollToOffset({offset:Math.max(0,starterOffset.current+delta),animated:false});
    });
  }
  useEffect(()=>{
    if(!hasInput){
      inputTag.current=null;
      setKeyboardTop(null);
      return;
    }
    const update=(event:{endCoordinates:{screenY:number}})=>{
      if(inputTag.current!==null)setKeyboardTop(event.endCoordinates.screenY);
    };
    const show=Keyboard.addListener('keyboardDidShow',update);
    const frame=Platform.OS==='ios'?Keyboard.addListener('keyboardWillChangeFrame',update):null;
    const hide=Keyboard.addListener(Platform.OS==='ios'?'keyboardWillHide':'keyboardDidHide',()=>setKeyboardTop(null));
    return ()=>{show.remove();frame?.remove();hide.remove();};
  },[hasInput]);
  useLayoutEffect(()=>{if(keyboardTop!==null)revealInput();},[keyboardTop]);
  // Reserve space for the header, tabs, field and counter before sizing the
  // preview. Keep the player mounted so typing never restarts its animation.
  const editing=hasInput&&keyboardTop!==null;
  const available=editing?keyboardTop-insets.top:height;
  // 54 header + 38 tabs + 52 footer + 108 field + 68 title and spacing.
  const previewHeight=Math.min(height*.36,available-320);
  const compact=editing&&previewHeight<64;
  const [filter,setFilter]=useState<typeof backgroundGroups[number]>('All');
  const [photo,setPhoto]=useState(''),[playing,setPlaying]=useState(false);
  const [item,setItem]=useState<StudioRow>();
  const [playbackState,setPlaybackState]=useState<'waiting'|'ready'|'failed'>('waiting');
  const playbackVisible=playbackState!=='waiting';
  const [previewPhoto,setPreviewPhoto]=useState('');
  const [error,setError]=useState('');
  const purchase=useCoinPurchaseConfirmation(JSON.stringify([owner,scope?.partner,scope?.version]));
  const [key]=useState(randomUUID),lock=useRef(false),alive=useRef(true);
  const [quote,setQuote]=useState<SendQuote|null>(null);
  const activeQuote=useRef<SendQuote|null>(null),confirmedQuote=useRef<SendQuote|null>(null);
  const [submitting,setSubmitting]=useState(false);
  const [celebrated,setCelebrated]=useState(false);
  const openRequest=useRef(0),initialOpen=useRef('');
  const revision=useStudioRevision();
  const rows=useMemo(()=>scope?studioRows(scope):[],[revision,scope?.owner,scope?.partner,scope?.version]);
  const result=submitting?rows.find(row=>row.key===(quote?.retryKey??key)):undefined;
  function clearQuote(){
    activeQuote.current=null;confirmedQuote.current=null;setQuote(null);setSubmitting(false);
  }
  const quoteCurrent=!!quote&&quote.isCurrent();
  useEffect(()=>{if(quote&&!quoteCurrent)clearQuote();},[quote,quoteCurrent]);
  function closeSendDialog(){
    if(!activeQuote.current)return;
    if(result){clearQuote();if(!quote?.retryKey)onDone();}
    else if(!lock.current)clearQuote();
  }
  const template=studioTemplates.find(t=>t.id===background);
  const design={frame:frame.id,background,motion:template?'default':motion,caption:template?'':caption};
  function openPanel(next:Panel){
    if(template&&next!=='Background'){
      showBurrowToast(next==='Animation'?'This template’s animation can’t be changed.':'This template’s caption can’t be changed.','studio-template');
      return;
    }
    setPanel(next);
  }
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;openRequest.current++;initialOpen.current='';};},[]);
  useEffect(()=>{if(scope)void syncStudio(scope).catch(()=>{});},[scope?.owner,scope?.partner,scope?.version]);
  async function openRow(row:StudioRow){
    const request=++openRequest.current;
    setError('');setPlaybackState('waiting');
    try{
      const bytes=await FS.readAsStringAsync(studioUri(row.file),{encoding:FS.EncodingType.Base64});
      if(request===openRequest.current&&alive.current){setItem(row);setPreviewPhoto(bytes);setPlaying(true);}
    }catch{if(alive.current&&request===openRequest.current)setError('This gift could not be opened. Please try again.');}
  }
  useEffect(()=>{
    if(!openId||initialOpen.current===openId)return;
    const match=rows.find(row=>row.id===openId);
    if(match){initialOpen.current=openId;void openRow(match);}
  },[rows,openId]);
  useLayoutEffect(()=>{
    if(stage!=='edit')return;
    navigation.setOptions({gestureEnabled:false,fullScreenGestureEnabled:false});
    return ()=>navigation.setOptions(HORIZONTAL_EDGE_BACK_OPTIONS);
  },[stage,navigation]);
  function confirmLeaveEditor(){
    if(lock.current)return;
    appAlert('Leave this gift?', 'Exiting will clear your photo, selections and message.',[
      {text:'Retake photo',onPress:()=>{setPhoto('');setError('');openCamera();}},
      {text:'Exit',style:'destructive',onPress:()=>{
        setPhoto('');setFrame(giftFrames[0]);setBackground('');setMotion('default');
        setCaption('');setCustom('');setCategory('Miss You');
        setFilter('All');setPanel('Background');setError('');setStage('choice');
      }}
    ], {dismissOnBackdrop:true,fitButtonLabels:Platform.OS === 'android'});
  }
  function back(){
    if(activeQuote.current){closeSendDialog();return;}
    if(openId){onBack();return;}
    if(playing){setPlaying(false);return;}
    if(stage==='result'){onDone();return;}
    if(stage==='gallery'){if(gallery||openId)onBack();else setStage('choice');return;}
    if(warmingCamera){setWarmingCamera(false);return;}
    if(stage==='choice'){onBack();return;}
    if(stage==='edit')return;
    setError('');setStage(stage==='review'?'camera':'choice');
  }
  useEffect(()=>{const sub=BackHandler.addEventListener('hardwareBackPress',()=>{back();return true;});return ()=>sub.remove();},[warmingCamera,playing,stage,openId,gallery,onBack,onDone,quote,result]);
  function availableOffer(id:string){
    const offer=offers.get(id);
    if(!offer){
      showBurrowToast('Gift settings are unavailable. Please try again.','studio-offer');
      void refreshBurrow({silent:true});
    }
    return offer;
  }
  function canUse(id:string){
    if(intro)return true;
    const offer=availableOffer(id);
    if(!offer)return false;
    if(offer.plus_only&&!getBurrowSnapshot().data?.hasPlus){
      router.push('/(main)/(modals)/subscription-paywall');
      return false;
    }
    return true;
  }
  async function openGalleryGift(row:StudioRow) {
    if (!row.rejected) return openRow(row);
    if (!scope || row.starter || row.rejected!=='economic_domain_mismatch' || pairAllowed===false) {
      Alert.alert('Gift not sent',giftFailure(row.rejected));
      return;
    }
    if (lock.current || activeQuote.current || !purchase.isCurrent()) return;
    lock.current=true;
    try {
      if (!canUse(row.frame) || !canUse(row.background)) return;
      const price=row.expectedPrice??100;
      if (offers.get(row.frame)?.price!==price) {
        Alert.alert('Gift not sent',giftFailure('price_changed'));
        return;
      }
      if ((getBurrowSnapshot().data?.wallet.balance??0)<price) {showInsufficientCoins();return;}
      presentQuote({price,recipient:name,frameName:frameName(row.frame),design:row,artUri:studioUri(row.file),
        retryKey:row.key,isCurrent:purchase.isCurrent});
    } catch {
      if (alive.current) Alert.alert('Gift not sent','Your gift is still in the gallery. Try again.');
    } finally {lock.current=false;}
  }
  function openCamera(){
    if(!intro&&pairAllowed===false){Alert.alert('Gift unavailable',giftFailure('economic_domain_mismatch'));return;}
    if(!canUse(frame.id))return;
    void prepareStudioPlayer().catch(()=>{});
    if(stage==='choice')setWarmingCamera(true);else setStage('camera');
  }
  async function prepare(uri:string,opening?:CaptureOpening){
    const composed=await composeGiftFrame(frame,await prepareSurpriseBitmap(uri),opening);
    try{
      const bytes=composed.encodeToBase64(ImageFormat.WEBP,90);
      if(!bytes)throw Error('empty_photo');
      if(alive.current&&sessionUserId()===owner){setPhoto(bytes);setItem(undefined);setStage('review');}
    }finally{composed.dispose();}
  }
  function presentQuote(next:SendQuote){
    Keyboard.dismiss();setError('');setCelebrated(false);
    activeQuote.current=next;setQuote(next);
  }
  async function send(confirmation?:SendQuote){
    if(activeQuote.current!==(confirmation??null)||confirmation&&(confirmation===confirmedQuote.current||!confirmation.isCurrent()))return;
    if(lock.current||sessionUserId()!==owner||!purchase.isCurrent())return;
    lock.current=true;
    try{
      const price=intro?0:offers.get(confirmation?.design.frame??frame.id)?.price;
      if(!intro){
        // A stale quote must return to the editor before asking for another confirmation.
        if(confirmation&&(confirmation.price!==price||!scope||pairAllowed===false)){
          clearQuote();setError('Gift settings changed. Please review your gift again.');return;
        }
        if(pairAllowed===false){setError(giftFailure('economic_domain_mismatch'));return;}
        const data=getBurrowSnapshot().data;
        if(!scope||!data?.pairAccessVerified||data.partner?.id!==scope.partner||data.pairVersion!==scope.version){
          clearQuote();if(!data?.partner)requestPair?.();
          else setError('Your connection is updating. Please try again in a moment.');
          return;
        }
        if(!canUse(confirmation?.design.frame??frame.id)||!canUse(confirmation?.design.background??background)){clearQuote();return;}
        if(price==null||!Number.isSafeInteger(price)||price<1||price>99999){
          setError('This frame is unavailable. Please choose another frame.');return;
        }
        if(data.wallet.balance<price){clearQuote();showInsufficientCoins();return;}
        if(!confirmation){
          presentQuote({price,recipient:name,frameName:frame.name,design,artUri:photoUri,isCurrent:purchase.isCurrent});
          return;
        }
        confirmedQuote.current=confirmation;setSubmitting(true);
        if(confirmation.retryKey){
          if(!retryStudioGift(scope,confirmation.retryKey)){
            clearQuote();setError('This gift changed. Please open it again.');
          }
          return;
        }
      }
      const file=await saveStudioPhoto(photo);
      const row:StudioRow={...(confirmation?.design??design),file,key,expectedPrice:price??undefined,starter:intro,received:false};
      if(!alive.current||sessionUserId()!==owner||!purchase.isCurrent()||confirmation&&activeQuote.current!==confirmation){await FS.deleteAsync(studioUri(file),{idempotent:true});return;}
      if(intro)writeStarter(owner,{submitted:true,studio:row,surprise:undefined});
      else if(scope){enqueueStudio(scope,row);void syncStudio(scope).catch(()=>{});}
      else throw Error('pair_missing');
      if(intro)setStage('result');
    }catch{
      if(alive.current){
        if(confirmation&&scope&&studioRows(scope).some(row=>row.key===key)){
          void syncStudio(scope).catch(()=>{});
        }else{clearQuote();setError('Your gift could not be saved. Please try again.');}
      }
    }
    finally{lock.current=false;}
  }
  const photoUri='data:image/webp;base64,'+photo;
  function captionChoices(){
    const options=intro?initialCaptions:captions.filter(row=>row.category===category);
    return <View style={s.captionStack}><View style={s.writeTitle}><Feather name="edit-2" size={15} color="#000000"/><Text style={s.writeLabel}>Write your own</Text></View><View ref={field} collapsable={false} style={s.editorField}>
      <TextInput multiline accessibilityLabel="Gift message" placeholder="Something only you’d say…" placeholderTextColor="#656565"
        scrollEnabled onFocus={event=>{inputTag.current=event.nativeEvent.target;revealInput();}}
        onBlur={()=>{inputTag.current=null;setKeyboardTop(null);}}
        onSelectionChange={revealInput} value={custom} onChangeText={value=>{const text=Array.from(value).slice(0,120).join('');setCustom(text);setCaption(text);}} style={[s.input,s.editorInput]}/>
      <Text style={[s.counter,s.editorCounter]}>{Array.from(custom).length} / 120</Text></View><View style={s.divider}><View style={s.rule}/><Text style={s.dividerLabel}>or pick a caption</Text><View style={s.rule}/></View>
      {!intro&&<ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={[s.filters,s.categoryFilters]}>{captionCategories.map(value=><Option kind="category" key={value} label={value} chosen={category===value} onPress={()=>setCategory(value)}/>)}</ScrollView>}
      {options.map(row=><Option kind="caption" key={row.id} label={row.text} chosen={row.text===caption} onPress={()=>{setCustom('');setCaption(row.text);}}/>)}</View>;
  }
  const page=stage==='result'?(intro?'review':'edit'):stage;
  const camera=page==='camera';
  const title=stage==='gallery'?'Gift Gallery':page==='edit'?'Make it yours':page==='review'?'Look cute! Keep it?':intro?'Surprise Your Partner':'Gift Room';
  const reviewImage=<Image accessibilityLabel={frame.name} source={{uri:photoUri}} resizeMode="contain" style={s.review}/>;
  const gradient=page==='edit'||page==='choice';
  const light=page==='review'||stage==='gallery';
  const playback=item&&playing&&<View accessibilityViewIsModal={playbackVisible} onAccessibilityEscape={back}
    accessibilityElementsHidden={!playbackVisible} importantForAccessibility={playbackVisible?'auto':'no-hide-descendants'}
    style={[StyleSheet.absoluteFill,{opacity:playbackVisible?1:0}]}>
    <StudioPlayer safeTop={insets.top+16} primeFirstDraw={!!giftOrigin} warmup={giftOrigin?playbackState==='waiting':undefined} design={item} photo={previewPhoto}
      onReady={()=>{setPlaybackState('ready');if(scope)markStudioOpened(scope,item);}} onFailure={()=>setPlaybackState('failed')}/>
    {playbackVisible&&<Pressable accessibilityRole="button" accessibilityLabel="Close gift animation"
      style={StyleSheet.absoluteFill} onPress={back}/>}
  </View>;
  if(openId){
    const unavailable=!rows.some(row=>row.id===openId);
    if(error||unavailable||giftOrigin&&playbackState==='failed')return <View style={[s.root,{justifyContent:'center',padding:24,gap:16}]}>
      <Text accessibilityRole="alert" style={s.label}>{error||(unavailable?'This gift is no longer available.':'Could not play this gift. Reopen it to try again.')}</Text>
      <SurpriseAction title="Back to window" onPress={onBack}/>
    </View>;
    if(giftOrigin)return <GiftReveal origin={giftOrigin} ready={playbackState==='ready'}>{playback}</GiftReveal>;
    return <View style={{flex:1}}>{playback}</View>;
  }
  return <View style={s.root} onTouchEnd={event=>{
    if(inputTag.current!==null&&Number(event.nativeEvent.target)!==inputTag.current)Keyboard.dismiss();
  }}>
    {(camera||warmingCamera)&&<View collapsable={false} pointerEvents={camera?'auto':'none'} accessibilityElementsHidden={!camera}
      importantForAccessibility={camera?'auto':'no-hide-descendants'} style={StyleSheet.absoluteFill}>
      <SurpriseCamera studioFrame={frame} onPresent={warmingCamera?()=>{setWarmingCamera(false);setStage('camera');}:undefined} onDone={prepare} onBack={back}/>
    </View>}
    {!camera&&<View style={[s.root,gradient&&s.giftRoomBackground,light&&{backgroundColor:'#FBF1E5'},{paddingTop:insets.top+5,paddingBottom:insets.bottom+12}]}>
    {gradient&&<GiftRoomGradient/>}
    {stage==='gallery'&&<View style={{position:'absolute',top:0,left:0,right:0,height:insets.top+6,backgroundColor:'#492817'}}/>}
    <View style={[s.header,stage==='gallery'&&{backgroundColor:'#492817'}]}>
      <BurrowBackButton light={!gradient} style={page==='review'?{backgroundColor:'#705347'}:page==='edit'||(intro&&page==='choice')?s.clear:undefined} onPress={stage==='edit'?confirmLeaveEditor:back}/>
      {page!=='review'&&<View pointerEvents="none" style={s.headerTitle}><Text style={[s.heading,gradient&&s.ink]}>{title}</Text></View>}
      {!intro&&stage==='choice'&&<Pressable style={s.headerAction} accessibilityRole="button" accessibilityLabel="Gift Gallery" onPress={()=>{setWarmingCamera(false);setStage('gallery');}}><Feather name="clock" size={26} color="#492817"/></Pressable>}
      {page==='edit'&&<Pressable style={s.headerAction} accessibilityRole="button" accessibilityLabel="Gift editor help" onPress={()=>Alert.alert('Make it yours','Choose a background and an animation. Add a message if you like, then tap Send to review your gift.')}><Feather name="help-circle" size={21} color="#492817"/></Pressable>}
    </View>
    {stage==='choice'&&<>{intro?<FlatList ref={starterList} onScroll={e=>{starterOffset.current=e.nativeEvent.contentOffset.y;}} scrollEventThrottle={16} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" data={starterFrames} numColumns={3} keyExtractor={f=>f.id}
      contentContainerStyle={s.list} columnWrapperStyle={s.columns} ListHeaderComponent={<Section subtle title="Choose a gift"/>}
      renderItem={({item:f})=><Pressable accessibilityRole="radio" accessibilityLabel={f.name} accessibilityState={{selected:frame.id===f.id}}
        style={[s.tile,s.introTile,frame.id===f.id&&s.selectedEdge]} onPress={()=>setFrame(f)}>
        <FrameIllustration sample={false} frame={f} width={72} height={72}/>
        <View style={s.frameName}><Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={.85} style={[s.frameNameText,s.introFrameLabel]}>{f.name}</Text></View>
      </Pressable>}
      ListFooterComponent={<View style={s.stack}><Section subtle title="Choose a Message"/>{captionChoices()}</View>}/>
      :<><Text style={s.recipient}>{scope && name.trim() && name!=='your partner' ? 'Choose a gift to '+name.trim() : 'Choose a gift to your partner.'}</Text>
        <ScrollView style={{flex:1}} showsVerticalScrollIndicator={false} directionalLockEnabled contentContainerStyle={s.catalogue}>
          {giftFrameCategories.map(category=><View key={category}>
            <Text accessibilityRole="header" style={s.railTitle}>{category}</Text>
            <FlatList horizontal directionalLockEnabled showsHorizontalScrollIndicator={false} data={sortedFrames.filter(f=>f.category===category)}
              initialNumToRender={4} keyExtractor={f=>f.id} contentContainerStyle={s.rail}
              renderItem={({item:f})=>{
                const offer=offers.get(f.id),selected=frame.id===f.id;
                return <Pressable accessibilityRole="radio" accessibilityLabel={f.name} accessibilityState={{selected}}
                  onPress={()=>{if(!warmingCamera&&canUse(f.id))setFrame(f);}} style={[s.railCard,{width:cardWidth,minHeight:cardWidth},selected&&s.selectedEdge]}>
                  <View style={{width:Math.round(cardWidth*.57),height:Math.round(cardWidth*.54),alignItems:'center',justifyContent:'center'}}><FrameIllustration sample={false} frame={f} width={Math.round(cardWidth*.57*.9)} height={Math.round(cardWidth*.54*.9)}/></View>
                  <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={.9} style={s.railName}>{f.name}</Text>
                  {offer?.plus_only ? <ShopPlusBadge compact fontSize={9} label="Plus"/>
                    :<CoinLabel iconSize={15} style={s.price}>{offer?.price!=null?'{coin} '+offer.price:'Unavailable'}</CoinLabel>}
                </Pressable>;
              }}/>
          </View>)}
        </ScrollView></>}
      <View style={intro?s.editorFooter:s.footer}>{intro
        ? <Pressable accessibilityRole="button" accessibilityLabel="Continue" style={s.editorSend} onPress={openCamera}><Text style={s.sendLabel}>Continue</Text></Pressable>
        : <SurpriseAction title="Continue" onPress={openCamera}/>}</View></>}
    {!intro&&(page==='review'||page==='edit')&&<View key="editor-preview" pointerEvents="none"
      accessibilityElementsHidden={page==='review'} importantForAccessibility={page==='review'?'no-hide-descendants':'auto'}
      style={page==='review'?[s.stagePanel,s.hiddenPreview]:compact?[s.stagePanel,s.collapsedPreview]:
        editing?[s.stagePanel,{height:previewHeight}]:s.stagePanel}>
      <View style={s.stage}><StudioPlayer design={design} photo={photo} warmup={page==='review'}/></View>
    </View>}
    {page==='review'&&<><View pointerEvents="none" style={s.reviewContent}>
      <View style={s.reviewFrame}><Text style={[s.heading,s.reviewTitle]}>Look cute! Keep it?</Text>{reviewImage}</View>
    </View><View style={{flex:1}}/><View style={s.footer}>
      <SurpriseAction dark title={intro?'Preview Gift':'Retake photo'} onPress={()=>intro?setPlaying(true):openCamera()}/>
      <SurpriseAction title={intro?'Send':'Continue'} onPress={()=>intro?void send():setStage('edit')}/></View></>}
    {page==='edit'&&<>
      <View accessibilityRole="tablist" style={s.editorTabs}>{(['Background','Animation','Caption'] as Panel[]).map(p=>
        <Option kind="tab" key={p} label={p} chosen={panel===p} locked={!!template&&p!=='Background'} onPress={()=>openPanel(p)}/>)}</View>
      {panel==='Background'?<>
        <View style={s.filterBar}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
          {backgroundGroups.map(group=><Option kind="filter" key={group} label={group} chosen={filter===group} onPress={()=>setFilter(group)}/>)}
        </ScrollView></View>
        <FlatList key={filter} data={sortedBackgrounds.filter(b=>filter==='All'||b.group===filter)} numColumns={3}
          initialNumToRender={9} columnWrapperStyle={s.swatchRow} contentContainerStyle={s.swatchList} keyExtractor={b=>b.id}
          renderItem={({item:b})=><Pressable accessibilityRole="radio" accessibilityLabel={b.name} accessibilityHint={b.group==='Template'?'Fixed animation and caption':undefined} accessibilityState={{selected:background===b.id}} style={s.swatchTile} onPress={()=>{if(availableOffer(b.id))setBackground(b.id);}}>
            <View style={[s.swatch,{backgroundColor:b.colors[0]}]}>
              <BundledImage contentFit="cover" source={backgroundThumbnails[b.id]} style={StyleSheet.absoluteFill}/>
              {offers.get(b.id)?.plus_only &&<View pointerEvents="none" style={s.swatchPlus}><ShopPlusBadge compact fontSize={10}/></View>}
              {background===b.id&&<View style={s.swatchOutline}><View style={s.swatchCheck}><Feather name="check" size={12} color="#392820"/></View></View>}
            </View><View style={s.swatchName}><Text style={s.swatchLabel}>{b.name}</Text>{b.group==='Template'&&
              <View style={s.templateLink}><Feather name="link" size={10} color="#473220"/></View>}</View>
          </Pressable>}/>
        </>:<ScrollView key={panel} ref={captionScroll} onLayout={revealInput} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={s.editorOptions}>
          {panel==='Caption'?captionChoices():<View style={s.motionGrid}>{scenes.motions.map(m=>
            <Option kind="motion" key={m} icon={motionIcons[m]} label={m==='default'?'Default':m} chosen={motion===m} onPress={()=>setMotion(m)}/>)}</View>}
        </ScrollView>}
      <View style={[s.editorFooter,compact&&s.hiddenFooter]}><Pressable accessibilityRole="button" accessibilityLabel={editorAction} style={s.editorSend}
        onPress={()=>previewRequiresPlus?router.push('/(main)/(modals)/subscription-paywall'):void send()}><Text style={s.sendLabel}>{editorAction}</Text></Pressable></View></>}
    {stage==='gallery'&&<><View accessibilityRole="tablist" style={s.galleryTabs}>{['Received','Sent'].map((label,i)=><Option kind="gallery" key={label} label={label} chosen={received===(i===0)} onPress={()=>setReceived(i===0)}/>)}</View>
      <FlatList contentContainerStyle={[s.list,s.galleryList]} data={rows.filter(row=>row.received===received).sort((a,b)=>(b.sentAt??'').localeCompare(a.sentAt??''))} keyExtractor={r=>r.key}
        ListEmptyComponent={<View style={s.emptyGallery}><Text style={[s.heading,{color:'#492817'}]}>No gifts {received?'received':'sent'}</Text><Text style={[s.label,{color:'#492817'}]}>{received?'Gifts from your partner will appear here!':'Gifts you send to your partner will appear here!'}</Text></View>} renderItem={({item:r})=><Pressable accessibilityRole="button" accessibilityLabel={'Open '+frameName(r.frame)} style={[s.option,s.galleryRow]} onPress={()=>void openGalleryGift(r)}>
        <Image source={{uri:studioUri(r.file)}} style={{width:52,height:52}} resizeMode="contain"/><Text style={s.darkText}>{frameName(r.frame)}</Text><Text style={{marginLeft:'auto'}}>{r.sentAt?new Date(r.sentAt).toLocaleDateString(undefined,{month:'numeric',day:'numeric'}):r.rejected?'Not sent':'Pending'}</Text></Pressable>}/>
      <View style={s.footer}><SurpriseAction title={'Send '+name+' a gift'} onPress={()=>{setItem(undefined);setStage('choice');}}/></View></>}
    {quote&&quoteCurrent&&<ScreenOverlay withinScreen visible onRequestClose={closeSendDialog}>
      <View style={s.modal} onAccessibilityEscape={closeSendDialog}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close gift dialog" style={StyleSheet.absoluteFill} onPress={closeSendDialog}/>
        <View testID="gift-send-card" style={[s.sendCard,{height:Math.min(372,height-insets.top-insets.bottom-32)}]}>
          <ScrollView style={s.sendHeader} contentContainerStyle={s.sendHeaderContent} bounces={false}>
            <Text style={s.sendTitle}>{result?.id?'Sent Successfully!':result?.rejected?'Gift could not be sent':
              'Sending '+quote.frameName+' to '+quote.recipient+' for '+quote.price+' coins?'}</Text>
            {(result?.id||result?.rejected)&&<Text style={s.sendExplanation}>{result.id?
              quote.recipient+' will receive the gift on the windowsill.':giftFailure(result.rejected!)}</Text>}
          </ScrollView>
          <View style={s.sendArt}><Image accessibilityLabel={quote.frameName} source={{uri:quote.artUri}} resizeMode="contain" style={StyleSheet.absoluteFill}/>
          </View>
          <Pressable accessibilityRole="button" disabled={submitting&&!result?.id&&!result?.rejected} style={s.sendButton}
            onPress={()=>result?.id||result?.rejected?closeSendDialog():void send(quote)}>
            <Text style={s.sendButtonText}>{result?.id||result?.rejected?'Done':submitting?'Sending...':'Confirm'}</Text>
          </Pressable>
        </View>
        {!!result?.id&&!celebrated&&<RoomCelebration key={result.id} theme="gift-sent" onComplete={()=>setCelebrated(true)}/>}
      </View>
    </ScreenOverlay>}
    {intro&&stage==='result'&&<Modal transparent visible onRequestClose={onDone}>
      <View style={s.modal}><View accessibilityViewIsModal style={s.dialog}>
        <Text style={s.giftIcon}>🎁</Text>
        <Text style={[s.heading,s.dialogTitle]}>Gift Sent!</Text>
        <Text style={[s.label,{color:'#492817'}]}>Pair with your partner so they can get your surprise.</Text>
        <SurpriseAction dark title="OK" onPress={onDone}/>
      </View></View></Modal>}
    {!!error&&<Text accessibilityRole="alert" style={[s.label,gradient&&s.ink]}>{error}</Text>}</View>}
    {playing&&(item?<Modal transparent visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={back}>{playback}</Modal>:<StudioFullscreenPreview design={design} photo={photo} onClose={back}/>)}
  </View>;
}
// The backdrop is already a smooth gradient. Tint only the surfaces so the
// player stays sharp and the editor needs no live blur or backdrop capture.
const glass={backgroundColor:'#FFFFFF52',borderColor:'#FFFFFFA6',borderWidth:1};
const s=StyleSheet.create({
  root:{flex:1,backgroundColor:'#492817'},section:{alignSelf:'center',marginVertical:14,paddingHorizontal:14,paddingVertical:6,color:'#573318',fontSize:16,borderRadius:9,overflow:'hidden',backgroundColor:'#FFC548'},columns:{flexDirection:'row',columnGap:'2%'},headerTitle:{...StyleSheet.absoluteFillObject,left:60,right:60,alignItems:'center',justifyContent:'center'},headerAction:{width:44,height:44,alignItems:'center',justifyContent:'center'},gold:{backgroundColor:'#F7C65F'},writeTitle:{flexDirection:'row',alignItems:'center',gap:8},counter:{color:'#715646',textAlign:'right',paddingRight:12,paddingBottom:5},frameName:{height:34,justifyContent:'center',alignSelf:'stretch',paddingHorizontal:3},frameNameText:{fontSize:14,lineHeight:17,color:'#492817',fontWeight:'600',textAlign:'center'},price:{fontWeight:'700',color:'#603E27'},ink:{color:'#492817'},giftRoomBackground:{backgroundColor:GIFT_ROOM_BACKGROUND},clear:{backgroundColor:'transparent'},
  stagePanel:{...glass,height:'36%',marginHorizontal:16,marginTop:5,marginBottom:10,borderRadius:18,alignItems:'center',justifyContent:'center',padding:7},

  sendCard:{width:'100%',maxWidth:420,alignSelf:'center',backgroundColor:'#FFF8F0',borderRadius:24,padding:18,gap:12},
  sendHeader:{flex:1},sendHeaderContent:{flexGrow:1,alignItems:'center',justifyContent:'center',gap:6},
  sendTitle:{color:'#21140E',fontSize:19,fontWeight:'800',textAlign:'center'},
  sendExplanation:{color:'#30201A',fontSize:16,textAlign:'center'},
  sendArt:{flex:1.45,marginBottom:8},sendButton:{minHeight:48,alignItems:'center',justifyContent:'center',borderRadius:10,backgroundColor:'#68341F'},
  sendButtonText:{color:'#FFF9F0',fontWeight:'800',fontSize:18},
  hiddenPreview:{opacity:0},
  collapsedPreview:{position:'absolute',opacity:0},
  hiddenFooter:{display:'none'},
  editorTabs:{...glass,height:38,flexShrink:0,flexDirection:'row',borderRadius:22,padding:2,marginHorizontal:16},
  editorTab:{flex:1,minHeight:32,borderRadius:18,alignItems:'center',justifyContent:'center'},
  activeTab:{backgroundColor:'#FFFFFF',shadowColor:'#782D58',shadowOffset:{width:0,height:2},shadowOpacity:.13,shadowRadius:3,elevation:2},activeText:{color:'#422C20',fontWeight:'700'},
  controlText:{color:'#492817',fontSize:14,textAlign:'center'},rowText:{color:'#000000',fontSize:14},growText:{flex:1},
  recipient:{color:'#492817',fontSize:16,textAlign:'center',marginHorizontal:16,marginVertical:8},
  catalogue:{gap:18,paddingVertical:12},railTitle:{color:'#492817',fontWeight:'800',fontSize:14,marginLeft:18,marginBottom:8},
  rail:{paddingHorizontal:16,gap:10},railCard:{alignItems:'center',justifyContent:'space-between',gap:3,paddingHorizontal:5,paddingVertical:8,backgroundColor:'#FCF0DF',borderRadius:15,borderWidth:2,borderColor:'transparent'},
  railName:{color:'#502C15',fontSize:12,fontWeight:'800',textAlign:'center'},
  galleryTabs:{flexDirection:'row',gap:11,marginTop:24,marginHorizontal:'6.7%',marginBottom:8},
  galleryTab:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:14,backgroundColor:'#FFFFFF'},
  filters:{flexDirection:'row',flexGrow:1,alignItems:'center',justifyContent:'space-between',gap:8},
  categoryFilters:{gap:3},categoryText:{fontSize:12},filterBar:{paddingHorizontal:16,marginVertical:4},
  filter:{minHeight:40,justifyContent:'center',alignItems:'center',paddingHorizontal:4},
  underline:{height:2,position:'absolute',bottom:2,left:2,right:2,backgroundColor:'#753953'},
  editorOptions:{paddingHorizontal:16,paddingVertical:12},motionGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:5},
  editorRow:{minHeight:40,flexDirection:'row',alignItems:'center',gap:9,paddingVertical:7,paddingHorizontal:11,borderRadius:10,borderWidth:1.5,borderColor:'transparent',backgroundColor:'#FFFFFF'},
  motionRow:{width:'49%',minHeight:32,paddingVertical:4},selectedEdge:{borderColor:'#F6CA69'},
  swatchList:{paddingHorizontal:16,paddingVertical:6,rowGap:12},swatchRow:{flexDirection:'row',columnGap:'4%'},
  swatchTile:{width:'30.66%',alignItems:'center',gap:5},swatch:{width:'100%',aspectRatio:1,overflow:'hidden',borderRadius:11},
  swatchOutline:{...StyleSheet.absoluteFillObject,borderWidth:2.5,borderRadius:11,borderColor:'#F7CC6A'},
  swatchCheck:{position:'absolute',right:4,bottom:4,backgroundColor:'#F7CC6A',width:17,height:17,borderRadius:9,alignItems:'center',justifyContent:'center'},
  lockedTab:{opacity:.5},swatchPlus:{position:'absolute',right:4,top:4},
  swatchName:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:4},
  templateLink:{backgroundColor:'#F7C65F',width:15,height:15,borderRadius:8,alignItems:'center',justifyContent:'center'},
  swatchLabel:{flexShrink:1,color:'#492817',fontSize:13,textAlign:'center'},captionStack:{gap:7},writeLabel:{color:'#492817',fontSize:16,fontWeight:'600'},
  editorField:{borderWidth:1,borderColor:'#FFFFFF',borderRadius:10,backgroundColor:'#FFFFFF'},editorInput:{color:'#000000',height:82},editorCounter:{color:'#000000',fontSize:12},
  divider:{flexDirection:'row',alignItems:'center',gap:12,marginVertical:6},rule:{flex:1,height:StyleSheet.hairlineWidth,backgroundColor:'#9D8C80'},dividerLabel:{color:'#492817',fontSize:13},
  introSection:{color:'#492817',fontSize:16,fontWeight:'600',marginVertical:10},introTile:{backgroundColor:'#392E29'},introFrameLabel:{color:'#FBF2E7'},editorFooter:{paddingHorizontal:14,paddingTop:8},editorSend:{minHeight:44,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:'#F6CA69'},sendLabel:{fontSize:18,fontWeight:'700',color:'#34241B'},
  reviewContent:{...StyleSheet.absoluteFillObject,justifyContent:'center'},
  reviewFrame:{alignItems:'center'},reviewTitle:{position:'absolute',bottom:'100%',marginBottom:32,color:'#492817'},header:{paddingHorizontal:16,flexDirection:'row',alignItems:'center',justifyContent:'space-between',minHeight:54},
  heading:{fontWeight:'800',color:'#FFF6E8',fontSize:19,textAlign:'center'},label:{color:'#FFF6E8',textAlign:'center',fontSize:15,padding:6},
  darkText:{color:'#492817',fontSize:15,fontWeight:'700',textAlign:'center'},list:{padding:14,gap:10},
  galleryList:{flexGrow:1},emptyGallery:{flex:1,justifyContent:'center',gap:8},
  option:{backgroundColor:'#FFF4E4',borderRadius:12,padding:10,borderWidth:2,borderColor:'transparent',justifyContent:'center'},
  chosen:{borderColor:'#FFBC39',backgroundColor:'#FFF0C9'},tile:{alignItems:'center',justifyContent:'center',width:'32%',paddingVertical:10,gap:5,backgroundColor:'#FFF4E4',borderRadius:14,borderWidth:2,borderColor:'transparent'},
  footer:{paddingHorizontal:16,gap:10,paddingTop:8},stack:{gap:8,paddingVertical:12},input:{padding:12,minHeight:65,textAlignVertical:'top',color:'#492817'},center:{flex:1,alignItems:'center',justifyContent:'center',gap:12},
  stage:{height:'100%',aspectRatio:9/16,alignSelf:'center',overflow:'hidden',borderRadius:14},review:{width:'60%',height:210,alignSelf:'center'},galleryRow:{flexDirection:'row',alignItems:'center',gap:12},
  giftIcon:{fontSize:32,textAlign:'center'},dialogTitle:{fontSize:22,color:'#492817'},
  modal:{flex:1,backgroundColor:'#190E0AC9',justifyContent:'center',padding:22},dialog:{padding:22,gap:12,backgroundColor:'#FFF4E4',borderRadius:22}
});
