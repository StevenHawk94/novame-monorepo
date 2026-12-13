import React from 'react';
import * as FS from 'expo-file-system/legacy';
import {Platform,Settings} from 'react-native';
import {Asset} from 'expo-asset';
import {launchImageLibraryAsync} from 'expo-image-picker';
const owner='00000000-0000-4000-8000-000000000001', peer='00000000-0000-4000-8000-000000000002';
const solo=Platform.OS==='ios'&&Settings.get('GalleryProbeCase')==='solo';
const generation=solo?'solo:'+owner:'gallery-test';
const state={data:{profile:{id:owner},partner:solo?null:{id:peer},hasPlus:!solo}};
export const useBurrowSelector=selector=>selector(state);
export const useGallerySourcePhotos=()=>[];
export const useGalleryScope=()=>generation;
export const useGalleryDisplayScope=useGalleryScope;
export const sessionUserId=()=>owner;
export const sessionEpoch=()=>1;
export const subscribeSessionIdentity=()=>()=>{};
export const useIsFocused=()=>true;
export const router={back(){},push(){}};
export const useFocusEffect=callback=>React.useEffect(callback,[callback]);
const edits={};
export const galleryPresentation=(_,p)=>({...p,...edits[p.id]});
export const saveGalleryLayout=(s,groups)=>{data.layouts={[s.generation]:groups};};
export const editGalleryPhoto=(_,p,patch)=>{edits[p.id]={...edits[p.id],...patch,...(patch.day?{taken:patch.day}:{})};};
export const refreshGalleryAfterSource=()=>{};
const items={}, dates=solo?{}:{'gallery-test':{anniversary:'2010-08-19',birthdayLow:'1990-06-12',birthdayHigh:'1993-04-09'}};
const data={items,dates,jobs:[],remaining:solo?{}:{[generation]:50}};
export const setGalleryTheme=(_,theme)=>{data.theme=theme;};
export const pickGalleryBatch=async(_,limit)=>{await launchImageLibraryAsync({mediaTypes:['images'],allowsMultipleSelection:true,selectionLimit:limit,quality:1,exif:true});};
export const galleryVisitorSeed=()=>({seed:0,until:new Date().setHours(24,0,0,0)});
export const subscribeGalleryArchive=()=>()=>{};
export const readArchive=()=>({...data});
export const setDates=async(scope,action,input)=>{if(action==='setup')dates[scope.generation]=input.dates;else dates[scope.generation][input.key]=input.date;};
export const hideExhibit=(_,id)=>{items[id].hidden=true;};
export const recoverExhibit=async()=>false;
export const localPhoto=(_,p)=>FS.documentDirectory+p.id+'.webp';
export const syncGallery=async()=>{throw Error('offline');};
export const deliverBatch=async()=>{};
export async function prepareGalleryFixtures(){
 if(solo)return;
 if(Platform.OS==='ios'&&Settings.get('GalleryProbeCase')==='special')dates[generation].first={label:'First Date',day:'2024-05-17'};
 const images=[
  require('../apps/mobile/assets/burrow-webp/burrow-page/spring-day.webp'),
  require('../apps/mobile/assets/burrow-webp/burrow-page/winter-night.webp'),
  require('../apps/mobile/assets/burrow-webp/burrow-page/summer-day.webp'),
 ];
 for(let i=0;i<60;i++){
  const id='qa-'+i,asset=await Asset.fromModule(images[i%3]).downloadAsync();
  const portraits=Platform.OS==='ios'&&Settings.get('GalleryProbeCase')==='portraits';
  const mixed=Platform.OS==='ios'&&Settings.get('GalleryProbeCase')==='paired';
  const p={id,generation:'gallery-test',taken:mixed?(i===0?'2025-08-19':'2025-01-01'):!portraits&&i%3===0?'2025-08-19':'2025-01-01',published:new Date(1700000000000-i*10000).toISOString(),width:mixed?[123,190,119,95,173,130,73][i%7]:portraits?73:[65,65,180,130,160,190,120][i%7],height:130,source:'frame',local:true};
  if(!(await FS.getInfoAsync(localPhoto(owner,p))).exists)await FS.copyAsync({from:asset.localUri||asset.uri,to:localPhoto(owner,p)});
  items[id]=p;
 }
}
