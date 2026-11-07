import {requireOptionalNativeModule} from 'expo';
import * as FS from 'expo-file-system/legacy';
import {manipulateAsync,SaveFormat} from 'expo-image-manipulator';
import {randomUUID} from 'expo-crypto';
import {sessionEpoch,subscribeSessionIdentity} from './session-lifecycle';
import {SURPRISE_DRAFT_DIRECTORY,waitForSurpriseCleanup} from '@/shared/storage/artifacts';
import {withDeadline} from './async-lifecycle';
type HeadModule={cutout:(uri:string,destination:string,token:string)=>Promise<{uri:string;width:number;height:number}>;cancel:()=>void};
let native:HeadModule|null|undefined;
const module=()=>native??(native=requireOptionalNativeModule<HeadModule>('SurpriseHead'));
export function cancelSurpriseHead(){module()?.cancel();}
export async function cutoutSurpriseHead(uri:string,current:()=>boolean=()=>true){
 const service=module();if(!service)throw Error('head_native_rebuild_required');
 if(!SURPRISE_DRAFT_DIRECTORY)throw Error('native_photo_required');
 const epoch=sessionEpoch(),token=randomUUID();await waitForSurpriseCleanup();
 await FS.makeDirectoryAsync(SURPRISE_DRAFT_DIRECTORY,{intermediates:true});
 const path=`${SURPRISE_DRAFT_DIRECTORY}${token}.head.png`;
 let encoded:string|undefined;
 const valid=()=>epoch===sessionEpoch()&&current();
 try{
  const head=await withDeadline(service.cutout(uri,path,token),20000);
  if(!valid())throw Error('cancelled');
  const photo=await manipulateAsync(head.uri,[{resize:head.width>=head.height?{width:512}:{height:512}}],{format:SaveFormat.WEBP,compress:.9});encoded=photo.uri;
  if(!valid())throw Error('cancelled');
  return {uri:photo.uri,width:photo.width,height:photo.height};
 }catch(error){service.cancel();if(encoded)void FS.deleteAsync(encoded,{idempotent:true}).catch(()=>{});throw error;}
 finally{void FS.deleteAsync(path,{idempotent:true}).catch(()=>{});}
}
export function surpriseHeadError(error:unknown){
 const text=String((error as {message?:string})?.message??error);
 if(text.includes('head_native_rebuild_required'))return 'This feature needs the latest app build. Please update the app.';
 if(text.includes('multiple_faces'))return 'Keep just one person in the photo, then try again.';
 if(text.includes('no_face'))return 'We couldn’t find your face. Face the camera and try again.';
 if(text.includes('move_closer_or_center'))return 'Move a little closer and keep your whole head in the outline.';
 return 'We couldn’t make a clear cutout. Try again with good light and a simple background.';
}
subscribeSessionIdentity(cancelSurpriseHead);
