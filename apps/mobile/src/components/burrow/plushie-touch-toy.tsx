import {plushieArtStyle} from '@/lib/plushie-room-layout';
import {useMemo} from 'react';
import {Platform,TurboModuleRegistry,View,type StyleProp,type ViewStyle} from 'react-native';
import {GestureDetector} from 'react-native-gesture-handler';
import type {SharedValue,FrameInfo} from 'react-native-reanimated';
import type {TouchEvent,TouchQuality,TouchVersion} from '@novame/domain';
import type {BurrowArtAsset} from '@/lib/burrow-art-assets';
import type {MajorUpdateBootstrap} from '@/lib/app-major-update-api';
import {useSquishyToy} from '@/lib/use-squishy-toy';
import type {ToyMotion} from '@/lib/squishy-toy-motion';
import {dollFaceBounds} from '@/lib/burrow-doll-face';
import {NativeDollSurface} from './interactive-doll';
import {PlushieHeartEffects} from './plushie-heart-effects';
import type {HeartSequence} from '@/lib/plushie-heart-effects';
import {DollPhotoPreview} from './doll-photo-preview';
import {SquishyToyControls} from './squishy-toy-controls';
import type {LocalizedToy as FullToy} from './localized-toy';
let Full:typeof FullToy|null=null;
if(Platform.OS==='web'||(globalThis as {SkiaApi?:unknown}).SkiaApi||TurboModuleRegistry.get('RNSkiaModule')){
 try{Full=require('./localized-toy').LocalizedToy;}catch{}
}
export type TouchToyProps={asset:BurrowArtAsset;photo?:MajorUpdateBootstrap['roomPhotos'][number];size:number;quality:TouchQuality;
 scope:string;suppressTouchParticles?:boolean;recording?:boolean;onInput?:(batch:TouchEvent[],requestedAt?:number)=>void;inputStart?:SharedValue<number>;inputOffset?:SharedValue<number>;inputDuration?:number;inputVersion?:TouchVersion;customTouchHaptics?:boolean;
 actionsStyle?:StyleProp<ViewStyle>;containerStyle?:StyleProp<ViewStyle>;onFrame?:(motion:ToyMotion,frame:FrameInfo)=>void|boolean;frameEnabled?:SharedValue<boolean>;heartMode?:'touch';heartViewport?:{width:number;height:number;toyTop:number};heartResume?:SharedValue<(HeartSequence&{revision:number})|null>};
const noop=()=>{};
export function PlushieTouchToy(p:TouchToyProps){
 const artStyle=plushieArtStyle(p.asset,p.size);
 if(p.quality==='light'&&!p.recording&&!p.onFrame)return <DollPhotoPreview asset={p.asset} photo={p.photo} artStyle={artStyle} style={{width:p.size,height:p.size}}/>;
 if(p.quality==='full'&&Full)return <Full asset={p.asset} photo={p.photo} size={p.size} artStyle={artStyle} onInteract={noop}
  quality="full" readOnly={!p.recording} showActions={p.recording} onInput={p.onInput} inputStart={p.inputStart} inputOffset={p.inputOffset} inputDuration={p.inputDuration} inputVersion={p.inputVersion} customTouchHaptics={p.customTouchHaptics} onFrame={p.onFrame} frameEnabled={p.frameEnabled} actionsStyle={p.actionsStyle} containerStyle={p.containerStyle}
  interactionScope={p.scope} costumeIdentity={p.asset.softFaceEdge?(p.photo?.toyId??p.asset.name):undefined} heartMode={p.heartMode} heartViewport={p.heartViewport} heartResume={p.heartResume} hideHearts suppressTouchParticles={p.suppressTouchParticles} retainTexture anchorPulls textureScope={`room-photo:${p.photo?.ownerId}:${p.photo?.toyId}`}/>;
 return <NativeTouchToy {...p} artStyle={artStyle}/>;
}
function NativeTouchToy(p:TouchToyProps&{artStyle:{left:number;top:number;width:number;height:number;position:'absolute'}}){
 const scale=p.artStyle.width/p.asset.width,face=dollFaceBounds(p.asset);
 const geometry=useMemo(()=>({baseX:(p.asset.bounds[0]+p.asset.bounds[2])/2,baseY:p.asset.bounds[3],headX:(face[0]+face[2])/2,headTop:p.asset.bounds[1],
  headWidth:face[2]-face[0],scale,bounds:[...p.asset.bounds]}),
  [p.asset.bounds[0],p.asset.bounds[1],p.asset.bounds[2],p.asset.bounds[3],scale,face[0],face[2]]);
 const c=useSquishyToy({geometry,left:p.artStyle.left,top:p.artStyle.top,onFrame:p.onFrame,frameEnabled:p.frameEnabled,onInput:p.onInput,inputStart:p.inputStart,inputOffset:p.inputOffset,inputDuration:p.inputDuration,inputVersion:p.inputVersion,customTouchHaptics:p.customTouchHaptics,
  interactionScope:p.scope,readOnly:!p.recording,heartMode:p.heartMode,heartResume:p.heartResume});
 return <View pointerEvents={p.suppressTouchParticles?'box-none':'auto'} style={p.containerStyle}><GestureDetector gesture={c.gesture}><View collapsable={false} style={{width:p.size,height:p.size,alignSelf:'center'}}>
  {p.quality==='light'?<DollPhotoPreview asset={p.asset} photo={p.photo} artStyle={p.artStyle} style={{width:p.size,height:p.size}}/>
   :<NativeDollSurface asset={p.asset} photo={p.photo} artStyle={p.artStyle} state={c.state} anchorPulls recordingMotion={p.recording&&p.heartMode==='touch'}/>}
  {p.heartMode&&!p.suppressTouchParticles&&<PlushieHeartEffects motion={c.hearts} clock={c.heartClock} size={p.size} reduced={c.reduced} full viewport={p.heartViewport}
    box={{left:p.artStyle.left+p.asset.bounds[0]*scale,top:p.artStyle.top+p.asset.bounds[1]*scale,width:(p.asset.bounds[2]-p.asset.bounds[0])*scale,height:(p.asset.bounds[3]-p.asset.bounds[1])*scale}}/>}
 </View></GestureDetector>
 {p.recording&&<View style={p.actionsStyle}><SquishyToyControls handle={c.handle} onHit={c.performHit} onRecord={c.record} identity={c.identity} bodyGesture={c.gesture}/></View>}</View>;
}
