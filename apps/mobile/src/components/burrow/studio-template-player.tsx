import {useEffect,useState} from 'react';
import {StyleSheet,Text,View} from 'react-native';
import {SurpriseCatalogCanvas} from './surprise-collection-canvas';
import {prepareSurpriseCatalogFirstFrame,type SurpriseCatalogFirstFrame} from '@/lib/surprise-catalog-first-frame';

import {surpriseSceneOpeningColor} from '@/lib/surprise-scene-picture';

type Props={
  animationId:number;primeFirstDraw?:boolean;photo:string;playing:boolean;reduce:boolean;
  onReady?:()=>void;onFailure?:()=>void;
};

export function StudioTemplatePlayer({animationId,primeFirstDraw,photo,playing,reduce,onReady,onFailure}:Props){
  const [size,setSize]=useState({width:0,height:0});
  const [frame,setFrame]=useState<SurpriseCatalogFirstFrame>();
  const [failed,setFailed]=useState(false);
  const uri='data:image/webp;base64,'+photo;
  useEffect(()=>{
    if(!size.width||!size.height)return;
    let live=true;
    setFailed(false);
    void prepareSurpriseCatalogFirstFrame({animationId,uri,...size,reduce})
      .then(value=>{if(live)setFrame(value);})
      .catch(()=>{if(live)setFailed(true);});
    return ()=>{live=false;};
  },[size,uri,animationId,reduce]);
  useEffect(()=>{if(failed)onFailure?.();},[failed,onFailure]);
  return <View style={[s.surface,{backgroundColor:surpriseSceneOpeningColor(animationId)}]} onLayout={e=>{
    const {width,height}=e.nativeEvent.layout;
    setSize(last=>last.width===width&&last.height===height?last:{width,height});
  }}>
    {failed?<Text accessibilityRole="alert" style={s.error}>Could not play this gift. Reopen it to try again.</Text>:
      frame&&frame.animationId===animationId&&frame.uri===uri&&<SurpriseCatalogCanvas frame={frame} primeFirstDraw={primeFirstDraw} {...size}
        playing={playing} reduce={reduce} onReady={onReady}/>}
  </View>;
}

const s=StyleSheet.create({
  surface:{height:'100%',width:'100%',justifyContent:'center'},
  error:{textAlign:'center',color:'white'}
});
