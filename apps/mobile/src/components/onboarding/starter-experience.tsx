import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ScrollView,StyleSheet,Text,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {randomUUID} from 'expo-crypto';
import type {ImagePickerAsset} from 'expo-image-picker';
import {Alert,Pressable} from '@/components/ui/feedback-pressable';
import {onboardingPlushies} from '@/lib/onboarding-plushies';
import {SHOP_PRODUCT_ART} from '@/lib/generated/shop-product-art';
import {readStarter,writeStarter,type StarterGift} from '@/lib/onboarding-gifts';
import {queueGuestStarter} from '@/lib/onboarding';
import {sessionUserId} from '@/lib/session-lifecycle';
import {keepRoomPhotoPreview} from '@/lib/burrow-room-photo-cache';
import {PLUSHIE_SKIN_TONES,usePlushieAppearance,useLivePlushieCostume,usePlushieSkinTone,setPlushieSkinTone} from '@/lib/plushie-appearance';
import {useAppViewport} from '@/lib/app-viewport';
import {ReflectCelebration} from '../main/reflect-celebration';
import {localizedToyModule} from '../burrow/optional-localized-toy';
import {DollPhotoPreview} from '../burrow/doll-photo-preview';
import {plushieArtStyle} from '@/lib/plushie-room-layout';
import {InteractiveDoll} from '../burrow/interactive-doll';
import {pickRoomPhoto,renderPhotoAdjustment} from '../burrow/room-photo';
import {PlushiePhotoCropper} from '../burrow/plushie-photo-cropper';
import {OnboardingButton} from './burrow-onboarding-pages';
import {ONBOARDING_CREAM,ONBOARDING_INK,onboardingProfileHeader} from '@/lib/burrow-onboarding-design';
import {SurpriseGiftbox} from '../burrow/surprise-composer-ui';

const introGiftSize=170;

