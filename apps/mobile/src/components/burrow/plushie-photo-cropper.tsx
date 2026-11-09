import {plushieDisplayBounds} from '@/lib/plushie-room-layout';
import {useRef} from 'react';
import type {BurrowArtAsset} from '@/lib/burrow-art-assets';
import {dollFaceBounds} from '@/lib/burrow-doll-face';
import {plushieFaceMask} from '@/lib/plushie-face-mask';
import type {PhotoCrop} from '@/lib/room-photo-crop';
import {AppModal} from '@/components/layout/app-modal';
import {PhotoAdjuster} from './photo-adjuster';
export function PlushiePhotoCropper({asset,toy,onCancel,onConfirm}:{asset:{uri:string;width:number;height:number};toy:BurrowArtAsset;onCancel:()=>void;onConfirm:(crop:PhotoCrop)=>Promise<void>}){
 const busy=useRef(false),cancel=()=>{if(!busy.current)onCancel();};
 const mask=plushieFaceMask(toy);
 return <AppModal visible animationType="none" onRequestClose={cancel}><PhotoAdjuster asset={asset} aspect={1}
  decoration={{source:toy.source as number,canvasWidth:toy.width,canvasHeight:toy.height,displayBounds:plushieDisplayBounds(toy),bounds:dollFaceBounds(toy),path:mask?.path,edgePath:mask?.edgePath}}
  onCancel={cancel} onConfirm={onConfirm} onBusyChange={value=>{busy.current=value;}}/></AppModal>;
}
