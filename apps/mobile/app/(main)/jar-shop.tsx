import {memo, useState, type ReactNode} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {router} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';
import {Pressable} from '@/components/ui/feedback-pressable';
import {EmotionJar} from '@/components/burrow/emotion-jar';
import {LidSwatch} from '@/components/burrow/jar-lid';
import {BurrowBackButton} from '@/components/burrow/burrow-back-button';
import {CoinIcon} from '@/components/burrow/coin-ui';
import {CoinWallet} from '@/components/burrow/coin-wallet';
import {useAppViewport} from '@/lib/app-viewport';
import {useCoinBalance} from '@/lib/coin-reward-store';
import {emotionFor} from '@/lib/emotion-palettes';
import {equipJar, useRoomMoods} from '@/lib/emotion-jar';
import {jarLids, jarShapes, jarPrice, type JarLook} from '@/lib/jar-styles';
import {showInsufficientCoins} from '@/lib/insufficient-coins';

function darken(hex:string,factor:number){
  return '#'+[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)*factor).toString(16).padStart(2,'0')).join('');
}
const ShapeSwatch = memo(function ShapeSwatch({shape,lid,width,mood}:{shape:number;lid:number;width:number;mood:ReturnType<typeof emotionFor>}){
  return <EmotionJar width={width} animate={false} mood={mood} look={{shape,lid}}/>;
});
function Option({name,inUse,owned,selected,onPress,children,width}:{name:string;inUse:boolean;owned:boolean;selected:boolean;onPress:()=>void;children:ReactNode;width:number}){
  const status=inUse?'In Use':owned?'Owned':'100';
  return <Pressable accessibilityRole="button" accessibilityState={{selected}} accessibilityLabel={name+', '+(owned?status:'100 coins')}
    onPress={onPress} style={[s.card,{width},selected&&s.selected]}>
    <View shouldRasterizeIOS renderToHardwareTextureAndroid>{children}</View><Text style={s.item}>{name}</Text>
    <View style={[s.status,inUse&&s.inUse]}>{!owned&&<CoinIcon size={16}/>}<Text style={s.statusText}>{status}</Text></View>
  </Pressable>;
}

