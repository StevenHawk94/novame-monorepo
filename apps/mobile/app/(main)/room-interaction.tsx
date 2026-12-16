import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Alert, Pressable } from '@/components/ui/feedback-pressable';
import {useAppViewport as useWindowDimensions} from '@/lib/app-viewport';
import {ScreenOverlay} from '@/components/ui/screen-overlay';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import {useIsFocused} from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BURROW_ART, burrowArtForItem } from '@/lib/burrow-art-assets';
import { flowerArrangementFor } from '@/lib/flower-arrangement';
import { roomSlots } from '@/lib/burrow-presentation';
import { enqueueRoomCare } from '@/lib/app-major-update-api';
import {currentRoomCare,roomCareAction,roomCareTitle} from '@/lib/room-care-model';
import { burrowClock, useBurrow } from '@/lib/burrow-store';
import { careCoolingDown, careCooldownMessage, careEntryMessage } from '@/lib/burrow-care-cooldown';
import { CareStatusDialog } from '@/components/burrow/care-status-dialog';
import { TOY_PHOTO_DAILY_LIMIT_MESSAGE, TOY_PHOTO_DAILY_LIMIT_TITLE } from '@/lib/room-photo-errors';
import { BurrowBackButton } from '@/components/burrow/burrow-back-button';
import { GardenCareInteraction } from '@/components/burrow/garden-care-interaction';
import { CareQuestCelebration } from '@/components/burrow/care-quest-celebration';
import { InteractiveDoll } from '@/components/burrow/interactive-doll';
import { DollPhotoPreview } from '@/components/burrow/doll-photo-preview';
import { PlushieSkinTones } from '@/components/burrow/plushie-skin-tones';
import { plushieHasExposedSkin, plushieSkinEnabled, setPlushieSkinTone, useLivePlushieCostume, usePlushieAppearance, usePlushieSkinTone } from '@/lib/plushie-appearance';
import { localizedToyModule } from '@/components/burrow/optional-localized-toy';
import { ReflectCelebration } from '@/components/main/reflect-celebration';
import { RoomPhotoEditor } from '@/components/burrow/room-photo';
import { toyPhotoFor, toyPhotoChangedToday } from '@/lib/burrow-toy-photos';
import { LoveNoteScreen } from '@/components/burrow/love-note-screen';
import { usePageBackGesture } from '@/lib/use-page-back-gesture';
import { recordToyInteraction, flushToyInteractions } from '@/lib/toy-interaction-records';
import { recordPhotoToyPlayForRating } from '@/lib/official-rating-milestones';
import { showBurrowToast } from '@/lib/burrow-toast';
import { PlushieRoomBackground } from '@/components/burrow/plushie-room-background';
import { plushieArtStyle } from '@/lib/plushie-room-layout';
import { homeArtLayout, homeBackgroundLayout } from '@/lib/burrow-home-layout';
import {MissedNote} from '@/components/burrow/touch-note-inbox';
import {TouchNoteEntry} from '@/components/burrow/touch-note-entry';
import {afterUiSettles} from '@/lib/ui-idle';

type Kind='toy'|'food'|'water'|'frame'|'letter';
const kinds:Kind[]=['toy','food','water','frame','letter'];
const {LocalizedToy, CostumeLayer} = localizedToyModule() ?? {};

function Button({label,onPress,disabled=false}:{label:string;onPress:()=>void;disabled?:boolean}){
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({pressed})=>[styles.button,(disabled||pressed)&&{opacity:.6}]}><Text style={styles.photoButtonText}>{label}</Text></Pressable>;
}

