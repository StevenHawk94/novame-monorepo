import { useEffect, useMemo, type ComponentProps, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg,{Path} from 'react-native-svg';
import iconPaths from './doodle-icon-paths.json';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { doodleBaseBrush, DOODLE_BRUSH_NAMES, type DoodleBrushChoice, type DoodleModeV3, type DoodleQuoteV3 } from '@novame/domain';
import { Pressable } from '@/components/ui/feedback-pressable';
import { Image } from './burrow-image';
import { ShopPlusBadge } from './shop-item-price';

export const DOODLE_PAPER = '#fff8ea';
export const DOODLE_BROWN = '#502b1e';
export const DOODLE_SHEET_GUTTER = 16;
export const DOODLE_FLOATING_INK = '#392821';
export const DOODLE_FLOATING_DISABLED_INK = '#39282166';
export const doodleFloatingSurface = {
  backgroundColor: '#ffffffb8',
  borderColor: '#ffffffe6',
  borderWidth: StyleSheet.hairlineWidth,
};
const yellow = '#ffbf43';
const iconColor = '#fff8ea';
type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
const SLIDER_INSET = 9;
const DOODLE_TOOLS = [
  ['draw', 'brush', 'Draw'], ['highlight', 'marker', 'Highlighter'], ['erase', 'eraser', 'Erase'],
] as const satisfies ReadonlyArray<readonly [string, IconName, string]>;
export type DoodleTool = typeof DOODLE_TOOLS[number][0];

export function DoodleIcon({name,label,onPress,disabled=false,selected=false,dark=false,appearance,role='button'}:{
  name:IconName;label:string;onPress:()=>void;disabled?:boolean;selected?:boolean;dark?:boolean;
  appearance?:'floating'|'toolbar';role?:'button'|'tab';
}){
  const color=appearance?(disabled?DOODLE_FLOATING_DISABLED_INK:DOODLE_FLOATING_INK):selected||dark?DOODLE_BROWN:iconColor;
  const path=iconPaths[name as keyof typeof iconPaths];
  const glyph=path?<Svg width={23} height={23} viewBox="0 0 24 24"><Path d={path} fill={color}/></Svg>
    :<MaterialCommunityIcons name={name} size={23} color={color}/>;
  return <Pressable accessibilityRole={role} accessibilityLabel={label} accessibilityState={{disabled,selected}}
    disabled={disabled} onPress={onPress} style={({pressed})=>[styles.icon,
      appearance==='floating'&&styles.floatingIcon,appearance==='toolbar'&&styles.toolbarIcon,
      !appearance&&disabled&&styles.disabled,
      !appearance&&selected&&styles.yellow,
      appearance&&pressed&&styles.iconPressed]}>
    {appearance?<View pointerEvents="none" style={[styles.iconFace,selected&&styles.selectedFace]}>
      {glyph}
    </View>:glyph}
  </Pressable>;
}

export function DoodleButton({label,onPress,kind='primary',disabled=false}:{
  label:string;onPress:()=>void;kind?:'primary'|'plain'|'dark';disabled?:boolean;
}){
  return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled}
    onPress={onPress} style={({pressed})=>[styles.button,kind==='primary'&&styles.yellow,kind==='dark'&&styles.dark,
      disabled&&styles.disabled,pressed&&styles.pressed]}>
    <Text style={[styles.buttonText,kind==='dark'&&styles.light]}>{label}</Text>
  </Pressable>;
}

