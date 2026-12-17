import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {AccessibilityInfo,AppState,Animated,Easing,Platform,StyleSheet,ScrollView,Text,View,type NativeSyntheticEvent,type NativeScrollEvent,type ViewStyle,type TextStyle,type StyleProp} from 'react-native';
import Svg,{Path,Ellipse,Circle} from 'react-native-svg';
import {useIsFocused} from '@react-navigation/native';
import {Pressable} from '@/components/ui/feedback-pressable';
import {UserAvatar} from '@/components/ui/user-avatar';
import {useBurrowSelector} from '@/lib/burrow-store';
import {PRESS_PASS_FONT} from '@/lib/press-pass-font';
import {pressFitText} from '@/lib/press-pass-fit-text';
import {PRESS_MOTION,pressApproach,pressHop,pressImpactMs,easePress,pressCurve,springPress} from '@/lib/press-pass-motion';
import {pressReaction,pressResultCopy,type PressRound} from '@/lib/press-pass';

export const pressColors={ink:'#252420',paper:'#fdf8ef',card:'#fff7e5',red:'#eb5a61',green:'#3c7730',pass:'#b2342c'};
const {ink,paper,card,red,green,pass}=pressColors;
const Metrics=createContext({x:1,y:1,font:1,fontScale:1,bottomBleed:0,plungerDrop:0});
export function PressStage({width,height,fontScale=1,bottomBleed=0,children}:{width:number;height:number;fontScale?:number;bottomBleed?:number;children:ReactNode}){
 const x=width/360,y=height/780;
 // Use the spare pedestal height for the question, leaving the Nudge control 48dp plus margins.
 const plungerDrop=Platform?.OS==='android'?Math.max(0,Math.min(24,86-66/y)):0;
 return <Metrics.Provider value={{x,y,font:Math.min(x,y*1.12),fontScale,bottomBleed,plungerDrop}}><View style={{width,height,backgroundColor:paper}}>{children}</View></Metrics.Provider>;
}
function useAnimationActive(){
 const focused=useIsFocused(),[active,setActive]=useState(AppState.currentState==='active');
 useEffect(()=>{const sub=AppState.addEventListener('change',value=>setActive(value==='active'));return()=>sub.remove();},[]);
 return focused&&active;
}
export function usePressReducedMotion(){
 const [reduced,setReduced]=useState(false);
 useEffect(()=>{let live=true;void AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(live)setReduced(v);});const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduced);return()=>{live=false;sub.remove();};},[]);
 return reduced;
}
export function PressCopy({children,size=23,color=ink,lines,style,fixed=false}:{children:ReactNode;size?:number;color?:string;lines?:number;style?:StyleProp<TextStyle>;fixed?:boolean}){
 const m=useContext(Metrics);
 return <Text allowFontScaling={!fixed} numberOfLines={lines} adjustsFontSizeToFit={!!lines} minimumFontScale={.65} style={[{fontFamily:PRESS_PASS_FONT,fontSize:size*m.font,lineHeight:size*m.font*1.28,color,textAlign:'center',includeFontPadding:false},style]}>{children}</Text>;
}
function Slot({x=0,y,w=360,h,children,style}:{x?:number;y:number;w?:number;h:number;children:ReactNode;style?:ViewStyle}){
 const m=useContext(Metrics);return <View style={[{position:'absolute',left:x*m.x,top:y*m.y,width:w*m.x,height:h*m.y,justifyContent:'center'},style]}>{children}</View>;
}
export function ChoiceMark({vote,history=false,size=22}:{vote?:boolean|null;history?:boolean;size?:number}){
 const color=vote==null?'#80715e':vote?green:pass;
 return <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
  {history&&vote?<Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={4} fill="none"/>:
   <Path d={vote==null?'M6 8a6 6 0 1 1 9 5q-3 1-3 3M12 21v.1':vote?'M3 12l6 7L21 5':'M4 4l16 16M20 4L4 20'} stroke={color} strokeWidth={vote==null?3:4} strokeLinecap="round" strokeLinejoin="round" fill="none"/>}
 </Svg>;
}
export function Chevron({open=false}:{open?:boolean}){
 return <Svg width={18} height={18} viewBox="0 0 18 18"><Path d={open?'M2 12.5L9 5.5L16 12.5':'M2 5.5L9 12.5L16 5.5'} stroke={ink} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round"/></Svg>;
}
export function QuestionDetail({round}:{round:PressRound}){
 return <View style={{borderTopWidth:1,borderColor:'#92684e',paddingVertical:10,gap:5}}>
  <PressCopy size={15} style={styles.detail}>{round.question.benefit}</PressCopy>
  <View style={{flexDirection:'row',alignItems:'center',gap:8}}><PressCopy size={13} color="#704630">BUT</PressCopy><View style={{height:1,width:'28%',backgroundColor:'#92684e'}}/></View>
  <PressCopy size={15} style={styles.detail}>{round.question.cost}</PressCopy>
 </View>;
}
export function PressHeader({back,history,historyPage=false,disabled=false}:{back:()=>void;history:()=>void;historyPage?:boolean;disabled?:boolean}){
 return <View pointerEvents="box-none" style={styles.header}>
  <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={styles.nav}><Svg width={24} height={30} viewBox="0 0 24 30"><Path d="M17 4L6 15L17 26" fill="none" stroke={ink} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round"/></Svg></Pressable>
  {historyPage&&<PressCopy size={28} color="#391e12" lines={1}>History</PressCopy>}
  {historyPage||disabled?<View style={styles.nav}/>:<Pressable accessibilityRole="button" accessibilityLabel="History" onPress={history} style={styles.nav}>
   <Svg width={34} height={32} viewBox="0 0 34 32"><Path d="M6 16a12.5 12.5 0 1 1 4 9" fill="none" stroke={ink} strokeWidth={2.8}/><Path d="M0 15H12L6 22Z" fill={ink}/><Path d="M18.5 9V16L24 19.5" fill="none" stroke={ink} strokeWidth={2.2}/></Svg>
  </Pressable>}
 </View>;
}
export function PressButton({label,onPress,disabled=false,small=false}:{label:string;onPress:()=>void;disabled?:boolean;small?:boolean}){
 const m=useContext(Metrics),v=useRef(new Animated.Value(0)).current;
 const move=(pressed:boolean)=>Animated.timing(v,{toValue:pressed?1:0,duration:pressed?90:140,useNativeDriver:true}).start();
 useEffect(()=>()=>v.stopAnimation(),[v]);
 return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} accessibilityState={{disabled}} onPressIn={()=>move(true)} onPressOut={()=>move(false)} onPress={onPress} style={{width:'100%'}}>
  <Animated.View style={[styles.button,{height:Math.max(44,(small?50:54)*m.y),paddingVertical:0,opacity:disabled?.48:1,transform:[{translateY:v.interpolate({inputRange:[0,1],outputRange:[0,3]})},{scale:v.interpolate({inputRange:[0,1],outputRange:[1,.98]})}]}]}><PressCopy size={small?16:21} fixed lines={1}>{label}</PressCopy></Animated.View>
 </Pressable>;
}
export function PressStart({onStart,disabled}:{onStart:()=>void;disabled:boolean}){
 return <>
  <Slot y={323} h={60} x={18} w={324}><PressCopy size={34} color="#090807" lines={1}>Press or Pass</PressCopy></Slot>
  <Slot y={386} h={44} x={12} w={336}><PressCopy size={20} color="#090807" lines={1}>Let’s see who you’re dating</PressCopy></Slot>
  <Slot y={683} h={64} x={42} w={276}><PressButton small label="Start" onPress={onStart} disabled={disabled}/></Slot>
 </>;
}
function RoughCard({children}:{children:ReactNode}){
 return <View style={{flex:1}}><Svg pointerEvents="none" width="100%" height="100%" viewBox="-3 -3 276 247" preserveAspectRatio="none" style={StyleSheet.absoluteFill}><Path d="M24 1 Q130 -2 246 0 Q271 1 270 24 L271 217 Q270 243 246 241 Q130 243 24 241 Q-1 240 0 217 L1 24 Q1 2 24 1 Z" fill={card} stroke={ink} strokeWidth={4.4} strokeLinejoin="round"/></Svg>{children}</View>;
}
export function PressQuestion({round,y=250,h:requestedHeight,compact=false}:{round:PressRound;y?:number;h?:number;compact?:boolean}){
 const m=useContext(Metrics);
 const expanded=Platform?.OS==='android'&&!compact;
 const h=requestedHeight??(expanded?282+m.plungerDrop:245);
 const leading=expanded?1.22:1.15;
 const text=(value:string)=>{
  const budget=(h-100)*m.y/2;
  const size=pressFitText(value,265*m.x,expanded?budget*1.15/leading:budget,(compact?12:expanded?16:15)*m.font*m.fontScale)/m.fontScale;
  return <PressCopy style={{fontSize:size,lineHeight:size*leading}}>{value}</PressCopy>;
 };
 return <Slot x={22} y={y} w={316} h={h}><RoughCard><View style={{flex:1,paddingHorizontal:22.5*m.x,paddingVertical:30*m.y}}>
  <View style={{flex:1,justifyContent:'center'}}>{text(round.question.benefit)}</View>
  <View style={{height:40*m.y,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:12*m.x}}><View style={[styles.line,{width:92*m.x}]}/><PressCopy size={13}>BUT</PressCopy><View style={[styles.line,{width:92*m.x}]}/></View>
  <View style={{flex:1,justifyContent:'center'}}>{text(round.question.cost)}</View>
 </View></RoughCard></Slot>;
}

