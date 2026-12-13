import {useRef} from 'react';
import {View,StyleSheet} from 'react-native';
import {AppModal} from '@/components/layout/app-modal';
import {FRAME_PHOTO_ASPECT,type PhotoCrop} from '@/lib/room-photo-crop';
import {PhotoAdjuster} from './photo-adjuster';
export function FramePhotoCropper({asset,onCancel,onConfirm,onPrepare,embedded=false}:{asset:{uri:string;width:number;height:number};onCancel:()=>void;onConfirm:(crop:PhotoCrop)=>Promise<void>;onPrepare?:(crop:PhotoCrop)=>void;embedded?:boolean}){
 const busy=useRef(false),cancel=()=>{if(!busy.current)onCancel();};
 const content=<PhotoAdjuster asset={asset} aspect={FRAME_PHOTO_ASPECT} onCancel={cancel} onConfirm={onConfirm} onPrepare={onPrepare} onBusyChange={value=>{busy.current=value;}}/>;
 return embedded?<View style={StyleSheet.absoluteFill}>{content}</View>:<AppModal visible animationType="none" onRequestClose={cancel}>{content}</AppModal>;
}
