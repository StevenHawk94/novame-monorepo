import {useIsFocused} from '@react-navigation/native';
import {FramePhotoFlow} from './frame-photo-flow';
import {PaletteIcon,GalleryPalette} from './gallery-palette';
import {GalleryThemeContext,galleryThemes,type GalleryTheme} from '@/lib/gallery-theme';
import {Pressable} from '@/components/ui/feedback-pressable';
import {ShopPlusBadge} from './shop-item-price';
import DateTimePicker from '@react-native-community/datetimepicker';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {useAppViewport} from '@/lib/app-viewport';
import {PixelRatio,ActivityIndicator,AppState,BackHandler,KeyboardAvoidingView,Platform,StatusBar,FlatList,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import { Image } from './burrow-image';
import {AppModal as Modal} from '@/components/layout/app-modal';
import { router,useFocusEffect } from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useBurrowSelector} from '@/lib/burrow-store';
import {useGalleryScope,useGalleryDisplayScope,subscribeGalleryChanges} from '@/lib/gallery-scope';
import {sessionEpoch,sessionUserId} from '@/lib/session-lifecycle';
import {FramedPhoto,GalleryPhoto} from './gallery-photo';
import {galleryPresentation,saveGalleryLayout,editGalleryPhoto,refreshGalleryAfterSource,setGalleryTheme,galleryVisitorSeed,deliverBatch,localPhoto,pickGalleryBatch,readArchive,recoverExhibit,setDates,subscribeGalleryArchive,syncGallery,type Scope} from '@/lib/gallery';
import {compareExhibits,galleryAudience,galleryRows,galleryAspect,galleryScene,type GalleryStyle,occasion,validDay,validLabel,type Exhibit,type GalleryDates} from '@/lib/gallery-model';
import {GalleryScenery,GalleryVisitors,useVisitorViewport} from './gallery-scenery';
import {useGallerySourcePhotos,type LocalPiece} from '@/lib/gallery-source-photos';
import * as art from '@/lib/gallery-art';

