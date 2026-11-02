import {storage} from './native-room-photo-recovery-state';
import {kBurrowRoomPhotoDisplay} from '../apps/mobile/src/shared/storage/keys';
import Svg,{Image as SvgImage} from 'react-native-svg';
import React,{useEffect,useState} from 'react';
import {View,Text,StyleSheet} from 'react-native';
import {registerRootComponent} from 'expo';
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import * as FileSystem from 'expo-file-system/legacy';
import {Image} from '../apps/mobile/src/components/burrow/burrow-image';
import {useRoomPhotoResource} from '../apps/mobile/src/lib/use-room-photo-uri';
import {configureRoomPhotoDisplay,displayedRoomPhoto} from '../apps/mobile/src/lib/room-photo-display';
import {cachedRoomPhotoUri,keepRoomPhotoPreview} from '../apps/mobile/src/lib/burrow-room-photo-cache';
import {prepareBurrowImage} from '../apps/mobile/src/lib/prepared-burrow-images';
import {photoNetworkRequests} from './native-room-photo-recovery-state';
import fixtures from './room-photo-recovery-fixture';
const own={id:'own-qa',ownerId:'photo-qa-owner',kind:'doll',toyId:'qa-plushie',updatedAt:'2026-11-01T12:00:00Z'};
const partner={id:'partner-qa',ownerId:'photo-qa-partner',kind:'frame',updatedAt:'2026-11-01T12:00:00Z'};
const newer={...partner,updatedAt:'2026-11-01T12:01:00Z'};
const dto=photos=>({profile:{id:'photo-qa-owner'},partner:{id:'photo-qa-partner'},pairVersion:'qa-pair',roomPhotoCacheScope:'photo-qa-owner:photo-qa-partner:qa-pair',roomPhotos:photos});
const evidence={cold:false,renders:[],displays:[],errors:[],networkRequests:0};
const lastVisible={};
function Photo({photo,label,svg=false}){
 const r=useRoomPhotoResource(photo,undefined,undefined,{room:true});
 const gap=!!lastVisible[label]&&!r.uri;if(r.uri)lastVisible[label]=r.uri;
 if(evidence.renders.length<60)evidence.renders.push({label,version:photo.updatedAt,visible:!!r.uri,pending:!!r.pendingUri,gap});
 return <View><Text>{label}</Text><View style={s.photo}>
  <Text style={{position:"absolute"}}>CAMERA PLACEHOLDER</Text>
  {svg?<Svg width={180} height={190} viewBox="0 0 180 190">
   {r.uri&&<SvgImage href={{uri:r.uri}} width={180} height={190}/>}
   {r.pendingUri&&<SvgImage href={{uri:r.pendingUri}} width={180} height={190} opacity={0} onLoad={()=>{evidence.displays.push(label+' SVG');r.onLoad(r.pendingUri);}}/>}
  </Svg>:<>
   {r.uri&&<Image source={{uri:r.uri}} style={StyleSheet.absoluteFill} contentFit="cover" onError={()=>{evidence.errors.push('visible '+label);r.onError(r.uri);}}/>}
   {r.pendingUri&&<Image source={{uri:r.pendingUri}} style={[StyleSheet.absoluteFill,{opacity:0}]} contentFit="cover"
    onDisplay={()=>{evidence.displays.push(label+' Expo SharedRef');r.onLoad(r.pendingUri);}} onError={()=>{evidence.errors.push('pending '+label);r.onError(r.pendingUri);}}/>}
  </>}
 </View></View>;
}
function Screen(){
 const [photos,setPhotos]=useState(null),[status,setStatus]=useState('Preparing isolated files');
 useEffect(()=>{let live=true,timers=[];
  (async()=>{
   const initialPartner=cachedRoomPhotoUri(newer)?newer:partner;
   evidence.cold=!!cachedRoomPhotoUri(own)&&!!cachedRoomPhotoUri(initialPartner);
   for(const [p,base64]of [[own,fixtures.own],[initialPartner,initialPartner===newer?fixtures.newer:fixtures.partner]]){
    const uri=cachedRoomPhotoUri(p)??await keepRoomPhotoPreview(p,'data:image/jpeg;base64,'+base64);await prepareBurrowImage({uri},512);
   }
   // Simulate the prior release's viewer/pair-scoped own-photo pointer.
   const prior=JSON.parse(storage.getString(kBurrowRoomPhotoDisplay.name)||'[]');
   storage.set(kBurrowRoomPhotoDisplay.name,JSON.stringify(prior.map(e=>e.photo?.ownerId===own.ownerId?{...e,scope:own.ownerId+':old-partner:old-pair'}:e)));
   configureRoomPhotoDisplay(null,true,undefined,true);configureRoomPhotoDisplay(dto([own,initialPartner]),true,undefined,true);
   evidence.initialPointers={own:!!displayedRoomPhoto(own),partner:!!displayedRoomPhoto(initialPartner)};
   evidence.legacyScopeMigrated=!evidence.cold||JSON.parse(storage.getString(kBurrowRoomPhotoDisplay.name)||'[]').some(e=>e.photo.ownerId===own.ownerId&&e.scope==='self:'+own.ownerId);
   if(!live)return;setPhotos([own,initialPartner]);setStatus('Restored cached photos');
   timers.push(setTimeout(async()=>{
    const uri=await keepRoomPhotoPreview(newer,'data:image/jpeg;base64,'+fixtures.newer);await prepareBurrowImage({uri},512);
    if(!live)return;configureRoomPhotoDisplay(dto([own,newer]),true,undefined,true);setPhotos([own,newer]);setStatus('Partner update: old stays until display');
   },2000));
   timers.push(setTimeout(async()=>{
    evidence.networkRequests=photoNetworkRequests();evidence.finalPointers={own:!!displayedRoomPhoto(own),partner:displayedRoomPhoto(newer)?.photo.updatedAt===newer.updatedAt};
    evidence.filesValid=await Promise.all([own,newer].map(async p=>!!cachedRoomPhotoUri(p)&&(await FileSystem.getInfoAsync(cachedRoomPhotoUri(p))).exists));
    evidence.pass=evidence.legacyScopeMigrated&&evidence.finalPointers.own&&evidence.finalPointers.partner&&evidence.filesValid.every(Boolean)&&!evidence.errors.length&&!evidence.renders.some(r=>r.gap)&&evidence.networkRequests===0&&(!evidence.cold||evidence.initialPointers.own&&evidence.initialPointers.partner);
    await FileSystem.writeAsStringAsync(FileSystem.documentDirectory+'photo-recovery-result.json',JSON.stringify(evidence,null,2));
    console.log('PHOTO_RECOVERY_QA',JSON.stringify(evidence));if(live)setStatus(evidence.pass?'PASS':'FAIL');
   },11000));
  })().catch(error=>{evidence.errors.push(String(error));console.error('PHOTO_RECOVERY_QA',String(error));if(live)setStatus('FAIL '+String(error));});
  return()=>{live=false;timers.forEach(clearTimeout);};
 },[]);
 return <View style={s.root}><Text style={s.title}>Photo cache recovery QA</Text><Text accessibilityLabel="qa-result">{status}</Text>{photos&&photos.map((photo,i)=><Photo key={photo.id} photo={photo} svg={!i} label={i?'PARTNER':'SELF'}/>)}</View>;
}
const Stack=createNativeStackNavigator();
function App(){return <NavigationContainer><Stack.Navigator screenOptions={{headerShown:false}}><Stack.Screen name="QA" component={Screen}/></Stack.Navigator></NavigationContainer>;}
const s=StyleSheet.create({root:{flex:1,paddingTop:70,alignItems:'center',gap:20,backgroundColor:'#FFF7E7'},title:{fontSize:22,fontWeight:'700'},photo:{width:180,height:190,backgroundColor:'#EEE',justifyContent:'center',alignItems:'center'}});
registerRootComponent(App);