export function DoodleSheet({title,onClose,children,beforeScroll,center=false,centerTitle=false,bottom=12,visible=true}:{
  title:string;onClose?:()=>void;children:ReactNode;beforeScroll?:ReactNode;center?:boolean;centerTitle?:boolean;bottom?:number;visible?:boolean;
}){
  const safe=useSafeAreaInsets();
  const side=Math.max(safe.left,safe.right,DOODLE_SHEET_GUTTER);
  return <View style={[styles.mask,{paddingTop:safe.top+8},center&&[
    styles.centerMask,{paddingHorizontal:side,paddingBottom:safe.bottom+8},
  ],!visible&&styles.invisible]}
    pointerEvents={visible?'auto':'none'} accessibilityViewIsModal={visible}
    accessibilityElementsHidden={!visible} importantForAccessibility={visible?'auto':'no-hide-descendants'}>
    {onClose&&<Pressable accessibilityRole="button" accessibilityLabel="Close dialog" onPress={onClose} style={StyleSheet.absoluteFill}/>}
    <View style={[styles.sheet,center&&styles.dialog,{paddingBottom:bottom},
      !center&&{paddingLeft:Math.max(safe.left,DOODLE_SHEET_GUTTER),paddingRight:Math.max(safe.right,DOODLE_SHEET_GUTTER)}]}>
      <View style={styles.sheetHeader}>
        {centerTitle&&<View pointerEvents="none" style={styles.icon}/>}
        <Text accessibilityRole="header" style={[styles.sheetTitle,centerTitle&&styles.centeredTitle]}>{title}</Text>
        {onClose?<DoodleIcon name="close" label="Close" dark onPress={onClose}/>:<View style={styles.icon}/>}
      </View>
      {beforeScroll&&<View style={styles.sheetTools}>{beforeScroll}</View>}
      <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={styles.sheetScroll}
        contentContainerStyle={styles.sheetContent}>{children}</ScrollView>
    </View>
  </View>;
}

const modeOptions = [
  ['drawing', 'Default', 'Send a finished drawing.'],
  ['replay', 'Live Message', 'Let them see the love in every stroke.'],
  ['live', 'Real Time', 'Draw together and save the finished picture.'],
] as const;

export function DoodleModePicker({selected,quote,hasPlus,onSelect,onStart,footer}:{
  selected:DoodleModeV3;quote?:DoodleQuoteV3;hasPlus:boolean;onSelect:(mode:DoodleModeV3)=>void;onStart:()=>void;footer?:ReactNode;
}){
  const join=selected==='live'&&quote?.plus===false;
  const drawing=selected==='drawing';
  const spent=!!quote&&!join&&(drawing?quote.drawingRemaining===0:selected==='live'&&quote.togetherAvailable!==undefined
    ?!quote.togetherAvailable:quote.replayRemaining===0);
  const upgrade=spent&&selected==='replay'&&!quote?.plus&&quote?.replayMillis!==undefined;
  const resetAt=drawing?quote?.drawingResetsAt:quote?.replayResetsAt;
  const date=spent&&resetAt?new Date(resetAt).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:quote?.timeZone}):null;
  const unavailable=selected==='live'&&!join&&!spent&&!!quote&&(!quote.canDrawLive||!quote.canDrawTogether);
  return <>
    {modeOptions.map(([id,title,description])=><Pressable key={id} accessibilityRole="radio"
      accessibilityState={{selected:id===selected}} onPress={()=>onSelect(id)}
      style={[styles.modeCard,id===selected&&styles.dark]}>
      <View style={styles.modeHeading}>
        <Text style={[styles.modeName,id===selected&&styles.light]}>{title}</Text>
        {id==='live'&&!hasPlus&&<ShopPlusBadge compact fontSize={11}/>}
      </View>
      <Text style={[styles.modeCopy,id===selected&&styles.light]}>{description}</Text>
    </Pressable>)}
    {upgrade&&<Text style={styles.modeCopy}>Available again {date??'next week'}. Join Plus for more drawing time every day.</Text>}
    {footer??(quote&&<DoodleButton label={join||upgrade?'Join Plus':spent&&quote.plus&&!drawing?"You've reached today's limit. Come back tomorrow.":spent?(date?`Available again on ${date}`:'Limit reached'):unavailable
      ?'Real Time unavailable':selected==='live'?'Start Real Time':'Start'}
      disabled={spent&&!upgrade||unavailable} onPress={onStart}/>)}
  </>;
}