type Panel='core'|'themes'|'dates'|'menu'|'setup'|'date'|'photo'|'photoDate'|null;
type Piece=LocalPiece & GalleryStyle;
const messages:Record<string,string>={
 quota_reached:'You’ve used your 50 imports for the last 30 days.',
 plus_required:'Gallery imports require Plus.',pair_changed:'Your pairing has changed. Reopen Gallery.',
 invalid_photo:'This photo could not be prepared.',setup_required:'Add your special dates first.',
};
function Button({label,onPress,disabled=false,primary=false}:{label:string;onPress:()=>void;disabled?:boolean;primary?:boolean}){
 const theme=React.useContext(GalleryThemeContext);
 return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button,{backgroundColor:primary?theme.metal:theme.panel,borderColor:theme.metal},disabled&&{opacity:.55}]}><Text style={[styles.buttonLabel,primary&&{color:theme.ink}]}>{label}</Text></Pressable>;
}
function MenuButton({label,onPress,plus=false,disabled=false}:{label:string;onPress:()=>void;plus?:boolean;disabled?:boolean}){
 const theme=React.useContext(GalleryThemeContext);
 return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={[styles.button,styles.menuButton,{backgroundColor:theme.control,borderColor:theme.metal}]}>
  <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.buttonLabel,{textAlign:'left',fontSize:13}]}>{label}</Text>
  {plus&&<View pointerEvents="none" style={styles.menuBadge}><ShopPlusBadge compact scale={0.8}/></View>}
 </Pressable>;
}
function GalleryPlaque({children,special=false}:{children:string;special?:boolean}){
 const theme=React.useContext(GalleryThemeContext);
 return <View style={styles.plaque}>
  <View style={[styles.plaqueShadow,{backgroundColor:theme.shade}]}/>
  <View style={[styles.plaqueRim,{backgroundColor:theme.edge}]}>
   <View style={[styles.plaqueFace,{minHeight:2+Math.ceil((special?16:15)*Math.min(1.3,PixelRatio.getFontScale())),backgroundColor:special?theme.occasionPlaque:theme.plaque,borderTopColor:theme.metal,borderLeftColor:theme.metal,borderBottomColor:theme.edge,borderRightColor:theme.edge}]}>
    <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit minimumFontScale={.76} numberOfLines={special&&children.length>12?2:1} style={[styles.plaqueText,special&&styles.occasionText,{color:theme.ink}]}>{children}</Text>
   </View>
  </View>
 </View>;
}
function GalleryWall({pieces,dates,scope,previous,width,height,open,repair,working,paused}:{paused:boolean;working:boolean;scope:Scope;previous?:string[][];pieces:Piece[];dates:Record<string,GalleryDates>;width:number;height:number;open:(p:Piece)=>void;repair:(p:Piece)=>void}){
 const owner=scope.owner;
 const [roster,setRoster]=useState(()=>galleryVisitorSeed(owner));
 useEffect(()=>{
  const refresh=()=>{
   const next=galleryVisitorSeed(owner);
   setRoster(prev=>prev.until===next.until&&prev.seed===next.seed?prev:next);
  };
  const timer=setTimeout(refresh,Math.max(1,roster.until-Date.now()));
  const listener=AppState.addEventListener('change',state=>{if(state==='active')refresh();});
  return ()=>{clearTimeout(timer);listener.remove();};
 },[owner,roster]);
 const seed=roster.seed;
 const safe=useSafeAreaInsets();
 const bottomInset=Platform?.OS==='android'?safe.bottom??0:0;
 const {scale,wallHeight,floorHeight:usableFloor,lamps}=galleryScene(width,Math.max(1,height-bottomInset));
 const floorHeight=usableFloor+bottomInset;
 const edge=Math.max(1,PixelRatio.roundToNearestPixel(2*scale));
 const spans=Math.max(1,Math.round(width/(137*scale)));
 const pitch=width/spans;
 const wall=React.useMemo(()=>pieces.map(piece=>{
  const caption=occasion(piece.taken,dates[piece.generation]);
  return {width:piece.width,height:piece.height,ratio:piece.ratio,caption,special:!!caption,
    key:[piece.id,piece.taken,galleryAspect(piece),Number(!!caption)].join('|')};
 }),[pieces,dates]);
 const fontScale=PixelRatio.getFontScale();
 const {pages,length,layout}=React.useMemo(()=>galleryRows(wall,width,wallHeight,scale,edge,fontScale,previous),
  [wall,width,wallHeight,scale,edge,fontScale,previous]);
 useEffect(()=>{
  if(working||!scope.generation||!wall.length)return;
  if(JSON.stringify(layout)===JSON.stringify(previous))return;
  const timer=setTimeout(()=>{try{saveGalleryLayout(scope,layout);}catch{/* An obsolete room cannot publish. */}},150);
  return ()=>clearTimeout(timer);
 },[layout,wall,scope,previous,working]);
 const viewport=useVisitorViewport(width,scale,paused||working);
 const pageWidth=(i:number)=>Math.min(width,length-i*width);
 return <><GalleryScenery width={width} wallHeight={wallHeight} floorHeight={floorHeight} scale={scale}/><FlatList bounces={false} overScrollMode="never" horizontal showsHorizontalScrollIndicator={false} initialNumToRender={2} windowSize={5}
  onScrollBeginDrag={()=>viewport.scrolling(true)} onScrollEndDrag={()=>viewport.scrolling(false)}
  onMomentumScrollBegin={()=>viewport.scrolling(true)} onMomentumScrollEnd={()=>viewport.scrolling(false)}
  onScroll={event=>viewport.scroll(event.nativeEvent.contentOffset.x)} scrollEventThrottle={16}
  data={pages} keyExtractor={(_,i)=>String(i)}
  getItemLayout={(_,i)=>({length:pageWidth(i),offset:width*i,index:i})}
  renderItem={({item:photos,index:page})=>{
    const {bench,cast:rosterForPage}=galleryAudience(page,pieces.length,seed);
    const span=pageWidth(page);
    const benchEnd=width*.04+83*scale;
    const left=bench?benchEnd:0;
    const cast=rosterForPage.slice(0,Math.max(0,Math.floor((span-left)/(114*scale))));
    return <View style={{width:pageWidth(page),height,overflow:'hidden'}}>
     <GalleryScenery page={page} width={width} wallHeight={wallHeight} floorHeight={floorHeight} scale={scale}/>
     <View style={{height:wallHeight,width:'100%'}}>
      {lamps.map((x,col)=><Image key={col} source={art.lamp} contentFit="fill" style={{position:'absolute',left:x-47*scale,top:0,width:94*scale,height:108*scale}}/>)}
      {photos.map(size=>{
        const index=size.i,p=pieces[index],caption=wall[index].caption;
        const windowSize={width:PixelRatio.roundToNearestPixel(size.width),height:PixelRatio.roundToNearestPixel(size.height)};
        return <Pressable accessibilityRole="imagebutton" accessibilityLabel={[caption,p.taken].filter(Boolean).join(', ')} key={p.id}
         onPress={()=>open(p)} style={{position:'absolute',left:size.left-page*width,width:size.footprint,
          top:size.top,alignItems:'center'}}>
         <FramedPhoto thumbnail photo={p} uri={p.uri??localPhoto(owner,p)} special={!!caption} windowSize={windowSize}
           onError={()=>repair(p)} scale={scale} edge={edge}/>
         {!!caption&&<GalleryPlaque special>{caption}</GalleryPlaque>}
         <GalleryPlaque>{new Date(p.taken+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})}</GalleryPlaque>
        </Pressable>;
      })}
     </View>
     <View pointerEvents="none" style={{position:'absolute',left:0,right:0,bottom:floorHeight-9*scale,height:67*scale,overflow:'hidden'}}>
      {Array.from({length:spans+1},(_,i)=><Image key={'swag'+i} source={art.swag} contentFit="fill" style={{position:'absolute',top:0,left:(i-.5)*pitch,width:pitch+scale,height:40*scale}}/>)}
      {Array.from({length:spans},(_,i)=><Image key={'post'+i} source={art.post} contentFit="fill" style={{position:'absolute',top:0,left:(i+.5)*pitch-13*scale,width:27*scale,height:67*scale}}/>)}
     </View>
     {bench&&span>=benchEnd&&<Image source={art.bench} style={{position:'absolute',left:width*.04,bottom:bottomInset+usableFloor*.24,width:83*scale,height:54*scale}}/>}
     {!!cast.length&&<GalleryVisitors page={page} screenWidth={width} viewport={viewport} cast={cast} left={left} width={span-left} floorHeight={usableFloor} bottomInset={bottomInset} scale={scale}/>}
    </View>;
  }}/></>;
}
function FirstPhoto({empty}:{empty:boolean}){
 const active=useIsFocused();
 const data=useBurrowSelector(s=>s.data,(a,b)=>a?.profile.id===b?.profile.id&&a?.partner?.id===b?.partner?.id&&a?.pairVersion===b?.pairVersion&&a?.photoUsage===b?.photoUsage&&a?.localDate===b?.localDate&&a?.roomPhotos===b?.roomPhotos&&a?.hasPlus===b?.hasPlus);
 if(!data)return null;
 return <FramePhotoFlow data={data} visible active={active} onClose={()=>{}} renderLibraryButton={(choose,busy)=>empty&&<View style={styles.empty}>
   <Button label="Upload your first photo" disabled={busy} onPress={choose}/>
   <Text style={styles.emptyText}>All the photos you share in the app will display here.</Text>
 </View>}/>;
}
export function GalleryScreen(){
 const verified=useGalleryScope(),gen=useGalleryDisplayScope(),owner=useBurrowSelector(s=>s.data?.profile.id??null);
 const peer=useBurrowSelector(s=>s.data?.partner?.id);
 const plus=useBurrowSelector(s=>!!s.data?.hasPlus);
 if(!owner||owner!==sessionUserId())return <View style={styles.sheet}><Button label="Back" onPress={()=>router.back()}/><Text>Open Gallery from your signed-in Burrow.</Text></View>;
 return <GalleryRoom key={owner+':'+gen} offlineArchive={verified===null} scope={{owner,generation:gen??'',epoch:sessionEpoch()}} peer={peer} plus={plus}/>;
}
function GalleryRoom({scope:s,peer,plus,offlineArchive}:{scope:Scope;peer?:string|null;plus:boolean;offlineArchive:boolean}){
 const insets=useSafeAreaInsets();
 const [archive,setArchive]=useState(()=>readArchive(s.owner));
 const [panel,setPanel]=useState<Panel>(null),[selection,select]=useState<Piece|null>(null);
 const [fields,setFields]=useState(['','','']),[error,setError]=useState('');
 // Keep typing native; a keystroke must not reconcile the entire photo wall.
 const nameDraft=useRef('');
 const setLabel=(value:string)=>{nameDraft.current=value;};
 const [editingDate,editDate]=useState<number|null>(null),[draftDay,setDraftDay]=useState(()=>new Date());
 const applyPhotoDay=(value:string)=>{
  if(!selected)return;
  if(value!==selected.taken){
   if(!savePhoto({day:value}))return;
  }
  editDate(null);setPanel('photo');setError('');
 };
 const applyDay=(index:number,day:Date)=>{
  const value=[day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
  if(index===-1)return applyPhotoDay(value);
  setFields(prev=>prev.map((f,i)=>i===index?value:f));editDate(null);
 };
 const viewport=useAppViewport();
 const [working,work]=useState(false),[measured,resize]=useState<{width:number;height:number}>();
 const size=measured??{width:viewport.width,height:Math.max(1,viewport.height-insets.top-58)};
 const [headerHeight,setHeaderHeight]=useState(insets.top+58);
 const addDraft=useRef({fields:['','',''],label:''});
 const mounted=useRef(true),busy=useRef(false),repairs=useRef(new Set<string>());
 const [revision,bump]=useState(0);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const changed=useCallback(()=>{if(mounted.current)setArchive(readArchive(s.owner));},[s.owner]);
 useEffect(()=>subscribeGalleryArchive(s.owner,changed),[s.owner,changed]);
 const perform=useCallback(async(task:()=>Promise<void>)=>{
  if(busy.current)return;
  busy.current=true;work(true);setError('');
  try{await task();}catch(e){if(mounted.current)setError(messages[e instanceof Error?e.message:'']??'Couldn’t prepare these photos. Please try again.');}
  finally{busy.current=false;if(mounted.current){changed();work(false);}}
 },[changed]);
 // No local dates means unknown until this relationship's list has arrived.
 const focused=useIsFocused();
 const android=Platform?.OS==='android';
 const [checkedDates,setCheckedDates]=useState(false);
 const [datesUnavailable,setDatesUnavailable]=useState(false);
 const sync=useCallback(async()=>{
  try{
   await syncGallery(s);
   const latest=readArchive(s.owner);
   if(mounted.current){
     // MMKV notifications may arrive after the list promise resolves.
     setDatesUnavailable(false);
     setArchive(latest);
     setCheckedDates(!latest.dates[s.generation]);
   }
   if(s.generation&&latest.jobs.some(j=>j.generation===s.generation)){
    await deliverBatch(s);await syncGallery(s);
   }
  }catch{
   // A failed lookup is not confirmation that this pair needs to enter dates.
   if(android&&mounted.current)setDatesUnavailable(true);
  }
 },[s.owner,s.generation,s.epoch]);
 useFocusEffect(useCallback(()=>{
  if(offlineArchive)return;
  let active=true;
  void sync();
  let wake:ReturnType<typeof setTimeout>|undefined;
  const unsubscribe=subscribeGalleryChanges(owner=>{
   if(owner!==s.owner||AppState.currentState!=='active'||wake)return;
   wake=setTimeout(()=>{
    wake=undefined;
    if(active&&AppState.currentState==='active')void Promise.resolve().then(()=>refreshGalleryAfterSource(s)).catch(()=>{});
   },120);
  });
  const timer=setInterval(()=>{if(active&&AppState.currentState==='active')void sync();},30000);
  const listener=AppState.addEventListener('change',state=>{if(active&&state==='active')void sync();});
  return()=>{active=false;unsubscribe();clearTimeout(wake);clearInterval(timer);listener.remove();};
 },[sync,offlineArchive,changed]));
 const setup=!!s.generation&&!archive.dates[s.generation]&&(!peer||checkedDates)&&!offlineArchive&&!panel;
 const sources=useGallerySourcePhotos(s,peer,archive.openedAt?.[s.generation]);
 const wall:Piece[]=[...Object.values(archive.items),...Object.values(archive.personalRecaps??{}).map(p=>({...p,uri:localPhoto(s.owner,p)}))];
 for(const source of sources){
   const item=wall.find(p=>p.id===source.id||p.generation===source.generation&&p.source==='frame'&&source.source==='frame'&&Date.parse(p.published)===Date.parse(source.published));
   const hidden=archive.hiddenSources?.[s.generation+':'+source.id]||
     source.source==='frame'&&archive.hiddenSources?.[s.generation+':frame-time:'+Date.parse(source.published)];
   if(!item)wall.push({...source,hidden});
   else if(!item.local||hidden)wall[wall.indexOf(item)]={...item,uri:source.uri,local:true,
     width:item.width||source.width,height:item.height||source.height,hidden:item.hidden||hidden};
 }
 const pieces=wall.map(p=>galleryPresentation(archive,p)).filter(p=>p.local&&!p.hidden&&!archive.hiddenSources?.[p.generation+':'+p.id]&&
   !(p.source==='frame'&&archive.hiddenSources?.[p.generation+':frame-time:'+Date.parse(p.published)])).sort((a,b)=>a.taken===b.taken?
   Number(!!occasion(b.taken,archive.dates[b.generation]))-Number(!!occasion(a.taken,archive.dates[a.generation]))||compareExhibits(a,b):compareExhibits(a,b));
 const checkingDates=android&&!!peer&&!!s.generation&&!archive.dates[s.generation]&&!checkedDates&&!offlineArchive&&!pieces.length&&!panel;
 const selected=selection&&pieces.find(p=>p.generation===selection.generation&&(p.id===selection.id||
  p.source==='frame'&&selection.source==='frame'&&Date.parse(p.published)===Date.parse(selection.published)));
 const shown=setup?'setup':!selected&&(panel==='photo'||panel==='photoDate')?null:panel;
 const shared=!!selected&&!!peer&&selected.generation===s.generation&&!archive.personalRecaps?.[selected.id];
 useEffect(()=>{
  if(selection&&!selected&&(panel==='photo'||panel==='photoDate')){
   editDate(null);select(null);setPanel(null);setError('');
  }
 },[selection,!!selected,panel]);
 function savePhoto(patch:GalleryStyle & {day?:string}){
  if(!selected)return false;
  try{
   editGalleryPhoto(s,selected,patch);changed();setError('');
   if(!offlineArchive&&(shared||patch.day))void Promise.resolve().then(()=>refreshGalleryAfterSource(s)).catch(()=>{});
   return true;
  }
  catch{setError('Couldn’t save this change. Please try again.');editDate(null);return false;}
 }
 const remaining=Math.max(0,(archive.remaining[s.generation]??50)-archive.jobs.filter(j=>j.generation===s.generation).length);
 const theme=galleryThemes[archive.theme as GalleryTheme]??galleryThemes.ruby;
 const close=()=>{editDate(null);if(shown==='photoDate'){setPanel('photo');setError('');return;}if(shown==='setup'){router.back();return;}setPanel(null);setError('');};
 const submit=()=>perform(async()=>{
  if(shown==='setup'||shown==='core'){
   if(!fields.every(validDay)){setError('Enter three valid dates as YYYY-MM-DD.');return;}
   const low=!peer||s.owner<peer;
   const dates={anniversary:fields[0],birthdayLow:fields[low?1:2],birthdayHigh:fields[low?2:1]};
   if(shown==='setup')setDates(s,'setup',{dates});
   else for(const [key,day] of Object.entries(dates)){
    const prior=archive.dates[s.generation]?.[key];
    setDates(s,'date',{key,date:{day,label:typeof prior==='object'?prior.label:key==='anniversary'?'Anniversary':'Birthday'}});
   }
  }else{
   const label=nameDraft.current.trim();
   if(!validDay(fields[0])||!validLabel(label)){setError('Enter a valid date and a name of up to 15 characters.');return;}
   const {randomUUID}=await import('expo-crypto');
   await setDates(s,'date',{key:customKey.current??(customKey.current=randomUUID()),date:{day:fields[0],label:label.trim()}});
  }
  changed();setPanel(shown==='core'||editingSaved?'dates':null);void sync();
 });
 const customKey=useRef<string|null>(null);
 const editingSaved=shown==='date'&&!!customKey.current;
 const builtIn=editingSaved&&['anniversary','birthdayLow','birthdayHigh'].includes(customKey.current!);
 const coreForm=shown==='setup'||shown==='core';
 const popover=shown==='themes'||shown==='menu';
 const titleWidth=Math.min(144,size.width*.36)*.85;
 const panelWidth=shown==='menu'?Math.min(Math.round(size.width*.58),237):size.width-24;
 useFocusEffect(useCallback(()=>{if(!popover)return;const back=BackHandler.addEventListener('hardwareBackPress',()=>{setPanel(null);return true;});return()=>back.remove();},[popover]));
 const startSpecialDate=()=>{addDraft.current={fields:['','',''],label:''};setFields(['','','']);setLabel('');customKey.current=null;setError('');setPanel('date');};
 const backDates=()=>{setError('');if(shown==='dates'){setFields(addDraft.current.fields);setLabel(addDraft.current.label);customKey.current=null;setPanel('date');}else setPanel('dates');};
 const savedDateTitle=(key:string,value:string|{label:string;day:string})=>{
  if(key==='birthdayLow'||key==='birthdayHigh'){
   const mine=(key==='birthdayLow')===(s.owner<(peer??s.owner+'z'));
   return mine?'Your birthday':'Partner’s birthday';
  }
  return typeof value==='string'?'Anniversary':value.label;
 };
 const dateRows=(dates:GalleryDates|undefined,forPhoto:boolean)=>Object.entries(dates??{}).map(([key,v])=>{
  const day=typeof v==='string'?v:v.day;
  const title=savedDateTitle(key,v);
  const active=forPhoto&&selected?.taken===day;
  return <Pressable key={key} accessibilityRole="button" accessibilityLabel={title+' · '+day}
   accessibilityState={forPhoto?{selected:active}:undefined}
   style={[styles.savedDate,{backgroundColor:active?theme.control:theme.shade,borderColor:theme.metal}]}
   onPress={()=>{
    if(forPhoto)return applyPhotoDay(day);
    customKey.current=key;setLabel(typeof v==='string'?(key==='anniversary'?'Anniversary':'Birthday'):v.label);
    setFields([day,'','']);setPanel('date');
   }}>
   <Text style={[styles.formText,{flex:1,fontSize:13}]}>{title}</Text>
   <Text style={[styles.formText,{fontSize:12}]}>{new Date(day+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}{active?' ✓':' ›'}</Text>
  </Pressable>;
 });
 const photoDates=selected&&archive.dates[selected.generation];
 const hasPhotoDates=!!photoDates&&Object.keys(photoDates).length>0;
 const manualPhotoDate=()=>{
  if(!selected)return;
  setDraftDay(new Date(selected.taken+'T12:00:00'));editDate(-1);
 };
 return <GalleryThemeContext.Provider value={theme}><View style={[styles.root,{backgroundColor:theme.wall}]}>
  {android&&focused&&<StatusBar barStyle="light-content"/>}
  <View onLayout={e=>setHeaderHeight(e.nativeEvent.layout.height)} style={[styles.header,{backgroundColor:theme.panel,borderBottomColor:theme.metal,paddingTop:insets.top+4}]}>
   <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={()=>router.back()} style={[styles.square,{backgroundColor:theme.control,borderColor:theme.metal}]}><Image source={art.back} style={styles.icon}/></Pressable>
   <View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:insets.top+4,height:44,alignItems:'center',justifyContent:'center'}}>
    <Image accessibilityLabel="Museum" source={art.title} contentFit="contain" style={{width:titleWidth,height:titleWidth/4}}/>
   </View>
   <View style={{flexDirection:'row',gap:(size.width||390)*.015}}>
    <Pressable accessibilityRole="button" accessibilityLabel="Gallery colors" disabled={checkingDates} accessibilityState={{expanded:shown==='themes'}} style={[styles.square,{backgroundColor:theme.control,borderColor:theme.metal}]} onPress={()=>setPanel(current=>current==='themes'?null:'themes')}><PaletteIcon/></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Gallery options" accessibilityState={{expanded:shown==='menu'}} style={[styles.square,{backgroundColor:theme.control,borderColor:theme.metal}]} disabled={offlineArchive||setup||checkingDates} onPress={()=>setPanel(current=>current==='menu'?null:'menu')}><Image source={art.add} style={styles.icon}/></Pressable>
   </View>
  </View>
  <View style={{flex:1}} onLayout={e=>{const {width,height}=e.nativeEvent.layout;resize({width,height});}}>
  {!setup&&size.width>0&&size.height>0&&<GalleryWall paused={!!shown} key={revision} repair={p=>{
    if(p.uri||repairs.current.has(p.id))return;repairs.current.add(p.id);
    void recoverExhibit(s,p).then(ok=>{if(ok&&mounted.current)bump(v=>v+1);}).catch(()=>{});
  }} pieces={pieces} dates={archive.dates} scope={s} working={working} previous={archive.layouts?.[s.generation]} {...size} open={p=>{select(p);setPanel('photo');}}/>}
  {checkingDates?<View style={styles.empty}>
    {datesUnavailable?<Button label="Retry loading special dates" onPress={()=>{setDatesUnavailable(false);void sync();}}/>:
      <View style={{flexDirection:'row',alignItems:'center',padding:6,gap:10}}>
       <ActivityIndicator color="#603c30" accessibilityLabel="Checking special dates"/>
       <Text style={{color:'#603c30',flexShrink:1}}>Checking special dates…</Text>
      </View>}
  </View>:!setup&&!!s.generation&&<FirstPhoto empty={!pieces.length}/>}
  </View>
  {!!error&&!shown&&<Pressable accessibilityRole="alert" onPress={()=>setError('')} style={styles.button}><Text style={styles.formText}>{error}</Text></Pressable>}
  {popover&&<><Pressable accessibilityRole="button" accessibilityLabel="Dismiss panel" style={[StyleSheet.absoluteFill,{top:headerHeight,zIndex:10}]} onPress={()=>setPanel(null)}/>
   <View key={shown} style={[styles.popover,{top:headerHeight+9,width:panelWidth,backgroundColor:theme.panel,borderColor:theme.metal}]}>
    {shown==='menu'&&<View pointerEvents="none" style={{position:'absolute',right:15,top:-7,width:10,height:10,backgroundColor:theme.panel,borderLeftWidth:2,borderTopWidth:2,borderColor:theme.metal,transform:[{rotate:'45deg'}]}}/>}
    {shown==='themes'?<GalleryPalette selected={theme.name} choose={id=>{if(!plus){setPanel(null);router.push('/(main)/(modals)/subscription-paywall');return;}setGalleryTheme(s,id);changed();}}/>:<>
     <MenuButton label="Add Special Date" onPress={startSpecialDate}/>
     <MenuButton label="Bulk upload photos" plus disabled={working} onPress={()=>{
      if(!plus){setPanel(null);router.push('/(main)/(modals)/subscription-paywall');return;}
      setPanel(null);requestAnimationFrame(()=>{void perform(async()=>{await pickGalleryBatch(s,remaining);changed();void deliverBatch(s).then(()=>sync()).catch(()=>{});});});
     }}/>
    </>}
   </View></>}
  <Modal visible={!!shown&&!popover} transparent animationType="fade" onRequestClose={()=>editingDate!==null?editDate(null):close()}>
   <GestureHandlerRootView style={{flex:1}}><KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={styles.scrim}><Pressable accessibilityRole="button" accessibilityLabel="Dismiss panel" disabled={android&&shown==='setup'&&editingDate===null} style={StyleSheet.absoluteFill} onPress={()=>{if(editingDate!==null)editDate(null);else close();}}/>
   {editingDate!==null?<View style={[styles.card,styles.sheet,{width:'100%',maxWidth:390,alignSelf:'center',backgroundColor:theme.panel,borderColor:theme.metal}]}><Text style={styles.heading}>{draftDay.toLocaleDateString()}</Text>
    <DateTimePicker mode="date" value={draftDay} display="spinner" themeVariant="dark" textColor="#ffe0a6"
      onChange={(event,date)=>{if(event.type==='dismissed')editDate(null);else if(date){if(Platform.OS==='ios')setDraftDay(date);else applyDay(editingDate,date);}}}/>
    <View style={{flexDirection:'row',gap:8}}><Button label="Cancel" onPress={()=>editDate(null)}/><Button label="Done" onPress={()=>applyDay(editingDate,draftDay)}/></View>
   </View>:<ScrollView keyboardShouldPersistTaps="handled" key={shown==='photoDate'?'photoDate':'form'} style={[styles.card,{backgroundColor:theme.panel,borderColor:theme.metal},{width:'100%',maxWidth:shown==='photo'?440:365,alignSelf:'center'}]} contentContainerStyle={styles.sheet}>
    {(shown==='dates'||shown==='date'||shown==='core')&&<View style={{flexDirection:'row',justifyContent:'space-between',height:35}}>
     {(shown==='dates'||editingSaved||shown==='core')?<Pressable accessibilityRole="button" accessibilityLabel="Back to dates" onPress={backDates} style={styles.modalIcon}><Image source={art.back} style={{width:12,height:12}}/></Pressable>:<View/>}
     <Pressable accessibilityRole="button" accessibilityLabel="Close special date" onPress={close} style={styles.modalIcon}><Text style={styles.formText}>×</Text></Pressable>
    </View>}
    {shown==='photoDate'&&selected?<>
     <Text style={styles.heading}>Edit Date</Text>
     <Pressable accessibilityRole="button" accessibilityLabel="Choose another date" style={[styles.savedDate,{backgroundColor:theme.shade,borderColor:theme.metal}]}
      onPress={manualPhotoDate}>
      <Text style={[styles.formText,{flex:1}]}>{selected.taken}</Text><Text style={[styles.formText,{fontSize:13}]}>Choose another date ›</Text>
     </Pressable>
     {hasPhotoDates&&<>
      <Text style={[styles.formText,{fontWeight:'700',marginTop:6}]}>Use a special date</Text>
      {dateRows(photoDates,true)}
     </>}
     <Button label="Cancel" onPress={close}/>
    </>:shown==='dates'?<><Text style={[styles.heading,{textAlign:'left'}]}>Saved Dates</Text><Text style={styles.formText}>Pick a date to edit.</Text>
     {dateRows(archive.dates[s.generation],false)}
     <Pressable accessibilityRole="button" onPress={()=>{const d=archive.dates[s.generation]??{},day=(key:string)=>typeof d[key]==='string'?d[key] as string:(d[key] as {day:string}|undefined)?.day??'';const low=!peer||s.owner<peer;setFields([day('anniversary'),day(low?'birthdayLow':'birthdayHigh'),day(low?'birthdayHigh':'birthdayLow')]);setPanel('core');}}><Text style={styles.editLink}>Set birthdays &amp; anniversary</Text></Pressable>
    </>:shown==='photo'&&selected?<GalleryPhoto photo={selected} shared={shared} uri={selected.uri??localPhoto(s.owner,selected)}
      caption={occasion(selected.taken,archive.dates[selected.generation])} size={size} onClose={close}
      onDate={hasPhotoDates?()=>setPanel('photoDate'):manualPhotoDate}
      onSave={patch=>{if(savePhoto(patch))close();}}/>:
      <>{shown==='setup'&&<Image source={art.crest} contentFit="contain" style={{width:44,height:35,alignSelf:'center'}}/>}
       <Text style={[styles.heading,!coreForm&&{textAlign:'left'}]}>{coreForm?'Our Special Dates':builtIn?savedDateTitle(customKey.current!,archive.dates[s.generation][customKey.current!]):editingSaved?'Edit Special Date':'Add Special Date'}</Text>
       {coreForm?<Text style={styles.formText}>Give photos from your special days a gold frame.</Text>:!builtIn?<>
       <Text style={[styles.formText,{fontSize:13}]}>{editingSaved?'':'Mark a day you want to celebrate together.'}</Text><View><Text style={styles.formText}>Name</Text><TextInput accessibilityLabel="Name" placeholder="e.g. First Date" placeholderTextColor="#dfbd99" defaultValue={nameDraft.current} onChangeText={setLabel} style={[styles.input,{backgroundColor:theme.shade,borderColor:theme.metal}]}/></View></>:null}
       {(coreForm?[1,2,0]:[0]).map(i=>{
        const name=coreForm?['Your anniversary','Your birthday','Partner’s birthday'][i]:'Date';
        return <View key={name}><Text style={styles.formText}>{name}</Text>
         <Pressable accessibilityRole="button" accessibilityLabel={name} style={[styles.input,styles.dateField,{backgroundColor:theme.shade,borderColor:theme.metal}]} onPress={()=>{
          setDraftDay(fields[i]?new Date(fields[i]+'T12:00:00'):new Date());editDate(i);
         }}><Text style={styles.formText}>{fields[i]?new Date(fields[i]+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'Select date'}</Text><View style={styles.chevron}/></Pressable></View>;
       })}
       <Button primary label={coreForm?'Save Dates':editingSaved?'Save Changes':'Add Special Date'} onPress={submit} disabled={working}/>
       {android&&shown==='setup'&&<Button label="Back to Burrow" onPress={close}/>}
       {shown==='date'&&!editingSaved&&<Pressable accessibilityRole="button" accessibilityLabel="Edit Saved Dates" onPress={()=>{addDraft.current={fields:[...fields],label:nameDraft.current};setError('');setPanel('dates');}}><Text style={styles.editLink}>Edit Saved Dates</Text></Pressable>}</>}
    {working&&<ActivityIndicator/>}{!!error&&<Text accessibilityRole="alert" style={styles.formText}>{error}</Text>}
   </ScrollView>}</KeyboardAvoidingView></GestureHandlerRootView>
  </Modal>
 </View></GalleryThemeContext.Provider>;
}
const styles=StyleSheet.create({
 popover:{position:'absolute',right:12,zIndex:11,padding:4,gap:3,borderWidth:2,shadowColor:'#2c1520',shadowOffset:{width:3,height:3},shadowOpacity:.7,shadowRadius:0},
 savedDate:{minHeight:44,padding:8,borderWidth:1,flexDirection:'row',alignItems:'center',gap:8},editLink:{fontSize:12,color:'#f1bd86',textDecorationLine:'underline',paddingVertical:8},modalIcon:{width:35,height:35,borderWidth:1,borderColor:'#d29966',alignItems:'center',justifyContent:'center'},
 root:{flex:1,backgroundColor:'#781332'},header:{backgroundColor:'#68132e',borderBottomWidth:3,borderBottomColor:'#eab770',flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:12,paddingBottom:7},
 square:{width:44,height:44,borderWidth:2,borderColor:'#f2be77',backgroundColor:'#742335',alignItems:'center',justifyContent:'center'},icon:{width:20,height:20},title:{fontSize:26,fontWeight:'900',color:'#ffe5ab'},button:{minHeight:44,justifyContent:'center',backgroundColor:'#713e38',borderWidth:2,borderColor:'#e6b277',paddingHorizontal:12,paddingVertical:8},
 menuButton:{height:44,alignItems:'flex-start',justifyContent:'center',paddingLeft:8,paddingRight:57,borderWidth:0},
 menuBadge:{position:'absolute',right:6,top:0,bottom:0,justifyContent:'center'},
 detailDate:{color:'#fff',textAlign:'center'},dateField:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
 chevron:{width:9,height:9,marginRight:4,marginBottom:4,borderRightWidth:2,borderBottomWidth:2,borderColor:'#ffe4bb',transform:[{rotate:'45deg'}]},
 buttonLabel:{color:'#fff2d7',fontWeight:'700',textAlign:'center'},frame:{backgroundColor:'#ffcb69',borderColor:'#a55d29'},featured:{borderColor:'#d89b38',backgroundColor:'#fce4a4'},
 plaque:{alignSelf:'center',maxWidth:'96%',marginTop:4,paddingBottom:2,paddingRight:2},
 plaqueShadow:{position:'absolute',top:2,left:2,bottom:0,right:0,backgroundColor:'#420f24'},
 plaqueRim:{padding:1,backgroundColor:'#743a29'},
 plaqueFace:{justifyContent:'center',borderWidth:1,borderTopColor:'#ffe7a3',borderLeftColor:'#ffdc89',borderBottomColor:'#ae6938',borderRightColor:'#ae6938',backgroundColor:'#f6c777',paddingHorizontal:5},
 plaqueText:{includeFontPadding:false,textAlignVertical:'center',fontSize:11,lineHeight:15,fontWeight:'800',color:'#502332',textAlign:'center'},occasionText:{fontSize:12,lineHeight:16},
 floor:{flex:1,overflow:'hidden',backgroundColor:'#b9794a'},floorRow:{flex:1,flexDirection:'row',borderTopWidth:2,borderColor:'#8c5737'},
 speech:{backgroundColor:'#fff3d5',paddingHorizontal:4,color:'#522e30',fontSize:12},empty:{position:'absolute',top:'38%',maxWidth:'82%',alignSelf:'center',backgroundColor:'#ffefd4',padding:10,borderWidth:3,borderColor:'#9d5b39'},emptyText:{textAlign:'center',backgroundColor:'#ffefd4',padding:12,color:'#603c30'},
 scrim:{flex:1,backgroundColor:'#20100db5',justifyContent:'center',padding:13},card:{flexGrow:0,backgroundColor:'#511c32',borderColor:'#eab16c',borderWidth:4,maxHeight:'88%'},
 sheet:{padding:17,gap:12},heading:{fontWeight:'bold',color:'#ffe4aa',textAlign:'center',fontSize:23},formText:{textAlignVertical:'center',includeFontPadding:false,color:'#ffe4bb',fontSize:16},input:{textAlignVertical:'center',includeFontPadding:false,backgroundColor:'#371526',borderWidth:1,borderColor:'#bb936e',marginTop:4,padding:10,color:'#ffe4bb'},
});
