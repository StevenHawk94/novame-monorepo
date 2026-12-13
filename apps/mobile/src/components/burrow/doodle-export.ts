import * as FileSystem from 'expo-file-system/legacy';
import { Platform, Share, ToastAndroid } from 'react-native';
import { sessionEpoch } from '@/lib/session-lifecycle';
import { DOODLE_BACKGROUND } from '@novame/domain';
import type { LocalDoodle } from '@/lib/doodle-room';
import { exportDoodleJpeg } from './doodle-canvas';
import { doodleAspect, doodlePhotoUri } from './doodle-work-view';

export async function exportDoodle(work:LocalDoodle,id:string){
  const epoch=sessionEpoch();
  const background=work.drawing.version===1?DOODLE_BACKGROUND:work.drawing.background;
  const bytes=await exportDoodleJpeg(work.drawing.strokes,doodleAspect(work),background,doodlePhotoUri(work));
  if(!bytes||epoch!==sessionEpoch())throw Error('doodle_export_cancelled');
  const encoding=FileSystem.EncodingType.Base64;
  if(Platform.OS==='android'){
    const files=FileSystem.StorageAccessFramework;
    const destination=await files.requestDirectoryPermissionsAsync();
    if(!destination.granted||epoch!==sessionEpoch())return;
    const uri=await files.createFileAsync(destination.directoryUri,`doodle-${id}`,'image/jpeg');
    try{
      if(epoch!==sessionEpoch())throw Error('doodle_export_cancelled');
      await files.writeAsStringAsync(uri,bytes,{encoding});
    }catch(error){
      await files.deleteAsync(uri,{idempotent:true}).catch(()=>{});
      throw error;
    }
    ToastAndroid.show('Doodle exported.',ToastAndroid.SHORT);
    return;
  }
  if(Platform.OS!=='ios'||!FileSystem.cacheDirectory)throw Error('doodle_export_unavailable');
  const uri=`${FileSystem.cacheDirectory}doodle-${id}.jpg`;
  await FileSystem.writeAsStringAsync(uri,bytes,{encoding});
  try{
    if(epoch!==sessionEpoch())throw Error('doodle_export_cancelled');
    await Share.share({url:uri});
  }finally{
    await FileSystem.deleteAsync(uri,{idempotent:true}).catch(()=>{});
  }
}