export default function JarShop(){
  const moods=useRoomMoods();
  return <Shop key={moods.owner} moods={moods}/>;
}
function Shop({moods}:{moods:ReturnType<typeof useRoomMoods>}){
  const {owner,mine,stock,jar,jarReady,jarPending,jarError}=moods;
  const [draft,setDraft]=useState<JarLook|null>(null);
  const look=draft??jar;
  const [warning,setWarning]=useState('');
  const choose=(change:Partial<JarLook>)=>{
    if(jarPending)return;
    const next={...look,...change};
    if(next.shape!==look.shape || next.lid!==look.lid){setWarning('');setDraft(next);}
  };
  const unchanged=look.shape===jar.shape&&look.lid===jar.lid;
  const total=jarPrice(stock,look);
  const purchase=()=>{
    try{equipJar(owner,look,total);setDraft(null);setWarning('');}
    catch(error){
      if(error instanceof Error&&error.message==='insufficient_balance')showInsufficientCoins();
      else setWarning('Please check your selection and try again.');
    }
  };
  const {width,height,fontScale}=useAppViewport(),insets=useSafeAreaInsets();
  const balance=useCoinBalance(),mood=emotionFor(mine?.name),color=mood?.heart??'#aa918a';
  const jarWidth=Math.max(60,Math.min(width*.43,(height-insets.top-insets.bottom)*.23,195));
  const columns=fontScale>1.4?2:4;
  const cardWidth=Math.floor((width-32-(columns-1)*7)/columns);
  const caption=jarShapes.find(it=>it.id===look.shape)?.name+' + '+jarLids[look.lid];
  const errorText=warning||(jarError==='insufficient_balance'?'Not enough coins. Your previous jar is still in use.':
    jarError?'Your jar selection changed. Review it and try again.':'');
  return <View style={s.root}>
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" accessible={false}>
      <Defs><LinearGradient id="jarShopSky" x1="0%" y1="0%" x2="70%" y2="100%">
        <Stop offset="0" stopColor={darken(color,.39)}/><Stop offset={0.57} stopColor={darken(color,.8)}/><Stop offset="1" stopColor={color}/>
      </LinearGradient></Defs><Rect width="100%" height="100%" fill="url(#jarShopSky)"/>
    </Svg>
    <View style={[s.header,{paddingTop:insets.top+4}]}><BurrowBackButton onPress={()=>router.back()}/>
      <Text style={s.title}>Jar Shop</Text><CoinWallet balance={balance} onPress={()=>router.push('/(main)/coin-shop')}/></View>
    <View style={s.hero}>
      <EmotionJar mood={mood} width={jarWidth} look={look} animate={false}/>
      <View style={[s.shelf,{width:jarWidth*1.4}]}/><Text style={s.caption}>{caption}</Text>
    </View>
    <ScrollView style={s.sheet} contentContainerStyle={s.catalog}>
      <Text style={s.section}>Jar Shape</Text>
      <View style={s.grid}>{jarShapes.map(shape=><Option key={shape.id} width={cardWidth} name={shape.name}
        inUse={jar.shape===shape.id} owned={stock.shapes.includes(shape.id)||jar.shape===shape.id} selected={look.shape===shape.id}
        onPress={()=>choose({shape:shape.id})}><ShapeSwatch width={Math.min(cardWidth*.76,68)} mood={mood} shape={shape.id} lid={jar.lid}/></Option>)}</View>
      <View style={s.rule}/><Text style={s.section}>Lid Pattern</Text>
      <View style={s.grid}>{jarLids.map((name,id)=><Option key={name} name={name} width={cardWidth} inUse={jar.lid===id}
        owned={stock.lids.includes(id)||jar.lid===id} selected={look.lid===id} onPress={()=>choose({lid:id})}>
        <LidSwatch lid={id} width={Math.min(cardWidth*.82,80)}/></Option>)}</View>
    </ScrollView>
    <View style={[s.footer,{paddingBottom:Math.max(10,insets.bottom)}]}>
      {!!errorText&&<Text accessibilityRole="alert" style={s.error}>{errorText}</Text>}
      <View style={s.total}><Text style={[s.heading,{flex:1}]}>Total</Text><CoinIcon size={16}/><Text style={s.heading}>{unchanged?0:total}</Text></View>
      <Pressable accessibilityRole="button" disabled={!jarReady||jarPending||unchanged} onPress={purchase}
        style={[s.button,(!jarReady||jarPending||unchanged)&&s.disabled]}><Text style={s.buttonText}>
        {!jarReady?'Loading jar styles…':jarPending?'Syncing…':unchanged?'In Use':total?'Purchase':'Apply'}</Text></Pressable>
    </View>
  </View>;
}
const s=StyleSheet.create({
  root:{flex:1,backgroundColor:'#594155'},header:{paddingHorizontal:14,flexDirection:'row',alignItems:'center',gap:10},
  title:{flex:1,color:'white',fontSize:22,fontWeight:'800'},hero:{alignItems:'center',justifyContent:'center',paddingTop:12,paddingBottom:10},
  shelf:{height:13,borderRadius:6,backgroundColor:'#dfa473',borderBottomColor:'#915839',borderBottomWidth:4},
  caption:{color:'#fff8ed',fontSize:17,fontWeight:'800',marginTop:8},
  sheet:{flex:1,backgroundColor:'#fff6e7',borderTopLeftRadius:18,borderTopRightRadius:18},
  catalog:{padding:16,paddingBottom:22},section:{fontSize:18,fontWeight:'800',color:'#67391e',marginBottom:10},
  rule:{height:1,backgroundColor:'#ead8c6',marginVertical:18},grid:{flexDirection:'row',flexWrap:'wrap',gap:7},
  card:{paddingVertical:9,paddingHorizontal:2,minHeight:98,alignItems:'center',justifyContent:'space-between',gap:4,borderRadius:12,borderWidth:2,borderColor:'transparent',backgroundColor:'#fff'},
  selected:{borderColor:'#b4829d',backgroundColor:'#f9e9f2'},item:{textAlign:'center',fontSize:12,color:'#503120',fontWeight:'600'},
  status:{alignItems:'center',justifyContent:'center',flexDirection:'row',gap:3,minHeight:20,paddingHorizontal:4,borderRadius:5},inUse:{backgroundColor:'#ffcb52'},
  statusText:{fontSize:12,color:'#523023',fontWeight:'800'},
  footer:{backgroundColor:'#fff9ee',paddingHorizontal:18,paddingTop:10,borderTopWidth:1,borderColor:'#e8d9c9'},total:{flexDirection:'row',alignItems:'center',gap:6,marginBottom:8},
  heading:{color:'#563220',fontSize:17,fontWeight:'800'},button:{backgroundColor:'#ffca50',borderRadius:14,borderBottomWidth:3,borderColor:'#d69a31',minHeight:49,alignItems:'center',justifyContent:'center'},
  disabled:{opacity:.64},buttonText:{color:'#54341e',fontWeight:'800',fontSize:18},error:{color:'#9c3835',marginBottom:5},
});