function Screen({title,copy,children,footer,profileHeader=false,celebrate=false,interactiveToy=false,toyPage=false,alternateHeading}:{title:string;copy?:string;children:ReactNode;footer:ReactNode;profileHeader?:boolean;celebrate?:boolean;interactiveToy?:boolean;toyPage?:boolean;alternateHeading?:{title:string}}){
  const insets=useSafeAreaInsets();
  const {width,height}=useAppViewport();
  const [touchingToy,setTouchingToy]=useState(false);
  const header=onboardingProfileHeader(width,insets.top);
  const renderHeading=(title:string,copy?:string)=>{
    // The longer Inter ExtraBold line needs just under 14 em, including pixel rounding.
    const twoLines=toyPage&&title.includes('\n');
    return <><Text accessibilityRole="header" numberOfLines={twoLines?2:undefined} adjustsFontSizeToFit={twoLines}
      style={[s.title,profileHeader&&{fontSize:header.title},twoLines&&{fontSize:Math.min(27,(width-48)/14)}]}>{title}</Text>
    {copy&&<Text style={[s.copy,profileHeader&&{fontSize:header.body,lineHeight:26,marginTop:header.gap,color:'#17110C'}]}>{copy}</Text>}</>;
  };
  const heading=renderHeading(title,copy);
  return <View style={[s.screen,{paddingTop:insets.top+12,paddingBottom:insets.bottom+12}]}>
    <ScrollView scrollEnabled={!touchingToy} contentContainerStyle={[s.content,profileHeader&&{justifyContent:'flex-start',paddingTop:header.top-insets.top-12,gap:0}]}>
    {toyPage?<View style={s.toyHeading}><View style={s.headingColumn}>{heading}</View>
      {alternateHeading&&<View style={[s.headingColumn,s.headingMeasure]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{renderHeading(alternateHeading.title)}</View>}</View>:profileHeader?<View style={{minHeight:Math.max(0,(height-introGiftSize)/2-header.top),paddingBottom:24}}>{heading}</View>:heading}
    {toyPage?<View style={s.readyToy} onTouchStart={()=>setTouchingToy(interactiveToy)}
      onTouchEnd={()=>setTouchingToy(false)} onTouchCancel={()=>setTouchingToy(false)}>{children}</View>:children}</ScrollView><View style={[s.footer,toyPage&&{minHeight:Math.max(50,width*125/900)*2+10,justifyContent:'flex-end'}]}>{footer}</View>{celebrate&&<ReflectCelebration active/>}</View>;
}
export function StarterExperience({owner,identity,done}:{owner:string|null;identity:()=>Promise<string|null>;done:()=>void}){
  const saved=owner?readStarter(owner):null;
  const [index,select]=useState(()=>Math.max(0,onboardingPlushies.findIndex(row=>row.id===saved?.toyId)));
  const [stage,setStage]=useState<'choice'|'photo'|'ready'>(saved?(saved.photo?'ready':'photo'):'choice');
  const [tone,setTone]=useState<number|null>(null);
  const [picked,setPicked]=useState<ImagePickerAsset|null>(null);
  const [photo,setPhoto]=useState<StarterGift['photo']>(saved?.photo);
  const [busy,setBusy]=useState(false),lock=useRef(false);
  const item=onboardingPlushies[index], group=index<4?0:4;
  const [playingWithToy,setPlayingWithToy]=useState(false);
  const [celebrate,setCelebrate]=useState(false);
  const defaultTone=usePlushieSkinTone(owner??undefined);
  const base=SHOP_PRODUCT_ART[item.id];
  const native=stage==='choice'?undefined:localizedToyModule();
  const liveCostume=useLivePlushieCostume(base,item.id,tone??defaultTone,!!native&&stage!=='choice');
  const art=usePlushieAppearance(base,owner??undefined,item.id,tone??defaultTone,false,!liveCostume||!!picked);
  const LocalizedToy=native?.LocalizedToy, CostumeLayer=native?.CostumeLayer;
  const size=204;
  async function finish(source?:string){
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try{
      const knownOwner=owner??sessionUserId();
      if(!source&&!knownOwner){
        queueGuestStarter(item.id,tone);
        done();
        void identity().catch(()=>{});
        return;
      }
      const user=knownOwner??await identity();
      if(!user||user!==sessionUserId())throw Error('session_changed');
      const existing=readStarter(user);
      if(existing?.photo){select(Math.max(0,onboardingPlushies.findIndex(row=>row.id===existing.toyId)));setPhoto(existing.photo);}
      else{
        const toyId=existing?.toyId??item.id;
        const key=randomUUID();
        const face=source?{id:'local-plushie-starter-'+key,kind:'doll' as const,ownerId:user,toyId,updatedAt:new Date().toISOString()}:undefined;
        if(face&&source)await keepRoomPhotoPreview(face,source);
        writeStarter(user,{toyId,photo:face,photoKey:face?key:undefined});
        if(tone!==null)setPlushieSkinTone(user,tone);
        setPhoto(face);
        setCelebrate(!!face);
      }
      setPicked(null);
      if(source)setStage('ready');
      else done();
    }catch{Alert.alert('Could not save your plushie','Your selection is still here. Please try again.');}
    finally{lock.current=false;setBusy(false);}
  }
  const artStyle=plushieArtStyle(art,size,size,true),scope=owner+item.id;
  const doll=LocalizedToy
      ? <LocalizedToy asset={art} liveCostume={liveCostume} costumeIdentity={item.id} photo={photo} size={size} artStyle={artStyle}
          onInteract={()=>{}} interactionScope={scope} heartMode="daily"/>
      : <InteractiveDoll asset={art} photo={photo} style={{width:size,height:size}} artStyle={artStyle} interactionScope={scope} heartEffects anchorPulls/>;
  if(stage==='choice')return <Screen title="Which best describes your partner?" footer={<OnboardingButton label="Continue" onPress={()=>setStage('photo')}/>}>
    {onboardingPlushies.slice(group,group+4).map((row,i)=><Pressable key={row.id} accessibilityRole="radio" accessibilityState={{selected:index===group+i}} onPress={()=>select(group+i)} style={[s.choice,i===0&&s.firstChoice,index===group+i&&s.selected]}><Text style={s.label}>{row.option}</Text></Pressable>)}
    <Pressable accessibilityRole="button" onPress={()=>select(group===0?4:0)} style={s.switch}><Text style={s.label}>⇄  Switch</Text></Pressable>
  </Screen>;
  const ready=stage==='ready';
  const readyHeading={title:'Your plushie is ready!'};
  return <Screen toyPage interactiveToy={ready&&!!photo} celebrate={ready&&celebrate}
    title={ready?readyHeading.title:item.title}
    alternateHeading={ready?item:readyHeading}
    footer={ready?<OnboardingButton label="Continue" onPress={done}/>:<>
      <OnboardingButton yellow label="Skip for Now" disabled={busy} onPress={()=>void finish()}/>
      <OnboardingButton label="Add Photo" disabled={busy} onPress={()=>void pickRoomPhoto('library').then(asset=>{if(asset)setPicked(asset);}).catch(()=>Alert.alert('Could not open photos','Please try again.'))}/>
    </>}>
    <View pointerEvents={ready?'auto':'none'} style={{width:size,height:size,overflow:playingWithToy?'visible':'hidden'}}
      onTouchStart={ready&&!playingWithToy?()=>setPlayingWithToy(true):undefined}>
      {doll}
      {!playingWithToy&&<View pointerEvents="none" style={[StyleSheet.absoluteFill,{backgroundColor:ONBOARDING_CREAM}]}>
        <DollPhotoPreview asset={art} photo={photo} style={{width:size,height:size}} artStyle={artStyle}
          costumeLayer={liveCostume&&CostumeLayer&&<CostumeLayer costume={liveCostume} width={artStyle.width} height={artStyle.height}/>}/>
      </View>}
    </View>
    <View style={[s.tones,ready&&s.hidden]} pointerEvents={ready?'none':'auto'} accessibilityElementsHidden={ready} importantForAccessibility={ready?'no-hide-descendants':'auto'}>
      {PLUSHIE_SKIN_TONES.map((color,i)=><Pressable key={color} accessibilityRole="radio" accessibilityLabel={'Skin tone '+(i+1)} accessibilityState={{selected:(tone??defaultTone)===i}} onPress={()=>setTone(i)} style={[s.swatch,{backgroundColor:color},(tone??defaultTone)===i&&s.selected]}/>)}
    </View>
    <Text style={ready?s.touchHint:s.label}>{ready?'Try to touch your plushie':'Choose skin tone.'}</Text>
    {picked&&<PlushiePhotoCropper asset={picked} toy={art} onCancel={()=>setPicked(null)} onConfirm={async crop=>{const result=await renderPhotoAdjustment(picked,crop,{width:512,height:512},.8,false);await finish(result.uri);}}/>}
  </Screen>;
}
export function IntroSurprise({owner,done,active=true}:{owner:string|null;done:()=>void;active?:boolean}){
  const [open,setOpen]=useState(false);
  const [preview,setPreview]=useState(false);
  const submitted=owner&&readStarter(owner)?.submitted;
  if(open&&owner){
    const {OnboardingSurpriseComposer}=require('../burrow/surprise-room-screen') as typeof import('../burrow/surprise-room-screen');
    return <OnboardingSurpriseComposer owner={owner} done={done} back={()=>setOpen(false)}/>;
  }
  function skip(){
    const gift=owner?readStarter(owner):null;
    if(owner&&gift?.surprise&&!gift.submitted){
      const {releaseSurpriseFile,normalizeSurpriseDraftFiles}=require('@/lib/surprise-api') as typeof import('@/lib/surprise-api');
      const draft=normalizeSurpriseDraftFiles(gift.surprise);
      writeStarter(owner,{surprise:undefined});
      void Promise.allSettled([releaseSurpriseFile(draft.photoUri),releaseSurpriseFile(draft.audioUri)]);
    }
    done();
  }
  function start(){if(submitted)done();else if(owner)setOpen(true);}
  const Preview=!submitted?(require('../burrow/starter-gift-preview') as typeof import('../burrow/starter-gift-preview')).StarterGiftPreview:null;
  return <View style={{flex:1}}><Screen profileHeader title={submitted?'Your surprise is ready!':'Leave a Little Surprise'} copy={submitted?'Pair with your partner and we’ll send it to them.':'Make your partner happy with a gift animation and a love note.'}
    footer={submitted?<OnboardingButton label="Continue" onPress={done}/>:<><OnboardingButton yellow label="Skip for Now" onPress={skip}/><OnboardingButton label="Make a Surprise" disabled={!owner} onPress={start}/></>}>
    {submitted?<View style={s.gift}><SurpriseGiftbox size={introGiftSize}/></View>:<Pressable accessibilityRole="button" accessibilityLabel="Preview surprise" style={s.gift} onPress={()=>setPreview(true)}>
      <SurpriseGiftbox size={introGiftSize} wobble={active&&!preview}/><Text style={s.label}>Tap to see</Text>
    </Pressable>}
  </Screen>{Preview&&<Preview requested={preview} onClose={()=>setPreview(false)}/>}</View>;
}
const s=StyleSheet.create({
  screen:{flex:1,paddingHorizontal:24,backgroundColor:ONBOARDING_CREAM},content:{flexGrow:1,justifyContent:'center',alignItems:'center',gap:16,paddingVertical:22},
  toyHeading:{width:'100%',minHeight:106,flexDirection:'row',alignItems:'center'},headingColumn:{width:'100%',alignItems:'center'},headingMeasure:{marginLeft:'-100%',opacity:0},hidden:{display:'none'},readyToy:{minHeight:310,alignItems:'center',gap:16},gift:{alignItems:'center',gap:8},footer:{gap:10},title:{fontFamily:'Inter_800ExtraBold',fontSize:27,color:ONBOARDING_INK,textAlign:'center'},
  copy:{fontFamily:'Inter_400Regular',fontSize:17,lineHeight:24,textAlign:'center',color:ONBOARDING_INK},label:{fontFamily:'Inter_700Bold',fontSize:16,color:ONBOARDING_INK,textAlign:'center'},
  firstChoice:{marginTop:16},choice:{width:'100%',minHeight:54,borderRadius:18,backgroundColor:'white',alignItems:'center',justifyContent:'center',borderWidth:2,borderColor:'transparent'},
  selected:{borderColor:ONBOARDING_INK,borderWidth:2},switch:{borderRadius:28,paddingVertical:10,paddingHorizontal:24,backgroundColor:'#FFC548'},
  touchHint:{fontFamily:'Inter_400Regular',fontSize:16,lineHeight:22,color:ONBOARDING_INK,textAlign:'center'},
  tones:{flexDirection:'row',justifyContent:'center',gap:9},swatch:{width:29,height:29,borderRadius:16}
});
