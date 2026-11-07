import {manipulateAsync,SaveFormat} from 'expo-image-manipulator';
import * as FS from 'expo-file-system/legacy';
import {randomUUID} from 'expo-crypto';
import {PHOTO_LETTERBOX,type PhotoAdjustment} from './photo-adjustment';
/** Same final JPEG dimensions/quality as each original flow. Only intentional
 * borders/rotation need a bounded CPU composite; never a view screenshot. */
export async function renderPhotoAdjustment(asset:{uri:string;width:number;height:number},crop:PhotoAdjustment,output:{width:number;height?:number},quality:number,base64=false){
 if(![crop.originX,crop.originY,crop.width,crop.height].every(Number.isFinite)||crop.width<=0||crop.height<=0||![0,90,180,270].includes(crop.rotation??0))throw Error('invalid_photo');
 const height=output.height??Math.max(1,Math.round(output.width*crop.height/crop.width));
 if(!crop.rotation&&crop.originX>=0&&crop.originY>=0&&crop.originX+crop.width<=asset.width&&crop.originY+crop.height<=asset.height)
  return manipulateAsync(asset.uri,[{crop:{originX:crop.originX,originY:crop.originY,width:crop.width,height:crop.height}},{resize:{width:output.width,height}}],{format:SaveFormat.JPEG,compress:quality,base64});
 const {Skia,ImageFormat}=await import('@shopify/react-native-skia');
 const bytes=await Skia.Data.fromURI(asset.uri),image=Skia.Image.MakeImageFromEncoded(bytes),surface=Skia.Surface.Make(output.width,height);
 if(!image||!surface){image?.dispose();surface?.dispose();throw Error('photo_crop_failed');}
 const paint=Skia.Paint();let snapshot;
 try{
  const canvas=surface.getCanvas();canvas.clear(Skia.Color(PHOTO_LETTERBOX));
  canvas.scale(output.width/crop.width,height/crop.height);canvas.translate(-crop.originX,-crop.originY);
  const rotation=crop.rotation??0;
  if(rotation===90)canvas.translate(asset.height,0);else if(rotation===180)canvas.translate(asset.width,asset.height);else if(rotation===270)canvas.translate(0,asset.width);
  if(rotation)canvas.rotate(rotation,0,0);
  canvas.drawImageRect(image,Skia.XYWHRect(0,0,image.width(),image.height()),Skia.XYWHRect(0,0,asset.width,asset.height),paint);
  surface.flush();snapshot=surface.makeImageSnapshot();const encoded=snapshot.encodeToBase64(ImageFormat.JPEG,Math.round(quality*100));
  const uri=`${FS.cacheDirectory}adjusted-photo-${randomUUID()}.jpg`;
  await FS.writeAsStringAsync(uri,encoded,{encoding:FS.EncodingType.Base64});
  return{uri,width:output.width,height,...(base64?{base64:encoded}:{})};
 }finally{snapshot?.dispose();paint.dispose();surface.dispose();image.dispose();}
}