/** Only the cap/body move. The pedestal and body's lower rim stay planted. */
function Plunger({disabled,onPress,accepted,nudge,depth}:{disabled:boolean;onPress:()=>void;accepted?:boolean;nudge?:ReactNode;depth:Animated.Value}){
 const m=useContext(Metrics),reduced=usePressReducedMotion(),active=useAnimationActive();
 // Extend only the front face under the system bar. The cap and its hit target stay in safe space.
 const baseEnd=818+Math.ceil(m.bottomBleed/m.y);
 const release=()=>Animated.spring(depth,{toValue:0,stiffness:461,damping:20,mass:1,useNativeDriver:true}).start();
 useEffect(()=>{if(accepted===undefined)return;if(!active||reduced){depth.setValue(0);return;}const bounce=Animated.spring(depth,{toValue:0,stiffness:461,damping:20,mass:1,useNativeDriver:true});const a=accepted?Animated.sequence([Animated.timing(depth,{toValue:1,duration:140,easing:Easing.inOut(Easing.ease),useNativeDriver:true}),bounce]):bounce;a.start();return()=>a.stop();},[accepted,depth,reduced,active]);
 useEffect(()=>()=>depth.stopAnimation(),[depth]);
 return <>
  <Slot y={557+m.plungerDrop} h={baseEnd-557}><View pointerEvents="none" style={StyleSheet.absoluteFill}>
   <Svg width="100%" height="100%" viewBox={`0 557 360 ${baseEnd-557}`} preserveAspectRatio="none"><Path d="M66 626 L292 626 L322 694 L38 694Z" fill="#666364" stroke={ink} strokeWidth={5.8} strokeLinejoin="round"/><Path d={`M38 694 Q180 698 322 694 L321 ${baseEnd} L39 ${baseEnd}Z`} fill="#595657" stroke={ink} strokeWidth={5.8} strokeLinejoin="round"/></Svg>
   <Animated.View style={{position:'absolute',left:79*m.x,top:31*m.y,width:202*m.x,height:84*m.y,transform:[{translateY:depth.interpolate({inputRange:[0,1],outputRange:[0,21*m.y]})},{scaleY:depth.interpolate({inputRange:[0,1],outputRange:[1,.5]})}]}}><Svg width="100%" height="100%" viewBox="79 588 202 84" preserveAspectRatio="none"><Path d="M82 588 L82 643 C82 678 278 678 278 643 L278 588Z" fill={red} stroke={ink} strokeWidth={5.6}/></Svg></Animated.View>
   <Animated.View style={{position:'absolute',left:79*m.x,top:0,width:202*m.x,height:65*m.y,justifyContent:'center',transform:[{translateY:depth.interpolate({inputRange:[0,1],outputRange:[0,42*m.y]})}]}}><Svg width="100%" height="100%" viewBox="79 554 202 68" preserveAspectRatio="none" style={StyleSheet.absoluteFill}><Ellipse cx={180} cy={588} rx={98} ry={31} fill="#ef6268" stroke={ink} strokeWidth={5.8}/></Svg><View style={{transform:[{skewX:'-8deg'},{rotate:'-1.4deg'}]}}><PressCopy fixed size={44}>Press</PressCopy></View></Animated.View>
  </View></Slot>
  {!disabled&&<Slot x={72} y={550+m.plungerDrop} w={216} h={126}><Pressable accessibilityRole="button" accessibilityLabel="Press" onPressIn={()=>Animated.timing(depth,{toValue:1,duration:120,easing:Easing.inOut(Easing.ease),useNativeDriver:true}).start()} onPressOut={release} onPress={onPress} style={{flex:1}}/></Slot>}
  {nudge&&(Platform?.OS==='android'?<Slot x={68} y={694+m.plungerDrop} w={224} h={86-m.plungerDrop}>{nudge}</Slot>:<Slot x={115} y={722} w={130} h={40}>{nudge}</Slot>)}
 </>;
}
export function PressPlaying({round,seconds,onPress,accepted,depth}:{round:PressRound;seconds:number;onPress:()=>void;accepted?:boolean;depth:Animated.Value}){
 const m=useContext(Metrics),diameter=128*Math.min(m.x,m.y);
 return <><Slot y={69} h={128}><View style={{width:diameter,height:diameter,borderRadius:diameter/2,borderWidth:5.6*Math.min(m.x,m.y),borderColor:ink,alignSelf:'center',justifyContent:'center'}}><View style={{position:'absolute',left:0,right:0,top:diameter*.11,height:diameter*.57,justifyContent:'center'}}><PressCopy fixed size={56} style={{fontSize:56*Math.min(m.x,m.y),lineHeight:66*Math.min(m.x,m.y)}}>{String(seconds).padStart(2,'0')}</PressCopy></View><View style={{position:'absolute',left:0,right:0,top:diameter*.53,height:diameter*.23,justifyContent:'center'}}><PressCopy fixed size={22} style={{fontSize:20*Math.min(m.x,m.y),lineHeight:24*Math.min(m.x,m.y)}}>seconds</PressCopy></View></View></Slot><Slot y={205} h={42} x={17} w={326}><PressCopy size={20} lines={1}>Will you press the button?</PressCopy></Slot><PressQuestion round={round}/><Plunger disabled={accepted!==undefined} accepted={accepted} depth={depth} onPress={onPress}/></>;
}

