import {useEffect,useMemo,useRef,useState} from 'react';
import {AccessibilityInfo,AppState,StyleSheet,Text,View} from 'react-native';
import {prepareStudioPlayer} from '@/lib/prepare-studio-player';
export {prepareStudioPlayer} from '@/lib/prepare-studio-player';
import {useIsFocused} from '@react-navigation/native';
import WebView from 'react-native-webview';
import type {StudioDesign} from '@/lib/studio-gifts';

import studioTemplates from '@novame/domain/src/studio-templates.json';
import {StudioTemplatePlayer} from './studio-template-player';

type PlayerProps={warmup?:boolean;primeFirstDraw?:boolean;safeTop?:number;design:StudioDesign;photo:string;onFailure?:()=>void;onReady?:()=>void};
export function StudioPlayer({warmup=false,primeFirstDraw=false,safeTop=0,design,photo,onFailure,onReady}:PlayerProps){
  const template=studioTemplates.find(row=>row.id===design.background);
  const focused=useIsFocused(),[active,setActive]=useState(AppState.currentState==='active');
  const [reduce,setReduce]=useState(false);
  useEffect(()=>{
    let live=true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(live)setReduce(value);});
    const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduce);
    const app=AppState.addEventListener('change',value=>setActive(value==='active'));
    return ()=>{live=false;sub.remove();app.remove();};
  },[]);
  if(template)return <StudioTemplatePlayer key={template.id} primeFirstDraw={primeFirstDraw} animationId={template.animationId} photo={photo}
    reduce={reduce} playing={active&&focused&&!warmup} onReady={onReady} onFailure={onFailure}/>;
  return <StudioWebPlayer {...{warmup,safeTop,design,photo,onReady,onFailure,reduce}} paused={!active||!focused}/>;
}

function StudioWebPlayer({warmup,safeTop,design,photo,onFailure,onReady,reduce,paused}:PlayerProps&{reduce:boolean;paused:boolean}){
  const view=useRef<WebView>(null);
  const [html,setHtml]=useState('');
  const [loaded,setLoaded]=useState(false);
  const [ready,setReady]=useState(false);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let live=true;
    void prepareStudioPlayer().then(value=>{if(live)setHtml(value);}).catch(()=>{if(live)setFailed(true);});
    return ()=>{live=false;};
  },[]);
  useEffect(()=>{if(failed)onFailure?.();},[failed,onFailure]);
  const sentPhoto=useRef<string|undefined>(undefined);
  const source=useMemo(()=>({html}),[html]);
  useEffect(()=>{
    if(!loaded||!view.current)return;
    const update={...design,warmup,safeTop,reduce,paused,photo:sentPhoto.current===photo?undefined:photo};
    view.current.postMessage(JSON.stringify(update));
    sentPhoto.current=photo;
  },[loaded,design.frame,design.background,design.motion,design.caption,photo,reduce,paused,safeTop,warmup]);
  return <View style={styles.surface}>
    {failed?<Text accessibilityRole="alert" style={styles.error}>Could not play this gift. Reopen it to try again.</Text>:html?
      <WebView ref={view} source={source} originWhitelist={['*']} onShouldStartLoadWithRequest={event=>event.url==='about:blank'||event.url==='about:srcdoc'}
        style={styles.webView} containerStyle={ready?undefined:styles.concealed}
        scrollEnabled={false} bounces={false} setSupportMultipleWindows={false} allowFileAccess={false}
        allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} onError={()=>setFailed(true)}
        automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never"
        onLoadStart={()=>{setLoaded(false);setReady(false);sentPhoto.current=undefined;}}
        onLoadEnd={()=>setLoaded(true)} onMessage={event=>{
          if(event.nativeEvent.data==='ready'){setReady(true);onReady?.();}
          else if(event.nativeEvent.data==='error')setFailed(true);
        }}/>
      :null}
  </View>;
}
const styles=StyleSheet.create({
  surface:{height:'100%',width:'100%',backgroundColor:'#492817',justifyContent:'center'},
  webView:{backgroundColor:'transparent'},
  concealed:{opacity:0},
  error:{textAlign:'center',color:'white'},
});