function DoodleSlider({label,value,min,max,onChange}:{
  label:string;value:number;min:number;max:number;onChange:(value:number)=>void;
}){
  const progress=useSharedValue((value-min)/(max-min));
  const committed=useSharedValue((value-min)/(max-min));
  const travel=useSharedValue(0);
  const pointer=useSharedValue(-1);
  useEffect(()=>{
    const position=(value-min)/(max-min);
    committed.value=position;
    progress.value=position;
  },[value,min,max,committed,progress]);
  const fill=useAnimatedStyle(()=>({width:travel.value*progress.value}));
  const thumb=useAnimatedStyle(()=>({transform:[{translateX:travel.value*progress.value}]}));
  const gesture=useMemo(()=>{
    const preview=(x:number)=>{
      'worklet';
      if(travel.value>0)progress.value=Math.min(1,Math.max(0,(x-SLIDER_INSET)/travel.value));
    };
    const commit=(x:number)=>{
      'worklet';
      if(!travel.value)return;
      preview(x);
      const next=Math.round(min+(max-min)*progress.value);
      committed.value=(next-min)/(max-min);
      progress.value=committed.value;
      runOnJS(onChange)(next);
    };
    return Gesture.Manual().shouldCancelWhenOutside(false)
      .onTouchesDown((event,manager)=>{
        const touch=event.changedTouches[0];
        if(pointer.value!==-1||!touch)return;
        pointer.value=touch.id;
        preview(touch.x);
        manager.begin();
        manager.activate();
      })
      .onTouchesMove(event=>{
        const touch=event.changedTouches.find(item=>item.id===pointer.value);
        if(touch)preview(touch.x);
      })
      .onTouchesUp((event,manager)=>{
        const touch=event.changedTouches.find(item=>item.id===pointer.value);
        if(!touch)return;
        pointer.value=-1;
        commit(touch.x);
        manager.end();
      })
      .onFinalize(()=>{
        pointer.value=-1;
        progress.value=committed.value;
      });
  },[committed,max,min,onChange,pointer,progress,travel]);
  return <GestureDetector gesture={gesture}>
    <View collapsable={false} accessible accessibilityRole="adjustable" accessibilityLabel={label}
      accessibilityValue={{min:0,max:max-min,now:value-min}}
      accessibilityActions={[{name:'increment'},{name:'decrement'}]}
      onAccessibilityAction={({nativeEvent})=>onChange(Math.min(max,Math.max(min,value+(nativeEvent.actionName==='increment'?1:-1))))}
      onLayout={event=>{travel.value=Math.max(0,event.nativeEvent.layout.width-2*SLIDER_INSET);}} style={styles.slider}>
      <View pointerEvents="none" style={styles.track}>
        <Animated.View style={[styles.trackActive,fill]}/>
        <Animated.View style={[styles.thumb,thumb]}/>
      </View>
    </View>
  </GestureDetector>;
}

const palette = [
  '#ffffff #ebebeb #d6d6d6 #c2c2c2 #adadad #999999 #858585 #707070 #5c5c5c #474747 #333333 #000000',
  '#014d65 #012f7c #1a0a51 #450c59 #541029 #821100 #7b2901 #7a4a00 #785801 #8d8602 #6f770a #38571b',
  '#00a1d8 #0061fd #4d21b2 #982bbc #b92d5c #ff4014 #fe6a00 #ffab02 #fcc601 #fffb40 #d9ec38 #76ba3f',
  '#02c7fc #3a87fd #5e30eb #be37f3 #e53b7a #fe6351 #fe8649 #ffb43f #fecb3e #fef76b #e4ef65 #97d45f',
  '#52d6fc #74a7ff #854ffd #d257ff #ef729e #fe8c82 #fea57d #fec777 #fdd978 #fef993 #eaf28f #b2dd8b',
  '#93e3fc #a7c6ff #b18cfe #e192ff #f4a4c1 #feb5af #fec5aa #fdd9a7 #fde5a9 #fffcb9 #f1f7b7 #cde8b5',
  '#cbf0ff #d2e1fe #d8caff #efcafe #f9d3e0 #ffdad9 #fee2d6 #feecd4 #fff1d6 #fcfbdd #f6f9da #deeed4',
].map(row=>row.split(' '));