export default function RoomInteractionScreen(){
  const params=useLocalSearchParams<{kind?:string;ownerId?:string;actorId?:string;pairVersion?:string;compose?:string}>();
  const kind=kinds.includes(params.kind as Kind)?params.kind as Kind:'toy';
  const {data,loading,receivedAt}=useBurrow(false,kind==='toy'?'plushie':kind==='food'||kind==='water'?'care':undefined);
  const careNow=()=>data?Date.parse(data.serverNow)+Math.max(0,burrowClock()-receivedAt):Date.now();
  const ownerId=params.ownerId??data?.profile.id;
  const targetAllowed=!!data&&(!params.pairVersion||params.pairVersion===data.pairVersion)
    &&((!params.ownerId||params.ownerId===data.profile.id)
    || (['food','water','toy'].includes(kind)&&ownerId===data.partner?.id&&params.actorId===data.profile.id));
  const ownToy=!!data&&ownerId===data.profile.id;
  const insets=useSafeAreaInsets();
  const {width,height}=useWindowDimensions();
  const focused=useIsFocused();
  const [photoMode,setPhotoMode]=useState<'camera'|'library'|null>(null);
  const [photoChoiceOpen,setPhotoChoiceOpen]=useState(false);
  const [toyMenuOpen,setToyMenuOpen]=useState(false);
  const [skinToneOpen,setSkinToneOpen]=useState(false);
  const [photoChangeUsed,setPhotoChangeUsed]=useState(false);
  const [completed,setCompleted]=useState(false);
  const [careCelebration,setCareCelebration]=useState<'food'|'water'|null>(null);
  const [careStatus,setCareStatus]=useState<'food'|'water'|null>(null);
  const careScope=`${data?.profile.id??''}:${data?.partner?.id??''}:${data?.pairVersion??''}:${ownerId??''}:${kind}`;
  const activeCareScope=useRef(careScope);activeCareScope.current=careScope;
  const careOperation=useRef<object|null>(null);
  const careExitRequested=useRef(false);
  const isCare=kind==='food'||kind==='water';
  const [preparedCareScope,setPreparedCareScope]=useState('');
  useEffect(()=>{
    if(!isCare)return;
    // First mount paints only the interactive care scene. The bounded success
    // tree is prepared in idle time during the 4/5-second hold, not the push.
    return afterUiSettles(()=>setPreparedCareScope(careScope));
  },[isCare,careScope]);
  const careBlocked=!!data&&targetAllowed&&!!ownerId&&isCare&&!completed&&!careOperation.current
    &&careCoolingDown(data,kind,careNow(),ownerId);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;careOperation.current=null;};},[]);
  useEffect(()=>{careOperation.current=null;careExitRequested.current=false;setCareCelebration(null);setCareStatus(null);setCompleted(false);},[careScope]);
  useEffect(()=>{if(careBlocked&&(kind==='food'||kind==='water'))setCareStatus(kind);},[careBlocked,careScope]);
  const [retry,setRetry]=useState(0);
  const [error,setError]=useState<string|null>(null);
  useEffect(()=>()=>{if(kind==='toy')flushToyInteractions();},[kind]);
  const slots=useMemo(()=>data&&targetAllowed?roomSlots(data,ownerId!):{},[data,ownerId,targetAllowed]);
  const toyId=slots.couple_doll?.stable_id;
  const equippedToy=burrowArtForItem(slots.couple_doll,'couple_dolls')??BURROW_ART.couple_dolls[0];
  const styleOwner=kind==='toy'&&targetAllowed&&plushieSkinEnabled(ownerId,toyId)?ownerId:undefined;
  const skinTone=usePlushieSkinTone(styleOwner);
  const liveCostume=useLivePlushieCostume(equippedToy,toyId,skinTone,!!LocalizedToy&&!!styleOwner&&ownToy,skinToneOpen);
  const toy=usePlushieAppearance(equippedToy,styleOwner,toyId,skinTone,false,!skinToneOpen||!liveCostume);
  const [celebration,setCelebration]=useState<{scope:string}|null>(null);
  const arrangement=useMemo(()=>flowerArrangementFor(slots),[slots]);
  const toyPhoto=data&&ownerId?toyPhotoFor(data.roomPhotos,ownerId,toyId):undefined;
  const toyPhotoChangeUsed=!!data&&(toyPhotoChangedToday(data,toyId,ownerId)||!data.photoUsage?.doll.unlimited&&photoChangeUsed);
  // Use the play-page framing for both the camera placeholder and the live toy.
  // The footer and photo state must not participate in character layout.
  const touchBody=Math.max(300,height-insets.top-68);
  const size=Math.min(width*.94,touchBody*.43,420);
  const artStyle=plushieArtStyle(toy,size);
  const toyLeft=(width-size)/2;
  const legacyStageHeight=touchBody*.73;
  let stageStyle:ViewStyle={top:touchBody*.27,left:toyLeft,width:size,height:legacyStageHeight};
  let actionsStyle:ViewStyle={position:'absolute',top:legacyStageHeight-insets.bottom-102,left:28-toyLeft,width:width-56};
  if(kind==='toy'&&Platform.OS==='android'){
    const floorHeight=homeBackgroundLayout().floor.height*homeArtLayout(width,height,0).scale;
    const visibleFeet=artStyle.top+toy.bounds[3]*artStyle.height/toy.height;
    // The body already ends above the bottom safe-area spacer. Anchor the
    // buttons there and place the visible feet about one third into the floor.
    const floorClearance=Math.max(104,floorHeight*2/3-insets.bottom);
    const stageHeight=Math.min(touchBody-insets.bottom,visibleFeet+floorClearance);
    stageStyle={bottom:0,left:0,width,height:stageHeight};
    actionsStyle={position:'absolute',bottom:24,left:28,width:width-56};
  }
  const toyViewport={width:size,height:size,alignSelf:'center' as const};
  const controlsContainer={width:stageStyle.width,height:stageStyle.height};
  useEffect(()=>{setCompleted(false);setError(null);setRetry(0);setPhotoMode(null);setPhotoChoiceOpen(false);setToyMenuOpen(false);},[kind,ownerId,targetAllowed,toyId]);
  useEffect(()=>setSkinToneOpen(false),[kind,ownerId,targetAllowed,toyId]);
  useEffect(()=>setPhotoChangeUsed(false),[data?.profile.id,data?.localDate,toyId,ownerId]);
  function finishCare(which:'food'|'water'){
    if(!data||!targetAllowed||!ownerId||careOperation.current||completed)return;
    if(careCoolingDown(data,which,careNow(),ownerId)){
      setCareStatus(which);
      setRetry(n=>n+1);
      return;
    }
    // The immutable intent must be on disk BEFORE optimistic coins/Done.
    // Unknown network outcomes stay queued; no late callback navigates here.
    try{
      // Prevent synchronous projection listeners from treating our just-saved
      // pending operation as somebody else's cooldown and unmounting the art.
      careOperation.current={};
      enqueueRoomCare(data,ownerId,which,undefined,careNow());
      setCompleted(true);setError(null);setCareCelebration(which);
    }catch{
      careOperation.current=null;
      setError('Could not save on this device. Please hold to try again.');setRetry(n=>n+1);
    }
  }
  function leaveCompletedCare(){
    if(!mounted.current||activeCareScope.current!==careScope||!careCelebration||careExitRequested.current)return;
    careExitRequested.current=true;
    // Navigation never waits on the save; its durable command continues in
    // the shared store without navigating or updating this screen again.
    // Keep the completed scene and card intact throughout the native pop.
    // Clearing it here exposes a blank 100% frame before the page slides out.
    if(router.canGoBack())router.back();else router.replace('/(main)/(tabs)');
  }
  function leaveFullCare(){
    if(careExitRequested.current)return;
    careExitRequested.current=true;setCareStatus(null);
    if(router.canGoBack())router.back();else router.replace('/(main)/(tabs)');
  }
  function recordToy(){
    if(!data||!targetAllowed||!ownToy||!toyPhoto)return;
    recordToyInteraction(slots.couple_doll?.stable_id);
    recordPhotoToyPlayForRating(data.profile.id,toyId,toyPhoto?.id);
  }
  useEffect(()=>{
    if(!focused){setPhotoChoiceOpen(false);setPhotoMode(null);setCelebration(null);}
  },[focused]);
  function openToyPhotoChoice(){
    if(!targetAllowed)return;
    if(toyPhoto?.id.startsWith('local-plushie-')){showBurrowToast('Your photo is syncing. Please try again shortly.');return;}
    if(toyPhotoChangeUsed){Alert.alert(TOY_PHOTO_DAILY_LIMIT_TITLE,TOY_PHOTO_DAILY_LIMIT_MESSAGE);return;}
    setPhotoChoiceOpen(true);
  }
  function selectPhoto(source:'camera'|'library'){
    if(!focused||!targetAllowed||photoMode)return;
    setPhotoChoiceOpen(false);
    if(toyPhoto?.id.startsWith('local-plushie-')){showBurrowToast('Your photo is syncing. Please try again shortly.');return;}
    if(toyPhotoChangeUsed){Alert.alert(TOY_PHOTO_DAILY_LIMIT_TITLE,TOY_PHOTO_DAILY_LIMIT_MESSAGE);return;}
    setPhotoMode(source);
  }
  const partnerCare=!!data&&ownerId!==data.profile.id;
  usePageBackGesture(kind !== 'frame' && !photoMode
    && !photoChoiceOpen && !toyMenuOpen && !careCelebration && !careStatus && !careBlocked);
  const partnerName=data?.partner?.display_name?.trim()||'your person';
  const action=roomCareAction(kind==='food'?'food':'water',partnerCare);
  const title={toy:toyPhoto?ownToy?'Your Plushie':`${partnerName}’s Plushie`:'Make a Plushie',food:roomCareTitle(action,partnerName),water:roomCareTitle(action,partnerName),frame:'Photo Frame',letter:'Love Note'}[kind];
  if(!data)return <View style={styles.root}><View style={{paddingTop:insets.top+15,paddingHorizontal:18}}><BurrowBackButton onPress={()=>router.back()}/></View><View style={styles.center}>{loading?<ActivityIndicator color="#5C3D2B"/>:<Text style={styles.caption}>Your room could not load. Please try again.</Text>}</View></View>;
  if(!targetAllowed)return <View style={[styles.root,{paddingTop:insets.top+12,paddingHorizontal:18}]}><BurrowBackButton onPress={()=>router.back()}/><View style={styles.center}><Text style={styles.caption}>Your connection changed. Return to the room to try again.</Text></View></View>;
  if(kind==='toy'&&!toyId)return <View style={[styles.root,{paddingTop:insets.top+12,paddingHorizontal:18}]}><BurrowBackButton onPress={()=>router.back()}/><View style={styles.center}><Text style={styles.caption}>No plushie equipped.</Text></View></View>;
  if(kind==='frame')return <Redirect href="/(main)/gallery"/>;
  if(kind==='letter')return <LoveNoteScreen key={`${data.profile.id}:${data.partner?.id??''}:${data.pairVersion??''}:${params.compose??''}`} data={data} compose={params.compose==='1'}/>;
  const careHeight=Math.max(1,height-insets.top-68);
  return <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={styles.root} keyboardVerticalOffset={0}>
    {(isCare||kind==='toy')&&<PlushieRoomBackground wallpaper={slots.wallpaper} width={width} height={height} topInset={insets.top+68}/>}
    <View style={[styles.header,(isCare||kind==='toy')&&styles.roomHeader,{paddingTop:insets.top+12}]}><BurrowBackButton light={isCare||kind==='toy'} onPress={()=>router.back()}/><Text numberOfLines={isCare?2:1} adjustsFontSizeToFit minimumFontScale={isCare?.75:.85} style={[styles.headerTitle,isCare?styles.careHeaderTitle:styles.plushieHeaderTitle]}>{title}</Text>{kind==='toy'?<Pressable accessibilityRole="button" accessibilityLabel={ownToy?'Plushie menu':'Touch Note History'} accessibilityState={{expanded:toyMenuOpen}} onPress={()=>{if(ownToy)setToyMenuOpen(value=>!value);else router.push({pathname:'/(main)/plushie-touch',params:{mode:'history',pairVersion:data.pairVersion}});}} style={styles.headerAction}><Feather name={ownToy?'more-vertical':'clock'} size={25} color="#FFFFFF"/></Pressable>:<View style={{width:44}}/>}</View>
    {kind==='toy'&&!ownToy&&<MissedNote/>}
    {kind==='toy'?<View style={styles.toyPage}>
      {ownToy&&toyPhoto&&<TouchNoteEntry scope={`${data.profile.id}:${data.partner?.id??''}:${data.pairVersion??''}`} pairVersion={data.pairVersion}/>}
      {ownToy&&styleOwner&&skinToneOpen&&<View style={styles.skinTonePicker}>
        <PlushieSkinTones tone={skinTone} exposed={plushieHasExposedSkin(toyId)} onClose={()=>setSkinToneOpen(false)} onChange={tone=>{
          if(!toyId)return;
          try{setPlushieSkinTone(styleOwner,tone);}
          catch{showBurrowToast('Could not save the skin tone on this device.');}
        }}/>
      </View>}
      <View key={careScope} testID="plushie-play-area" pointerEvents="box-none" style={[styles.toyStage,stageStyle]}>
      {/* An empty face is a photo-entry preview, never a live toy controller.
          Both Skia and native fallback therefore stay still: no rub, pull,
          particles, haptics or task/rating recording before a local photo. */}
      {!ownToy||!toyPhoto?<DollPhotoPreview asset={toy} photo={toyPhoto} room style={toyViewport} artStyle={artStyle}
        costumeLayer={liveCostume&&CostumeLayer&&<CostumeLayer costume={liveCostume} width={artStyle.width} height={artStyle.height}/>}
        onEditPhoto={openToyPhotoChoice} label={ownToy?'Add plushie photo':`Change ${partnerName}'s plushie photo`}/>:LocalizedToy?<LocalizedToy room editingCostume={skinToneOpen&&!!styleOwner&&plushieHasExposedSkin(toyId)} liveCostume={liveCostume} asset={toy} photo={toyPhoto} size={size} artStyle={artStyle}
        containerStyle={controlsContainer} actionsStyle={actionsStyle} costumeIdentity={styleOwner?toyId:undefined}
        onInteract={()=>recordToy()} showActions={!!toyPhoto} heartMode="daily" textureScope={`room-photo:${toyPhoto?.ownerId}:${toyPhoto?.toyId}`} interactionScope={`${careScope}:${slots.couple_doll?.stable_id}:${toyPhoto?.id??'empty'}`}/>
        :<InteractiveDoll room asset={toy} photo={toyPhoto} style={toyViewport} artStyle={artStyle}
         containerStyle={controlsContainer} actionsStyle={actionsStyle}
         onInteract={()=>recordToy()} showActions={!!toyPhoto} heartEffects anchorPulls interactionScope={`${careScope}:${slots.couple_doll?.stable_id}:${toyPhoto?.id??'empty'}`}/>}
      </View>
      {!toyPhoto&&<Text style={[styles.toySubtitle,styles.toyEmptySubtitle]}>{ownToy?'Add a photo of your partner.':`Add your face so ${partnerName} can give you a squeeze.`}</Text>}
      {(!ownToy||!toyPhoto)&&<View style={[styles.toyButtons,toyPhoto&&{position:'absolute',bottom:24,left:28,right:28}]}><Button label={toyPhoto?'Change Photo':'Add Photo'} onPress={toyPhoto?openToyPhotoChoice:()=>selectPhoto('library')}/></View>}
      {ownToy&&!LocalizedToy&&<Text style={styles.caption}>Oops, something went wrong. Please try again.</Text>}
    </View>:<View style={styles.careBody}>
      {!currentRoomCare(data)?<View style={styles.center}><Text style={[styles.caption,styles.careSync]}>Care is syncing. Please return to your room and try again shortly.</Text></View>
        :!careBlocked&&<GardenCareInteraction key={`${careScope}:${retry}`} action={action} arrangement={arrangement} table={slots.table} rug={slots.rug}
          availableHeight={careHeight} complete={completed} onComplete={()=>finishCare(kind as 'food'|'water')}/>}
    </View>}
    {error&&<Text accessibilityRole="alert" style={[styles.error,isCare&&{paddingBottom:Math.max(12,insets.bottom)}]}>{error}</Text>}
    {!isCare&&<View style={{height:insets.bottom}}/>}
    {kind==='toy'&&toyMenuOpen&&<View style={styles.toyMenuLayer}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close plushie menu" style={StyleSheet.absoluteFillObject} onPress={()=>setToyMenuOpen(false)}/>
      <View accessibilityViewIsModal style={[styles.toyMenu,{top:insets.top+56}]}>
        {ownToy&&<><Pressable accessibilityRole="button" accessibilityLabel="Plushies Collection" onPress={()=>{setToyMenuOpen(false);router.push('/(main)/toy-collection');}} style={styles.toyMenuOption}><Feather name="grid" size={23} color="#4C2B22"/><Text style={styles.toyMenuText}>Plushies Collection</Text></Pressable>
        <View style={styles.toyMenuDivider}/></>}
        <Pressable accessibilityRole="button" accessibilityLabel="Change Photo" onPress={()=>{setToyMenuOpen(false);openToyPhotoChoice();}} style={styles.toyMenuOption}><Feather name="image" size={23} color="#4C2B22"/><Text style={styles.toyMenuText}>Change Photo</Text></Pressable>
        {ownToy&&styleOwner&&<><View style={styles.toyMenuDivider}/>
          <Pressable accessibilityRole="button" accessibilityLabel="Skin tone" onPress={()=>{setToyMenuOpen(false);setSkinToneOpen(true);}}
          style={styles.toyMenuOption}><Feather name="sliders" size={23} color="#4C2B22"/><Text style={styles.toyMenuText}>Skin tone</Text></Pressable></>}
      </View>
    </View>}
    <ScreenOverlay withinScreen visible={focused&&photoChoiceOpen} onRequestClose={()=>setPhotoChoiceOpen(false)}><View style={styles.choiceScrim}><Pressable style={StyleSheet.absoluteFillObject} onPress={()=>setPhotoChoiceOpen(false)}/><View style={styles.choiceCard}><Text style={styles.choiceTitle}>Choose how to add photos</Text><Pressable accessibilityRole="button" onPress={()=>selectPhoto('camera')} style={styles.choiceButton}><Text style={styles.buttonText}>Take Photo</Text></Pressable><Pressable accessibilityRole="button" onPress={()=>selectPhoto('library')} style={[styles.choiceButton,styles.choiceButtonSecondary]}><Text style={[styles.buttonText,{color:'#4C2B22'}]}>Upload Photo</Text></Pressable><Pressable onPress={()=>setPhotoChoiceOpen(false)} style={styles.choiceCancel}><Text style={styles.counterText}>Cancel</Text></Pressable></View></View></ScreenOverlay>
    {/* Prepare only this small visual tree during care, not another page or
        business controller. Inactive means no touch, accessibility or Back
        interception; activation still follows the durable intent above. */}
    {isCare&&(preparedCareScope===careScope||!!careCelebration)&&<CareQuestCelebration key={careScope} visible={!!careCelebration} title={kind==='food'?'Yum!':'Ahh!'} message={careCooldownMessage(kind,partnerCare?partnerName:undefined)} icon="heart" roundedHeart={Platform.OS === 'android' && kind === 'food'} onClose={leaveCompletedCare}/>}
    {careStatus&&<CareStatusDialog kind={careStatus} partnerName={partnerCare?partnerName:undefined}
      message={careEntryMessage(data,careStatus,careNow(),ownerId,partnerCare?partnerName:undefined)} onClose={leaveFullCare}/>}
    {celebration?.scope===careScope&&<ReflectCelebration active onComplete={()=>setCelebration(null)}/>}
    {focused&&photoMode&&targetAllowed&&<RoomPhotoEditor key={`${kind}:${photoMode}:${careScope}:${toyId}`} data={data} ownerId={ownerId!} kind="doll" toyId={toyId} toyAsset={toy} initialSource={photoMode} captureOnly onSaved={()=>setCelebration({scope:careScope})} onDailyLimit={()=>setPhotoChangeUsed(true)} onClose={()=>setPhotoMode(null)}/>}
  </KeyboardAvoidingView>;
}