function curve(v:Animated.Value,duration:number,fn:(ms:number)=>number){return v.interpolate(pressCurve(duration,fn));}
export function PressPersonal({round,vote,seconds,onDone,result,depth}:{round:PressRound;vote:boolean;seconds:number;onDone:()=>void;result:ReactNode;depth:Animated.Value}){
 const m=useContext(Metrics),reduced=usePressReducedMotion(),active=useAnimationActive(),age=useRef(new Animated.Value(0)).current,reveal=useRef(new Animated.Value(0)).current;
 const [ready,setReady]=useState(false),[revealing,setRevealing]=useState(false),[questionVisible,setQuestionVisible]=useState(true);
 const idle=useRef(new Animated.Value(0)).current;
 const locked=useRef(false),done=useRef(onDone);done.current=onDone;
 useEffect(()=>{
  if(!active){age.setValue(PRESS_MOTION.ready);setReady(true);setQuestionVisible(false);if(locked.current)done.current();return;}
  const a=Animated.timing(age,{toValue:PRESS_MOTION.ready,duration:reduced?0:PRESS_MOTION.ready,easing:Easing.linear,useNativeDriver:true});a.start(({finished})=>{if(finished)setReady(true);});
  const t=setTimeout(()=>setQuestionVisible(false),reduced?0:PRESS_MOTION.leaveEnd);
  return()=>{a.stop();reveal.stopAnimation();clearTimeout(t);};
 },[age,reveal,reduced,active]);
 useEffect(()=>{
  if(!ready||revealing||reduced||!active)return;
  const a=Animated.loop(Animated.timing(idle,{toValue:2732,duration:2732,easing:Easing.linear,isInteraction:false,useNativeDriver:true}));a.start();return()=>a.stop();
 },[ready,revealing,reduced,idle,active]);
 const proceed=()=>{if(!ready||locked.current)return;locked.current=true;setRevealing(true);Animated.timing(reveal,{toValue:PRESS_MOTION.reveal,duration:reduced?0:PRESS_MOTION.reveal,easing:Easing.linear,useNativeDriver:true}).start(({finished})=>{if(finished)done.current();});};
 const animations=useMemo(()=>{
  const p=(a:number,b:number)=>curve(age,PRESS_MOTION.ready,t=>easePress(a,b,t));
  const move=curve(reveal,720,t=>easePress(0,720,t));
  return {leave:curve(age,1850,t=>1-easePress(300,760,t)),leaveY:curve(age,1850,t=>-18*m.y*easePress(300,760,t)),appear:p(480,850),label:p(500,950),copy:p(1000,1350),hint:p(1550,1850),fade:curve(reveal,720,t=>1-easePress(0,400,t)),result:curve(reveal,720,t=>easePress(280,700,t)),x:Animated.multiply(move,-65*m.x),y:Animated.add(Animated.multiply(move,-176*m.y),Animated.multiply(curve(idle,2732,t=>1.6*m.y*Math.sin(t*Math.PI*2/2732)),curve(reveal,720,t=>1-easePress(0,720,t)))),scale:curve(reveal,720,t=>1-(1-16/68)*easePress(0,720,t)),letters:[...(vote?'Pressed':'Passed')].map((_,i)=>({opacity:curve(age,1850,t=>easePress(550+i*45,670+i*45,t)),y:curve(age,1850,t=>46*m.y*(1-springPress((t-550-i*45)/1000))),rotate:curve(age,1850,t=>-.1*(1-springPress((t-550-i*45)/1000)))}))};
 },[age,reveal,idle,m.x,m.y,vote]);
 return <Pressable accessibilityRole="button" accessibilityLabel="Continue to results" accessibilityHint={vote?round.question.press:round.question.pass} disabled={!ready||revealing} onPress={proceed} style={StyleSheet.absoluteFill}>
  {questionVisible&&<Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,{opacity:animations.leave,transform:[{translateY:animations.leaveY}]}]}><PressPlaying round={round} seconds={vote?seconds:0} onPress={()=>{}} accepted={vote} depth={depth}/></Animated.View>}
  {revealing&&<Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill,{opacity:animations.result}]}>{result}</Animated.View>}
  <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,{opacity:animations.appear}]}>
   <Animated.View style={[StyleSheet.absoluteFill,{opacity:animations.fade}]}>
    <Slot y={222} h={30}><Animated.View style={{opacity:animations.label}}><PressCopy size={15} color="#947c62">YOUR CHOICE</PressCopy></Animated.View></Slot>
    <Slot x={36} w={288} y={374} h={124}><Animated.View style={{opacity:animations.copy,flex:1}}><View style={[styles.line,{width:84*m.x,alignSelf:'center',backgroundColor:vote?green:'#8d6959'}]}/><View style={{flex:1,justifyContent:'center',paddingTop:12*m.y}}><PressCopy size={24} lines={4} color="#82644d">{vote?round.question.press:round.question.pass}</PressCopy></View></Animated.View></Slot>
    <Slot y={637} h={84}><Animated.View style={{opacity:animations.hint}}><PressCopy size={19} color="#967e68">Tap anywhere to close</PressCopy><View style={{alignSelf:"center",marginTop:6}}><Chevron/></View></Animated.View></Slot>
   </Animated.View>
   <Slot y={270} h={100} x={16} w={328}><Animated.View style={{alignItems:'center',transform:[{translateX:animations.x},{translateY:animations.y},{scale:animations.scale}]}}><View style={{flexDirection:'row'}}>{[...(vote?'Pressed':'Passed')].map((ch,i)=><Animated.View key={i} style={{opacity:animations.letters[i].opacity,transform:[{translateY:animations.letters[i].y},{rotate:animations.letters[i].rotate.interpolate({inputRange:[-.1,.1],outputRange:['-5.73deg','5.73deg']})}]}}><PressCopy fixed size={68} color={vote?green:'#8d6959'}>{ch}</PressCopy></Animated.View>)}</View></Animated.View></Slot>
  </Animated.View>
 </Pressable>;
}