// UI order is independent of the numeric IDs kept in saved works.
function regularBrush(id:number,image:number){
  return {id,name:DOODLE_BRUSH_NAMES[id],image};
}
const brushCards: { id:DoodleBrushChoice; name:string; image?:number }[] = [
  {id:'none',name:'None'},
  regularBrush(0,require('../../../assets/burrow-webp/doodle room/01-candy-pop.webp')),
  {id:'snow',name:'First Snow',image:require('../../../assets/burrow-webp/doodle room/14-first-snow.webp')},
  {id:'gingerbread',name:'Gingerbread Candy',image:require('../../../assets/burrow-webp/doodle room/15-gingerbread-candy.webp')},
  {id:'pine',name:'Pine Forest',image:require('../../../assets/burrow-webp/doodle room/16-pine-forest.webp')},
  {id:'santa',name:'Santa Claus',image:require('../../../assets/burrow-webp/doodle room/17-santa-claus.webp')},
  regularBrush(1,require('../../../assets/burrow-webp/doodle room/02-marshmallow-bubbles.webp')),
  regularBrush(2,require('../../../assets/burrow-webp/doodle room/03-candy-flip.webp')),
  regularBrush(6,require('../../../assets/burrow-webp/doodle room/07-rainbow-fireworks.webp')),
  regularBrush(7,require('../../../assets/burrow-webp/doodle room/08-star-hug.webp')),
  regularBrush(8,require('../../../assets/burrow-webp/doodle room/09-slow-hug.webp')),
  regularBrush(10,require('../../../assets/burrow-webp/doodle room/11-heart-confetti.webp')),
  regularBrush(11,require('../../../assets/burrow-webp/doodle room/12-confetti-flip.webp')),
  regularBrush(12,require('../../../assets/burrow-webp/doodle room/13-rainbow-wings.webp')),
];

export function DoodleBrushTools({width,tool,onTool,onWidth}:{
  width:number;tool:DoodleTool;onTool:(value:DoodleTool)=>void;onWidth:(width:number)=>void;
}){
  return <View style={styles.brushOptions}>
    <View accessibilityRole="tablist" style={styles.toolToggle}>
      {DOODLE_TOOLS.map(([id,icon,label])=><DoodleIcon key={id} name={icon} label={label} role="tab"
        selected={tool===id} dark onPress={()=>onTool(id)}/>)}
    </View>
    <DoodleSlider label="Size" value={width} min={2} max={24} onChange={onWidth}/>
  </View>;
}

export function DoodleBrushes({brush,color,hasPlus,onBrush,onColor}:{
  brush:DoodleBrushChoice;color:string;hasPlus:boolean;onBrush:(value:DoodleBrushChoice)=>void;onColor:(color:string)=>void;
}){
  return <View style={styles.section}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.brushes}>
      {brushCards.map(({id,name,image})=><Pressable key={name} accessibilityRole="button"
        accessibilityLabel={hasPlus||doodleBaseBrush(id)===0?name:`${name}, Plus`} accessibilityState={{selected:id===brush}}
        onPress={()=>onBrush(id)} style={[styles.brush,id===brush&&styles.brushSelected]}>
        {image ? <Image source={image} style={styles.brushArt} contentFit="contain" thumbnailSize={224} accessible={false}/> :
          <View style={[styles.brushArt,{alignItems:'center',justifyContent:'center'}]}><View style={{width:54,height:4,borderRadius:2,backgroundColor:'#fff'}}/></View>}
        <View style={styles.brushCaption}>
          <Text style={styles.brushName} numberOfLines={2}
            adjustsFontSizeToFit minimumFontScale={.85}>{name}</Text>
        </View>
        {!hasPlus&&<View style={styles.brushBadge}>{doodleBaseBrush(id)>0&&<ShopPlusBadge fontSize={10} compact/>}</View>}
      </Pressable>)}
    </ScrollView>
    <View style={styles.grid}>
      {palette.map(row=><View key={row[0]} style={styles.colorRow}>
        {row.map(value=><Pressable key={value} accessibilityRole="button" accessibilityLabel={`Brush color ${value}`}
          accessibilityState={{selected:value===color}} onPress={()=>onColor(value)}
          style={[styles.gridColor,{backgroundColor:value}]}>
          {value===color&&<View pointerEvents="none" style={styles.chosen}><View style={styles.chosenInner}/></View>}
        </Pressable>)}
      </View>)}
    </View>
  </View>;
}