const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:'#FFFAF2'},center:{flex:1,justifyContent:'center',alignItems:'center'},
  header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:18,paddingBottom:12,borderBottomWidth:1,borderBottomColor:'#E9DED2'},
  roomHeader:{backgroundColor:'#502B1E',borderBottomWidth:0},plushieHeaderTitle:{flex:1,paddingHorizontal:8,textAlign:'center',fontSize:22,color:'#FFFFFF'},
  headerTitle:{fontSize:23,fontWeight:'800',color:'#3F271B'},headerAction:{width:44,height:44,alignItems:'center',justifyContent:'center'},title:{fontSize:24,fontWeight:'800',color:'#3F271B',textAlign:'center'},caption:{fontSize:15,color:'#8B796B',textAlign:'center',lineHeight:22},
  careHeaderTitle:{flex:1,textAlign:'center',fontSize:20,paddingHorizontal:8,color:'#FFFFFF'},
  careBody:{flex:1,overflow:'hidden'},careSync:{color:'#4C2B22',backgroundColor:'#FFF7EF',borderRadius:14,overflow:'hidden',marginHorizontal:26,padding:14},
  toyPage:{flex:1,paddingHorizontal:20,paddingBottom:24,overflow:'visible'},toyStage:{position:'absolute',zIndex:1,overflow:'visible'},toyButtons:{flexDirection:'row',gap:12},
  skinTonePicker:{position:'absolute',top:12,left:18,right:18,zIndex:3},
  toySubtitle:{fontSize:16,fontWeight:'400',color:'#745541',textAlign:'center',lineHeight:24,paddingTop:20,paddingBottom:8},
  toyEmptySubtitle:{color:'#FFFFFF',marginTop:'auto',paddingTop:12,paddingBottom:16},
  toyMenuLayer:{...StyleSheet.absoluteFillObject,zIndex:20},toyMenu:{position:'absolute',right:18,width:200,backgroundColor:'#FFFCF7',borderRadius:15,borderWidth:1,borderColor:'#E4D6C5',paddingVertical:4,boxShadow:'0px 5px 18px #4C2B1E26'},toyMenuOption:{flexDirection:'row',alignItems:'center',gap:14,padding:16,minHeight:55},toyMenuText:{fontSize:15,color:'#3F271B'},toyMenuDivider:{height:1,backgroundColor:'#EEE3D5',marginHorizontal:12},
  button:{flex:1,minHeight:54,borderRadius:26,backgroundColor:'#FFD36F',alignItems:'center',justifyContent:'center',paddingHorizontal:18},photoButtonText:{fontSize:17,fontWeight:'800',color:'#4C2B1E',textAlign:'center'},buttonText:{fontSize:17,fontWeight:'800',color:'#FFF9F0',textAlign:'center'},
  counterText:{fontSize:14,color:'#9D6F5C'},
  choiceScrim:{flex:1,justifyContent:'center',paddingHorizontal:28,backgroundColor:'#21120BCC'},choiceCard:{backgroundColor:'#FFFAF2',padding:24,borderRadius:26,gap:14},choiceTitle:{fontSize:23,fontWeight:'800',color:'#4C2B22',textAlign:'center'},choiceButton:{height:54,borderRadius:28,backgroundColor:'#4C2B22',alignItems:'center',justifyContent:'center'},choiceButtonSecondary:{backgroundColor:'#F5DDC1'},choiceCancel:{alignItems:'center',padding:10},
  error:{textAlign:'center',color:'#A43B27',padding:12},
});
