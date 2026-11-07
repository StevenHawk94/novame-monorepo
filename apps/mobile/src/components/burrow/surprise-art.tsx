import {View} from 'react-native';
import {Image} from './burrow-image';
import {SURPRISE_DEFAULT_FACE,SURPRISE_FRAME_OPTIONS} from '@/lib/surprise-frame-assets';
export function SurpriseFrame({frame,size=240}:{frame:string;size?:number}){const art=SURPRISE_FRAME_OPTIONS.find(row=>row.id===frame);return art?<Image source={art.source} contentFit="contain" style={{width:size,height:size}}/>:<View style={{width:size,height:size}}/>;}
type Props={frame:string;uri?:string;size?:number;transparentCenter?:boolean;portraitUri?:string;onLoad?:()=>void};
export function SurprisePortrait({frame,uri,size=240,transparentCenter,portraitUri,onLoad}:Props){
 if(transparentCenter)return <SurpriseFrame frame={frame} size={size}/>;
 return <Image source={portraitUri||uri?{uri:portraitUri??uri}:SURPRISE_DEFAULT_FACE} contentFit="contain" onLoad={onLoad} style={{width:size,height:size}} accessibilityLabel="Your surprise head cutout"/>;
}
