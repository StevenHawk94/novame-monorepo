import React,{useContext} from 'react';
import {View,Text} from 'react-native';
import Svg,{Path,Rect} from 'react-native-svg';
import {Pressable} from '@/components/ui/feedback-pressable';
import {GalleryThemeContext,galleryThemes,type GalleryTheme} from '@/lib/gallery-theme';
export function PaletteIcon(){return <Svg pointerEvents="none" width={19} height={17} viewBox="0 0 100 100"><Path fill="#f5c978" d="M0 15H15V0H85V15H100V85H85V100H15V85H0Z"/><Rect x={25} y={25} width={25} height={25} fill="#559598"/><Rect x={50} y={25} width={25} height={25} fill="#ac8bc5"/><Rect x={50} y={50} width={25} height={25} fill="#d98772"/><Rect x={25} y={50} width={25} height={25} fill="#7f9b70"/></Svg>;}
const previews={ruby:['#94173a','#f2b66c','#ad643b'],forest:['#426248','#81552f','#d1a576'],midnight:['#35375f','#b8acd9','#797991'],peach:['#a25c59','#f3dcc2','#bd7158'],coast:['#427f83','#d3e6d8','#bfa47f']};
export function GalleryPalette({selected,choose}:{selected:string;choose:(theme:GalleryTheme)=>void}){
 const theme=useContext(GalleryThemeContext);
 return <View style={{flexDirection:'row',gap:3}}>{(Object.keys(galleryThemes) as GalleryTheme[]).map(id=>{
 const active=galleryThemes[id].name===selected;
 return <Pressable accessibilityRole="button" accessibilityLabel={galleryThemes[id].name} accessibilityState={{selected:active}} key={id} onPress={()=>choose(id)} style={{flex:1,minHeight:44,paddingVertical:3,paddingHorizontal:1,gap:3,alignItems:'center',backgroundColor:active?theme.hover:theme.control,borderWidth:1,borderColor:active?theme.metal:'transparent'}}>
  <View style={{width:38,maxWidth:'100%',height:18,borderWidth:1,borderColor:'#221a26',flexDirection:'row'}}>{previews[id].map(color=><View key={color} style={{backgroundColor:color,flex:1}}/>)}</View>
  <Text numberOfLines={1} adjustsFontSizeToFit style={{fontWeight:'bold',fontSize:10,color:'#ffe5b5'}}>{galleryThemes[id].name}</Text>
 </Pressable>;
 })}</View>;
}