function Reaction({kind,left=false}:{kind:'positive'|'negative'|'confused';left?:boolean}){
 const {font}=useContext(Metrics);
 if(kind==='positive')return <Svg width={40*font} height={38*font} viewBox="-30 -29 60 58">
  <Path d="M0 24 C-10 15 -26 4 -26 -10 C-26 -25 -9 -29 0 -16 C9 -29 26 -25 26 -10 C26 4 10 15 0 24Z" fill={red} stroke={ink} strokeWidth={3} strokeLinejoin="round"/>
 </Svg>;
 if(kind==='negative')return <Svg width={52*font} height={20*font} viewBox="0 0 52 20">
  <Path d="M2 6H50M22 9Q26 6 30 9" stroke={ink} strokeWidth={2.5} fill="none" strokeLinecap="round"/>
  <Path d="M5 5H22V10Q22 17 14 17Q6 17 5 10Z M47 5H30V10Q30 17 38 17Q46 17 47 10Z" fill="#d6e7e5" fillOpacity={.85} stroke={ink} strokeWidth={2.3} strokeLinejoin="round"/>
 </Svg>;
 return <Svg width={42*font} height={45*font} viewBox="0 0 42 45">
  <Path transform={left?'translate(42 0) scale(-1 1)':undefined} d="M11 3H31Q40 3 40 12V25Q40 34 31 34H19L6 42L10 34Q2 34 2 25V12Q2 3 11 3Z" fill={paper} stroke={ink} strokeWidth={2.3} strokeLinejoin="round"/>
  <Path d="M11 14C11 7 21 7 21 14C21 18 16 17 16 21M29 10V21" stroke={ink} fill="none" strokeWidth={3} strokeLinecap="round"/>
  <Circle cx={16} cy={26.5} r={1.8} fill={ink}/><Circle cx={29} cy={26.5} r={1.8} fill={ink}/>
 </Svg>;
}
function People({round,pending,animate,hideOwnLabel}:{round:PressRound;pending?:boolean;animate:boolean;hideOwnLabel?:boolean}){
 const profile=useBurrowSelector(s=>s.data?.profile),partner=useBurrowSelector(s=>s.data?.partner),m=useContext(Metrics),reduced=usePressReducedMotion(),active=useAnimationActive();
 const progress=useRef(new Animated.Value(0)).current,played=useRef(''),[effect,setEffect]=useState(false);
 const kind=round.complete?pressReaction(round.question.category,round.mine!,round.partner!):null;
 useEffect(()=>{if(!active||reduced||!animate||!round.complete){setEffect(false);return;}if(round.seen||played.current===round.id)return;played.current=round.id;setEffect(true);progress.setValue(0);const a=Animated.timing(progress,{toValue:1850,duration:1850,easing:Easing.linear,useNativeDriver:true});a.start(({finished})=>{if(finished)setEffect(false);});return()=>a.stop();},[animate,round.complete,round.id,reduced,progress,active]);
 const move=curve(progress,1850,t=>pressApproach(t,130*m.x,52*m.font));
 const opacity=curve(progress,1850,t=>easePress(0,120,t)*(1-easePress(1250,1700,t)));
 const jump=curve(progress,1850,t=>14*m.font*pressHop(t));
 return <>{[profile,partner].map((person,i)=>{const vote=i?round.partner:round.mine??pending,cx=i?245:115;
 // A local vote doesn't reveal whether the other player has already voted.
 const concealed=i===1&&round.mine===null;
 return <View key={i}>
  <Slot x={cx-36} y={65} w={72} h={62}><Animated.View style={{alignItems:'center',transform:[{translateX:effect&&kind==='positive'?Animated.multiply(move,i?-1:1):0},{translateY:effect&&kind==='negative'?jump:0}]}}><View><UserAvatar userId={person?.id} name={person?.display_name} avatarUrl={person?.avatar_url} isDefaultAvatar={person?.is_default_avatar} size={52*m.font}/>{!concealed&&<View style={[styles.badge,{width:23*m.font,height:23*m.font,right:-5*m.x,bottom:-3*m.y}]}><ChoiceMark vote={vote} size={16*m.font}/></View>}</View>
   {effect&&kind==='negative'&&<Animated.View pointerEvents="none" style={{position:'absolute',top:13*m.font,opacity,transform:[{translateY:curve(progress,1850,t=>-15*m.y*(1-springPress(t/1000,12,18)))}]}}><Reaction kind="negative"/></Animated.View>}
  </Animated.View></Slot>
  {!concealed&&!(i===0&&hideOwnLabel)&&<Slot x={cx-65} y={129} w={130} h={30}><PressCopy size={16} color={vote===null||vote===undefined?'#80715e':vote?green:pass} lines={1}>{vote===null||vote===undefined?'Not Played Yet':vote?'Pressed':'Passed'}</PressCopy></Slot>}
  {effect&&kind==='confused'&&<Slot x={i?271:41} y={42} w={48} h={54}><Animated.View style={{alignItems:'center',opacity,transform:[{scale:curve(progress,1850,t=>Math.max(.001,springPress(t/1000,11,16)))}]}}><Reaction kind="confused" left={i===0}/></Animated.View></Slot>}
 </View>;
 })}{effect&&kind==='positive'&&<Slot x={160} y={65} w={40} h={40}><Animated.View style={{alignItems:'center',opacity:Animated.multiply(opacity,curve(progress,1850,t=>easePress(pressImpactMs,440,t))),transform:[
  {translateY:curve(progress,1850,t=>-46*m.y*easePress(pressImpactMs,970,t))},
  {scale:curve(progress,1850,t=>Math.max(.001,springPress((t-pressImpactMs)/1000,9,16)))}
 ]}}><Reaction kind="positive"/></Animated.View></Slot>}</>;
}
function QuestionScroll({round}:{round:PressRound}){
 const [height,setHeight]=useState(0),[content,setContent]=useState(0),[offset,setOffset]=useState(0);
 const bottomInset=8;
 const more=height>0&&content-bottomInset>height+offset+1;
 const track=({nativeEvent:e}:NativeSyntheticEvent<NativeScrollEvent>)=>{
  setOffset(e.contentOffset.y);
 };
 return <View style={{flexShrink:1,minHeight:0}}>
  <ScrollView testID="question-detail" nestedScrollEnabled bounces={false} showsVerticalScrollIndicator
   onLayout={e=>setHeight(e.nativeEvent.layout.height)}
   onContentSizeChange={(_,h)=>setContent(h)}
   onScroll={track} onScrollEndDrag={track} onMomentumScrollEnd={track} scrollEventThrottle={16}
   contentContainerStyle={{paddingBottom:bottomInset}}>
   <QuestionDetail round={round}/>
  </ScrollView>
  {more&&<View pointerEvents="none" style={{position:'absolute',bottom:0,right:0,left:0,alignItems:'center',backgroundColor:card}}>
   <PressCopy size={12} color="#704630">Swipe up for more</PressCopy>
  </View>}
 </View>;
}
export function PressStatus({round,pending,nudge,footer,animate=true,hideOwnLabel=false}:{round:PressRound;pending?:boolean;nudge:ReactNode;footer:ReactNode;animate?:boolean;hideOwnLabel?:boolean}){
 const [expanded,setExpanded]=useState(false);
 useEffect(()=>setExpanded(false),[round.id]);
 const m=useContext(Metrics),depth=useRef(new Animated.Value(0)).current,votes=round.votes,total=votes?votes.press+votes.pass:0,ratio=total?votes!.press/total:0;
 const compact=m.y<0.95;
 return <><People round={round} pending={pending} animate={animate} hideOwnLabel={hideOwnLabel}/>
 {round.complete?<>
  <View key={round.id} style={{position:'absolute',top:166*m.y,bottom:133*m.y,left:28*m.x,right:28*m.x,
    paddingTop:compact?4:15*m.y,gap:compact?10:24*m.y}}>
   <View style={{minHeight:compact?0:76*m.y,justifyContent:'center'}}>
    <PressCopy size={22} color="#482715">{pressResultCopy(round)}</PressCopy>
   </View>
   {votes&&<View style={[styles.stats,compact&&{paddingVertical:7,gap:4}]}>
    <View style={styles.row}>{[true,false].map(pressed=>{
     const color=pressed?'#386246':'#ab3831';
     return <View key={String(pressed)} style={{flex:1,flexDirection:pressed?'row':'row-reverse',alignItems:'center',gap:5}}>
      <PressCopy fixed size={30} color={color}>{pressed?Math.round(ratio*100):100-Math.round(ratio*100)}%</PressCopy>
      {round.mine===pressed&&<View style={[styles.you,{backgroundColor:pressed?'#e3ecd9':'#f7ddd8'}]}><PressCopy fixed size={11} color={color}>You</PressCopy></View>}
     </View>;
    })}</View>
    <View style={{height:14*m.font,borderRadius:10,overflow:'hidden',flexDirection:'row',backgroundColor:'#bd5049'}}><View style={{width:`${ratio*100}%`,backgroundColor:'#538663'}}/></View>
    <View style={styles.row}><PressCopy size={13} lines={1}>{votes.press} pressed</PressCopy><PressCopy size={13} lines={1}>{votes.pass} passed</PressCopy></View>
   </View>}
   <View style={styles.disclosure}>
    <Pressable accessibilityRole="button" accessibilityLabel="View question" accessibilityState={{expanded}} onPress={()=>setExpanded(v=>!v)} style={{minHeight:Math.max(46,51*m.y),alignItems:'center',justifyContent:'center',flexDirection:'row',gap:14}}>
     <PressCopy size={20} lines={1}>View question</PressCopy><Chevron open={expanded}/>
    </Pressable>
    {expanded&&<QuestionScroll round={round}/>}
   </View>
  </View>
  <Slot x={28} y={660} w={304} h={115}>{footer}</Slot>
 </>:<><Slot x={17} y={205} w={326} h={42}><PressCopy size={20} lines={1}>Will you press the button?</PressCopy></Slot><PressQuestion round={round}/><Plunger disabled depth={depth} onPress={()=>{}} nudge={round.mine===null?null:nudge}/></>}
 </>;
}
export const pressPresentationStyles=StyleSheet.create({card:{borderWidth:3,borderColor:ink,borderRadius:23,backgroundColor:card,padding:14},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:12}});
const styles=StyleSheet.create({header:{position:'absolute',top:0,left:8,right:8,height:48,zIndex:5,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},nav:{width:44,height:44,justifyContent:'center',alignItems:'center'},button:{borderWidth:2.5,borderColor:ink,borderRadius:15,backgroundColor:'#ff6a66',paddingHorizontal:12,alignItems:'center',justifyContent:'center'},line:{height:2.5,backgroundColor:ink,borderRadius:2},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:5},detail:{textAlign:'left'},
 stats:{backgroundColor:'#f9ecd9',borderColor:ink,borderWidth:3,borderRadius:19,paddingHorizontal:13,paddingVertical:11,gap:7},
 disclosure:{flexShrink:1,overflow:'hidden',backgroundColor:card,borderColor:ink,borderWidth:3,borderRadius:17,paddingHorizontal:13},
 you:{borderRadius:5,minWidth:32,height:19,alignItems:'center',justifyContent:'center'},badge:{position:'absolute',borderRadius:30,backgroundColor:'#fff9e9',borderWidth:1,borderColor:'#e4d8c0',alignItems:'center',justifyContent:'center'}});
