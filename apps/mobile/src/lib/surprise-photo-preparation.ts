import * as ImageManipulator from 'expo-image-manipulator';
import * as FS from 'expo-file-system/legacy';
import {Image} from 'react-native';
import {keepSurpriseFile, releaseSurpriseFile} from './surprise-api';

/** Composer-owned preparation. Enqueue transfers ownership; retries never encode again. */
export function createSurprisePhotoPreparation(
  encode:(uri:string)=>Promise<string>=encodePhoto,
  release:(uri:string)=>void=releaseSurpriseFile,
){
  let generation=0,source='',ready='',pending:Promise<string>|undefined;
  function reset(){generation++;source='';pending=undefined;if(ready)release(ready);ready='';}
  return {
    reset,
    prepare(uri:string):Promise<string>{
      if(!uri.toLowerCase().endsWith('.png'))return Promise.resolve(uri);
      if(source===uri&&pending)return pending;
      reset();source=uri;const request=generation;
      pending=encode(uri).then(result=>{
        if(request!==generation){release(result);throw Error('cancelled');}
        ready=result;return result;
      }).catch(error=>{if(request===generation){pending=undefined;source='';}throw error;});
      return pending;
    },
    adopt(uri:string){if(ready===uri){ready='';source='';pending=undefined;generation++;}},
  };
}
async function encodePhoto(uri:string){
  const size=await Image.getSize(uri);
  const resize=size.width>=size.height?{width:512}:{height:512};
  const result=await ImageManipulator.manipulateAsync(uri,[{resize}],{compress:.9,format:ImageManipulator.SaveFormat.WEBP});
  try{return await keepSurpriseFile(result.uri,'photo');}
  finally{await FS.deleteAsync(result.uri,{idempotent:true}).catch(()=>{});}
}