const styles=StyleSheet.create({
  icon:{width:44,height:44,alignItems:'center',justifyContent:'center',borderRadius:22},
  toolbarIcon:{width:42},
  floatingIcon:doodleFloatingSurface,
  iconPressed:{opacity:.72},
  iconFace:{width:34,height:34,borderRadius:17,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'transparent'},
  selectedFace:{backgroundColor:'#fffffff2',borderColor:'#39282191'},
  button:{minHeight:46,borderRadius:24,borderWidth:1.25,borderColor:DOODLE_BROWN,
    justifyContent:'center',alignItems:'center',paddingHorizontal:14,paddingVertical:8},
  buttonText:{fontWeight:'600',fontSize:17,color:'#351b13',textAlign:'center'},
  yellow:{backgroundColor:yellow,borderColor:yellow},
  dark:{backgroundColor:DOODLE_BROWN},light:{color:DOODLE_PAPER},
  disabled:{opacity:.4},pressed:{opacity:.75},
  mask:{...StyleSheet.absoluteFillObject,backgroundColor:'#0009',justifyContent:'flex-end',zIndex:10},
  invisible:{opacity:0},
  centerMask:{justifyContent:'center',alignItems:'center'},
  sheet:{maxHeight:'100%',backgroundColor:DOODLE_PAPER,borderTopLeftRadius:25,borderTopRightRadius:25,
    paddingHorizontal:DOODLE_SHEET_GUTTER,paddingTop:4},
  dialog:{width:'100%',maxWidth:440,borderRadius:25},
  sheetHeader:{flexDirection:'row',alignItems:'center',gap:8,paddingVertical:4},
  sheetTitle:{flex:1,fontSize:20,lineHeight:25,color:'#351b13',fontWeight:'600',textAlign:'auto'},
  centeredTitle:{textAlign:'center',fontWeight:'700'},
  sheetScroll:{flexGrow:0,flexShrink:1},
  sheetTools:{paddingTop:8,paddingBottom:6},
  sheetContent:{paddingVertical:8,gap:10},
  modeCard:{backgroundColor:'#fff',borderRadius:16,minHeight:44,paddingHorizontal:14,paddingVertical:12,gap:4},
  modeHeading:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:6},
  modeName:{color:'#351b13',fontSize:17,lineHeight:22,fontWeight:'600'},
  modeCopy:{color:'#351b13',fontSize:15,lineHeight:20},
  section:{gap:14},
  brushOptions:{flexDirection:'row',alignItems:'center',gap:14},
  toolToggle:{flexDirection:'row',borderRadius:24,backgroundColor:'#eee4d6',padding:2},
  slider:{flex:1,minHeight:44,justifyContent:'center',paddingHorizontal:SLIDER_INSET},
  track:{height:5,borderRadius:4,backgroundColor:'#ded0bf',justifyContent:'center'},
  trackActive:{height:5,borderRadius:4,backgroundColor:DOODLE_BROWN},
  thumb:{position:'absolute',left:-SLIDER_INSET,width:18,height:18,borderRadius:9,backgroundColor:'#ee6c57'},
  grid:{borderRadius:9,overflow:'hidden',alignSelf:'center',width:'100%',maxWidth:504},
  colorRow:{flexDirection:'row'},
  gridColor:{flex:1,aspectRatio:1},
  chosen:{...StyleSheet.absoluteFillObject,borderColor:'#fff',borderWidth:2},
  chosenInner:{...StyleSheet.absoluteFillObject,borderColor:'#502b1e',borderWidth:1},
  brushes:{gap:8,paddingVertical:2},
  brush:{width:103,borderWidth:1,borderColor:'#dbccba',borderRadius:14,alignItems:'center',
    justifyContent:'space-between',gap:4,padding:6,backgroundColor:'#fffaf3'},
  brushSelected:{borderColor:yellow,borderWidth:2,padding:5},
  brushArt:{width:'100%',height:50,borderRadius:8,backgroundColor:'#103f3b'},
  brushCaption:{minHeight:30,justifyContent:'center',width:'100%'},
  brushName:{color:DOODLE_BROWN,fontSize:12,fontWeight:'700',textAlign:'center'},
  brushBadge:{minHeight:19,alignItems:'center',justifyContent:'center'},
});
