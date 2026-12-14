import {useId} from 'react';
import Svg,{ClipPath,Defs,G,Image as SvgImage,Path,Rect,SvgXml} from 'react-native-svg';
import type {BurrowArtAsset} from '@/lib/burrow-art-assets';
import {PLUSHIE_FACE_EDGE_COLOR,PLUSHIE_FACE_FEATHER,plushieFaceMask} from '@/lib/plushie-face-mask';
import {useRoomPhotoResource} from '@/lib/use-room-photo-uri';
import {roomPhotoPlaceholderSvg} from '@/lib/room-photo-placeholder-art';

const camera=roomPhotoPlaceholderSvg('doll');
/** Vector/image children ONLY. ForeignObject mutates UIKit child.hidden and
 * poisons Fabric's shared recycle pool; ordinary React views are forbidden. */
export function PlushieFaceMask({asset,photo,sourceUri,onPhotoLoad,placeholder=false,backgroundColor='#FFF2DC',width,height,imageRect,edgeOnly=false,room=false}:{
 asset:BurrowArtAsset;photo?:{id:string;updatedAt:string};sourceUri?:string;onPhotoLoad?:()=>void;placeholder?:boolean;backgroundColor?:string;
 width?:number;height?:number;imageRect?:{x:number;y:number;width:number;height:number};edgeOnly?:boolean;room?:boolean;
}){
 const id='plushieFace'+useId().replace(/:/g,''),mask=plushieFaceMask(asset);
 const resource=useRoomPhotoResource(photo,undefined,undefined,{room,passive:room&&edgeOnly}),uri=sourceUri??resource.uri;
 const pending=sourceUri?null:resource.pendingUri;
 const bounds=asset.photoBounds??[0,0,asset.width,asset.height];
 const w=width??mask?.width??bounds[2]-bounds[0],h=height??mask?.height??bounds[3]-bounds[1];
 const feather=edgeOnly&&asset.softFaceEdge&&uri?mask?.featherPath:undefined;
 const clip=edgeOnly?mask?.edgePath:mask?.path;
 if(edgeOnly&&(!uri||(!clip&&!feather)))return null;
 const paintPhoto=!edgeOnly||!!clip;
 const transform=mask?`scale(${w/mask.width} ${h/mask.height})`:undefined;
 return <Svg pointerEvents="none" width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
  {paintPhoto&&<Defs><ClipPath id={id}>{clip?<Path d={clip} transform={transform}/>:<Rect width={w} height={h}/>}</ClipPath></Defs>}
  {paintPhoto&&<G clipPath={`url(#${id})`}>
   <Rect width={w} height={h} fill={backgroundColor}/>
   {!uri&&placeholder&&<SvgXml xml={camera} width={w} height={h}/>}
   {uri&&<SvgImage key={uri} href={{uri}} onLoad={onPhotoLoad} x={imageRect?.x??0} y={imageRect?.y??0}
    width={imageRect?.width??w} height={imageRect?.height??h} preserveAspectRatio={imageRect?'none':'xMidYMid slice'}/>}
   {pending&&!edgeOnly&&<SvgImage key={pending} href={{uri:pending}} opacity={0} x={imageRect?.x??0} y={imageRect?.y??0}
    width={imageRect?.width??w} height={imageRect?.height??h} preserveAspectRatio={imageRect?'none':'xMidYMid slice'} onLoad={()=>resource.onLoad(pending)}/>}
  </G>}
  {feather&&<Defs><ClipPath id={`${id}Feather`}><Path d={feather} transform={transform}/></ClipPath></Defs>}
  {feather&&<G clipPath={`url(#${id}Feather)`}>
   {PLUSHIE_FACE_FEATHER.map(({width,opacity})=><Path key={width} d={feather} transform={transform} fill="none"
     stroke={PLUSHIE_FACE_EDGE_COLOR} strokeOpacity={opacity} strokeWidth={width} strokeLinejoin="round"/>)}
  </G>}
 </Svg>;
}
