import { BackIcon } from './burrow-back-button';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/ui/feedback-pressable';
import {useAppViewport as useWindowDimensions} from '@/lib/app-viewport';
import { Image } from './burrow-image';
import { BURROW_QUEST_ICONS } from '@/lib/burrow-ui-assets';
import {CoinWallet} from './coin-wallet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {GestureDetector} from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import {useHomePullPreview} from '@/lib/use-home-pull-preview';
import type { MajorUpdateBootstrap, MajorUpdateCatalogItem } from '@/lib/app-major-update-api';
import type { HomeWalletAnchor } from '@/lib/daily-plus-bonus';
import { RoomEmotionJar } from './emotion-jar';
import { RoomPhoto } from './room-photo';
import { UpdateBadge, tabUpdateBadgeSize } from './update-badge';
import { HomeLoveLetter } from './home-love-letter';
import { SurpriseWindowHitTarget } from './surprise-window-hit-target';
import { OutfitBunny } from './outfit-bunny';
import { homeBunnyBox } from '@/lib/bunny-idle-motion';
import { useBurrowEnvironment } from '@/lib/use-burrow-environment';
import { RoomPhotoPlaceholder } from './room-photo-placeholder';
import { DollPhotoPreview } from './doll-photo-preview';
import {plushieSkinEnabled,usePlushieAppearance,usePlushieSkinTone} from '@/lib/plushie-appearance';
import { toyPhotoFor } from '@/lib/burrow-toy-photos';
import { framePhotoRect } from '@/lib/burrow-doll-face';
import {currentFramePhotoFor} from '@/lib/current-room-photo';
import { burrowArtFor, burrowArtForItem, HOME_BACKGROUND_FLOOR, HOME_WINDOW_LANDSCAPES } from '@/lib/burrow-art-assets';
import { WindowArtwork } from './window-artwork';
import { FlowerArrangementArtwork } from './flower-arrangement-artwork';
import { flowerArrangementFor } from '@/lib/flower-arrangement';
import { HOME_EMOTION_JAR, HOME_ART_HEIGHT, HOME_ART_WIDTH, HOME_ART_PLACEMENTS as art, HOME_DOLL_PLACEMENT as dollPlacement, HOME_FRAME_PLACEMENT, HOME_WALLPAPER_LAYOUT, WINDOW_MULLION_CENTER, homeAnchoredBox as anchoredBox, homeArtLayout, homeTabBarHeight, homeBackgroundLayout } from '@/lib/burrow-home-layout';

// Coordinates are taken from the 900 × 1950 positioning reference. The art
// canvas is aligned with the bottom of the whole display, including the tab
// bar, so shorter displays crop its top instead of pushing furniture down.
export const DESIGN_WIDTH = HOME_ART_WIDTH;
export const DESIGN_HEIGHT = HOME_ART_HEIGHT;
const EMPTY_PHOTOS:MajorUpdateBootstrap['roomPhotos']=[];
const GUIDE_SLOTS=new Set(['window','shelf_decor','music_player','ladder','vase']);

type Props = {
  timeZone?: string | null;
  now?: number;
  updates?: { letter: number; affection: number; adventure: number };
  balance: number | null;
  onWalletAnchor?: (anchor: HomeWalletAnchor) => void;
  slots: Record<string, MajorUpdateCatalogItem>;
  photos?: MajorUpdateBootstrap['roomPhotos'];
  ownerId: string;
  surpriseWindowScope?: string;
  away?: boolean;
  busy?: boolean;
  pullToPeekEnabled?: boolean;
  onMenu: () => void;
  onCarrots: () => void;
  onAffection: () => void;
  previewBottomCrop?: number;
  previewOnly?: boolean;
  previewInteractive?: boolean;
  initialSize?: { width: number; height: number };
  onToyInteract?: () => void;
  onToyPhoto?: () => void;
  toyPulse?: number;
  onAdventure: () => void;
  onLetter: () => void;
  onBurrows: () => void;
  /** Compatibility for previews; Home furniture is never a decorate shortcut. */
  onDecorate?: () => void;
  onSlot: (slot: string) => void;
  partnerRoom?: { name: string; onBack: () => void; onGift: () => void; onSurprise: () => void; onTouch?:()=>void; touchIndicator?:ReactNode };
  roomGuide?: boolean;
  onDismissRoomGuide?: () => void;
};

export function HomeArtScene({ timeZone, now, updates, balance, onWalletAnchor, slots, photos = EMPTY_PHOTOS, ownerId, surpriseWindowScope, away, busy, pullToPeekEnabled=false, onMenu, onCarrots, onAffection, previewOnly = false, previewInteractive = false, previewBottomCrop = 0, initialSize, onToyInteract, onToyPhoto, onAdventure, onLetter, onBurrows, onSlot, partnerRoom, roomGuide=false,onDismissRoomGuide }: Props) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [measuredLayout, setLayout] = useState(() => initialSize ?? {
    width: window.width,
    height: window.height - (partnerRoom ? 0 : homeTabBarHeight(window.width, insets.bottom)),
  });
  const layout = initialSize ?? measuredLayout;
  const tabBarHeight = partnerRoom ? 0 : homeTabBarHeight(layout.width, insets.bottom);
  const { scale, artWidth, left: artLeft } = homeArtLayout(layout.width, layout.height, tabBarHeight, previewOnly);
  const actionFontSize = 24 * scale + 1;
  const actionSize = { height: 105.8 * scale, borderRadius: 30 * scale, gap: 2 * scale };
  // Both 250px icons have 43–44 transparent pixels on the left, about 11 at width 64.
  const actionIcon = { width: 64 * scale, height: 64 * scale, marginLeft: -11 * scale };
  const actionHitSlop = Math.max(0, (44 - actionSize.height) / 2);
  const guiding=roomGuide&&!previewOnly&&!partnerRoom;
  const pull=useHomePullPreview({enabled:pullToPeekEnabled&&!previewOnly&&!partnerRoom&&!busy&&!guiding,
    scale,visibleHeight:layout.height+tabBarHeight,scope:ownerId});
  // Parent focus/clock/badge updates must not reconstruct the entire room's
  // element tree. Stable dispatchers still use the latest permission/business
  // closures; memoized artwork must never retain an old purchase/partner state.
  const actions=useRef({onSlot,onToyInteract,onToyPhoto,onLetter,onBurrows});actions.current={onSlot,onToyInteract,onToyPhoto,onLetter,onBurrows};
  const slotAction=useCallback((slot:string)=>actions.current.onSlot(slot),[]);
  const toyAction=useCallback(()=>{const value=actions.current;if(value.onToyInteract)value.onToyInteract();else value.onSlot('couple_doll');},[]);
  const toyPhotoAction=useCallback(()=>{const value=actions.current;(value.onToyPhoto??value.onToyInteract)?.();},[]);
  const letterAction=useCallback(()=>actions.current.onLetter(),[]),burrowsAction=useCallback(()=>actions.current.onBurrows(),[]);
  const partnerName=partnerRoom?.name,canEditToy=!!(onToyPhoto||onToyInteract);
  const frame = currentFramePhotoFor(photos,ownerId);
  const doll = toyPhotoFor(photos, ownerId, slots.couple_doll?.stable_id);
  const equippedDollArt = burrowArtForItem(slots.couple_doll, 'couple_dolls');
  const dollId = slots.couple_doll?.stable_id;
  const styleOwner = plushieSkinEnabled(ownerId, dollId) ? ownerId : undefined;
  const skinTone = usePlushieSkinTone(styleOwner);
  const dollArt = usePlushieAppearance(equippedDollArt, styleOwner, dollId, skinTone);
  const touchIndicator = partnerRoom?.touchIndicator;
  let plushieBadge: ReactNode = null;
  if (!previewOnly && dollArt && touchIndicator) {
    const canvas = anchoredBox(dollArt, dollPlacement, scale);
    const [left, top, right, bottom] = dollArt.bounds;
    const ratio = canvas.width / dollArt.width;
    // Position the badge relative to the visible character, not the padded image.
    plushieBadge = <View pointerEvents="none" style={{position:'absolute',
      left:canvas.left+left*ratio,top:canvas.top+top*ratio,width:(right-left)*ratio,height:(bottom-top)*ratio}}>
      {touchIndicator}
    </View>;
  }
  const wallpaper = burrowArtForItem(slots.wallpaper, 'wallpapers') ?? burrowArtFor('wallpapers')!;
  const environment = useBurrowEnvironment(timeZone, now);
  // Shop/Decorate preview the design, not the live adventure's presence.
  // Keep the selected outfit visible there without changing the actual room.
  const bunnyAway = !!away && !previewOnly;
  const season = burrowArtFor('backgrounds', { autumn: 1, spring: 2, summer: 3, winter: 4 }[environment.season])!;
  const backgroundLayout=homeBackgroundLayout();
  const rimSource=environment.period==='night'?season.nightSource??season.source:season.source;
  const box = (x: number, y: number, w: number, h: number) => ({ position: 'absolute' as const, left: x * scale, top: y * scale, width: w * scale, height: h * scale });
  const hotspot = (label: string, slot: string, x: number, y: number, w: number, h: number) =>
    <Pressable key={slot} accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={pull.guard(() => slotAction(slot))} style={box(x, y, w, h)} />;

  const artwork=useMemo(()=>{
    const placed=art.map(item=>{
      if (item.key === 'flowers') {
        const arrangement = flowerArrangementFor(slots);
        return {interactive:true,element:<FlowerArrangementArtwork key={item.key} arrangement={arrangement}
          style={anchoredBox(arrangement.vase,item,scale)}/>};
      }
      const asset=burrowArtForItem(slots[item.slot],item.category);
      const element=asset&&item.category==='windows'?<WindowArtwork key={item.key} asset={asset}
        landscape={HOME_WINDOW_LANDSCAPES[environment.season][environment.period]} style={anchoredBox(asset,item,scale)}/>
        :asset&&<Image key={item.key} source={asset.source} contentFit="fill" style={anchoredBox(asset,item,scale)} pointerEvents="none"/>;
      return{interactive:GUIDE_SLOTS.has(item.slot),element};
    });
    return{background:<>
      <Image source={wallpaper.source} contentFit="fill" pointerEvents="none"
        style={box(HOME_WALLPAPER_LAYOUT.x,HOME_WALLPAPER_LAYOUT.y,HOME_WALLPAPER_LAYOUT.width,HOME_WALLPAPER_LAYOUT.height)} />
      {/* Keep the old 900x2000 sheet's floor anchor, rim gap and top crop.
          Both periods occupy ONE source canvas; furniture is never repositioned. */}
      {/* These boxes already have the source aspect ratios. Native pixel-grid
          rounding can change that ratio by <1px: contain would letterbox the
          sides. Fill the SAME boxes, without overscan or geometry changes. */}
      <Image source={HOME_BACKGROUND_FLOOR.source} contentFit="fill" pointerEvents="none" testID="home-background-floor"
        style={box(backgroundLayout.floor.x,backgroundLayout.floor.y,backgroundLayout.floor.width,backgroundLayout.floor.height)}/>
      <Image source={rimSource} contentFit="fill" pointerEvents="none" testID="home-background-rim" accessibilityLabel={`${environment.season} ${environment.period??'day'} landscape`}
        style={box(backgroundLayout.rim.x,backgroundLayout.rim.y,backgroundLayout.rim.width,backgroundLayout.rim.height)}/>
      {placed.filter(item=>!item.interactive).map(item=>item.element)}
    </>,interactiveStart:<>
      {(() => {
        const {x,bottom,width}=HOME_EMOTION_JAR,height=width*228/236;
        const style=box(x,bottom-height,width,height);
        const jar=<RoomEmotionJar owner={ownerId} width={width*scale} preview={previewOnly}/>;
        return previewOnly?<View pointerEvents="none" style={style}>{jar}</View>:<Pressable accessibilityRole="button"
          accessibilityLabel="Open Moods" disabled={busy} onPress={pull.guard(()=>slotAction('emotion_jar'))} style={style}>{jar}</Pressable>;
      })()}
      {placed.filter(item=>item.interactive).map(item=>item.element)}
    </>,interactive:<>
      {!previewOnly&&!partnerRoom&&surpriseWindowScope!==undefined&&(() => {
        const asset=burrowArtForItem(slots.window,'windows');
        const placement=art.find(item=>item.slot==='window');
        if(!asset||!placement)return null;
        const placed=anchoredBox(asset,placement,scale);
        const [left,top,right,bottom]=asset.bounds;
        const ratio=placed.width/asset.width;
        return <SurpriseWindowHitTarget scope={surpriseWindowScope} disabled={busy} onPress={pull.guard(()=>slotAction('window'))}
          center={{x:(WINDOW_MULLION_CENTER.x-left)*ratio,y:(WINDOW_MULLION_CENTER.y-top)*ratio}}
          style={{position:'absolute',left:placed.left+left*ratio,top:placed.top+top*ratio,width:(right-left)*ratio,height:(bottom-top)*ratio}}/>;
      })()}
      {/* User photos are private and never embedded in the bundled reference art. */}
      {(() => { const asset = burrowArtForItem(slots.frame, 'frames');
        return asset && <View pointerEvents="none" style={anchoredBox(asset, HOME_FRAME_PLACEMENT, scale)}>
          <Image source={asset.source} contentFit="fill" style={styles.fill} />
          {/* Cover the blue artwork's antialiased edge in scaled decoration previews. */}
          <View style={[styles.framePhoto, framePhotoRect(asset, previewOnly && !frame ? 3 : 0)]}>{frame ? <RoomPhoto photo={frame} room /> : <RoomPhotoPlaceholder kind="frame" />}</View>
        </View>; })()}
      {dollArt&&(previewOnly?<DollPhotoPreview asset={dollArt} photo={doll} room style={anchoredBox(dollArt,dollPlacement,scale)}/>
      :partnerName!==undefined?<DollPhotoPreview asset={dollArt} photo={doll} room style={anchoredBox(dollArt,dollPlacement,scale)}
        disabled={busy} onEditPhoto={canEditToy?pull.guard(toyPhotoAction):undefined} label={`Change ${partnerName}'s plushie photo`}/>:<Pressable
        accessibilityRole="button" accessibilityLabel="Open Plushie" disabled={busy}
        onPress={pull.guard(toyAction)} style={anchoredBox(dollArt,dollPlacement,scale)}>
        {/* Home is only an entry point: no pan responder, press deformation,
            hearts, haptics or interaction task receipt before opening Toy. */}
        <DollPhotoPreview asset={dollArt} photo={doll} room style={styles.fill} />
      </Pressable>)}
      <HomeLoveLetter scale={scale} count={!previewOnly&&!partnerRoom?updates?.letter??0:0}/>

      {previewInteractive&&art.map(item=>{
        const asset=burrowArtForItem(slots[item.slot],item.category);
        if(!asset)return null;
        const [left,top,right,bottom]=asset.bounds;
        const placed=anchoredBox(asset,item,scale);
        return <Pressable key={`select-${item.slot}`} accessibilityRole="button" accessibilityLabel={`Select ${item.category.replaceAll('_',' ')}`}
          onPress={pull.guard(()=>slotAction(item.slot))} style={{position:'absolute',left:placed.left+left*placed.width/asset.width,
            top:placed.top+top*placed.height/asset.height,width:(right-left)*placed.width/asset.width,
            height:(bottom-top)*placed.height/asset.height}}/>;
      })}
      {previewInteractive&&<>
        {hotspot('Select photo frames', 'frame', 635, 755, 125, 190)}
        {dollArt&&<Pressable accessibilityRole="button" accessibilityLabel="Select plushies" onPress={pull.guard(()=>slotAction('couple_doll'))} style={anchoredBox(dollArt,dollPlacement,scale)}/>}
        {hotspot('Select outfits', 'outfit', 125, 1158, 205, 255)}
      </>}

      {!previewOnly&&<>{(!partnerRoom||!away)&&hotspot(away ? 'Open adventure' : 'Feed bunny', 'bunny', 125, 1158, 205, 255)}
      {hotspot(partnerRoom ? "Fertilize your partner’s flower." : 'Water flowers', 'vase', 610, 1118, 140, 190)}
      {!partnerRoom && hotspot('Choose a collected adventure gift', 'shelf_decor', 565, 580, 120, 140)}
      {!partnerRoom&&<>{hotspot('Open room photo', 'frame', 635, 760, 125, 205)}
      {hotspot('Choose music', 'music_player', 670, 600, 125, 135)}
      <Pressable accessibilityRole="button" accessibilityLabel="Love letters" accessibilityHint={`${updates?.letter??0} unread notes`} onPress={pull.guard(letterAction)} style={box(550, 1245, 85, 65)} />
      <Pressable accessibilityRole="button" accessibilityLabel="Visit your partner’s room" onPress={pull.guard(burrowsAction)} style={box(755, 915, 145, 365)} />
      </>}</>}
    </>};},[scale,slots,photos,ownerId,bunnyAway,busy,previewOnly,previewInteractive,partnerName,canEditToy,dollArt,
      environment.season,environment.period,updates?.letter,surpriseWindowScope,pull.guard,slotAction,toyAction,toyPhotoAction,letterAction,burrowsAction]);

  // Pause only the same bunny's clock, not the static/dynamic renderer or its
  // resources. A guide toggle must not rebuild all the other room art nodes.
  const bunny=useMemo(()=><View pointerEvents="none" accessibilityElementsHidden={bunnyAway} importantForAccessibility={bunnyAway?'no-hide-descendants':'auto'}
    style={[homeBunnyBox(scale),{opacity:bunnyAway?0:1}]}>
    <OutfitBunny outfit={slots.outfit} ownerId={ownerId} width={homeBunnyBox(scale).width} height={homeBunnyBox(scale).height}
      animated={!previewOnly} staticComposite={previewOnly} active={!bunnyAway&&!guiding}/>
  </View>,[scale,slots.outfit,ownerId,bunnyAway,previewOnly,guiding]);

  return <GestureDetector gesture={pull.gesture}><View collapsable={false} style={styles.root} onLayout={initialSize ? undefined : event => {
    const { width, height } = event.nativeEvent.layout;
    setLayout(previous => previous.width === width && previous.height === height ? previous : { width, height });
  }}>
    {!previewOnly&&<StatusBar hidden />}
    {!previewOnly&&<><Image source={wallpaper.source} contentFit="cover" contentPosition="top"
      pointerEvents="none" style={styles.backgroundFill} /><View pointerEvents="none" style={styles.backgroundMask} /></>}
    <Animated.View testID="home-pull-room" pointerEvents="none" style={[styles.canvas, { left: artLeft, width: artWidth, height: DESIGN_HEIGHT * scale, bottom: previewOnly ? -previewBottomCrop * scale : -tabBarHeight },pull.animatedStyle]}>{artwork.background}</Animated.View>
    {/* The SAME nodes stay mounted in one foreground canvas. Only z-order
        changes for the guide: no second room, images, decoder or bunny. */}
    <Animated.View testID="home-pull-items" pointerEvents={guiding?'none':'box-none'} accessibilityElementsHidden={guiding} importantForAccessibility={guiding?'no-hide-descendants':'auto'} style={[styles.canvas, { left: artLeft, width: artWidth, height: DESIGN_HEIGHT * scale, bottom: previewOnly ? -previewBottomCrop * scale : -tabBarHeight },pull.animatedStyle,guiding&&styles.guideItems]}>{artwork.interactiveStart}{bunny}{artwork.interactive}{plushieBadge}</Animated.View>

    {/* Header controls are screen-anchored, so safe-area spacing must not use
        the artwork's crop/scale alone. Leave breathing room below the notch. */}
    {!previewOnly&&!partnerRoom&&<><View accessibilityElementsHidden={guiding} importantForAccessibility={guiding?'no-hide-descendants':'auto'} style={[styles.header, { top: insets.top + 16, paddingHorizontal: 38 * scale }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Open menu" onPress={pull.guard(onMenu)} style={[styles.menu, { width: 82 * scale, height: 74 * scale }]}>
        <View style={{ gap: 3 * scale }}>{[0, 1, 2].map(index => <View key={index} style={[styles.menuBar, { width: 77 * scale, height: 16 * scale, borderWidth: 4 * scale }]} />)}</View>
      </Pressable>
      <CoinWallet balance={balance} fontSize={36*scale} onPress={pull.guard(onCarrots)}
        onAnchor={anchor=>onWalletAnchor?.({...anchor,coinSize:60*scale,fontSize:36*scale,gap:7.92*scale,paddingLeft:10.08*scale,paddingRight:10.08*scale})}/>
    </View>

    <View pointerEvents="box-none" accessibilityElementsHidden={guiding} importantForAccessibility={guiding?'no-hide-descendants':'auto'} style={[styles.actions, { bottom: 101 * scale - actionHitSlop, paddingVertical: actionHitSlop, paddingHorizontal: 90 * scale, gap: 105 * scale }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Affection" onPress={pull.guard(onAffection)}
        hitSlop={actionHitSlop} style={({pressed})=>[styles.action,actionSize,pressed&&styles.actionPressed]}>
        <Image source={BURROW_QUEST_ICONS.send_affection} contentFit="contain" accessible={false} style={actionIcon}/>
        <Text style={[styles.actionText, { fontSize: actionFontSize }]}>Affection</Text>
        <UpdateBadge count={updates?.affection ?? 0} size={tabUpdateBadgeSize(layout.width)} style={{right:8,top:8}} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Recap" onPress={pull.guard(onAdventure)}
        hitSlop={actionHitSlop} style={({pressed})=>[styles.action,actionSize,pressed&&styles.actionPressed]}>
        <Image source={BURROW_QUEST_ICONS.write_adventure_record} contentFit="contain" accessible={false} style={actionIcon}/>
        <Text style={[styles.actionText, { fontSize: actionFontSize, color: '#704038' }]}>Recap</Text>
        <UpdateBadge count={updates?.adventure ?? 0} dot style={{right:10,top:10}} />
      </Pressable>
    </View></>}
    {guiding&&<>
      <Pressable accessibilityRole="button" accessibilityLabel="Explore Your Room. Tap things around your room to play, care, send love and more." style={styles.guideScrim} onPress={onDismissRoomGuide}/>
      <View pointerEvents="none" style={[styles.guideCopy,layout.height<600&&{gap:8,bottom:12,paddingVertical:14,paddingHorizontal:16}]}>
        <Text style={[styles.guideTitle,layout.height<600&&{fontSize:24,lineHeight:29}]}>Explore Your Room</Text>
        <Text style={[styles.guideBody,layout.height<600&&{fontSize:14,lineHeight:20}]}>Tap things around your room to play, care, send love and more.</Text>
      </View>
    </>}
    {partnerRoom&&<>
      <View pointerEvents="box-none" style={[styles.header,{top:Math.max(insets.top+8,64*scale),paddingHorizontal:Math.max(18,40*scale)}]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Leave partner’s room" onPress={pull.guard(partnerRoom.onBack)} style={styles.partnerBack}><BackIcon color="#864B2A"/></Pressable>
        <View style={styles.partnerName}><Text numberOfLines={1} style={styles.partnerNameText}>{partnerRoom.name}’s Room</Text></View>
      </View>
      {partnerRoom.onTouch&&<Pressable accessibilityRole="button" accessibilityLabel="Open partner touches" onPress={partnerRoom.onTouch} style={{position:'absolute',top:insets.top+72,right:22,padding:10,backgroundColor:'#FFF9EF',borderRadius:26}}><Text style={{fontSize:26}}>❤️‍🔥</Text>{partnerRoom.touchIndicator}</Pressable>}
      <View style={[styles.partnerFooter,{paddingBottom:Math.max(16,insets.bottom),paddingHorizontal:Math.max(18,64*scale)}]}>
        <Text numberOfLines={2} style={styles.partnerPrompt}>Make {partnerRoom.name}’s day with a gift.</Text>
        <View style={styles.partnerButtons}>
          <Pressable accessibilityRole="button" accessibilityLabel="Gift Furniture" disabled={busy} onPress={pull.guard(partnerRoom.onGift)} style={[styles.partnerGift,busy&&{opacity:.55}]}><Text style={styles.partnerGiftText}>Gift Furniture</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Gift Surprise" disabled={busy} onPress={pull.guard(partnerRoom.onSurprise)} style={[styles.partnerGift,styles.partnerSurprise,busy&&{opacity:.55}]}><Text style={[styles.partnerGiftText,{color:'#FFF9EF'}]}>Gift Surprise</Text></Pressable>
        </View>
      </View>
    </>}
  </View></GestureDetector>;
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', overflow: 'hidden', backgroundColor: '#B75833' },
  backgroundFill: { ...StyleSheet.absoluteFillObject },
  backgroundMask: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(37, 20, 13, 0.35)' },
  canvas: { position: 'absolute' },
  fill: { width: '100%', height: '100%' },
  guideItems:{zIndex:31},
  guideScrim:{...StyleSheet.absoluteFillObject,zIndex:30,backgroundColor:'rgba(0,0,0,0.8)'},
  guideCopy:{position:'absolute',left:'8%',right:'8%',bottom:12,zIndex:32,alignItems:'center',gap:12,
    backgroundColor:'#FFF8EE',borderRadius:18,paddingHorizontal:20,paddingVertical:22},
  guideTitle:{color:'#4C341B',fontSize:26,lineHeight:32,fontWeight:'800',textAlign:'center'},
  guideBody:{color:'#4C341B',fontSize:16,lineHeight:23,textAlign:'center'},
  header: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  menu: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  menuBar: { width: 37, height: 9, borderRadius: 8, borderWidth: 2, borderColor: '#FFF9F2', backgroundColor: '#281B16' },
  actions: { position: 'absolute', left: 0, right: 0, flexDirection: 'row' },
  action: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFF2DC', shadowColor: '#D8872C', shadowOpacity: 1, shadowRadius: 0, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  actionPressed: { backgroundColor: '#F3DFBF', transform: [{ translateY: 3 }, { scale: 0.98 }], shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, elevation: 0 },
  actionText: { color: '#583418', fontSize: 13, fontWeight: '700' },
  framePhoto: { position: 'absolute', overflow: 'hidden' },
  dollPhoto: { position: 'absolute', overflow: 'hidden' },
  partnerBack:{width:46,height:46,borderRadius:23,backgroundColor:'#FFFFFF',alignItems:'center',justifyContent:'center'},
  partnerName:{maxWidth:'72%',backgroundColor:'#FFF9EF',borderRadius:13,paddingHorizontal:23,paddingVertical:13,shadowColor:'#D8872C',shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:2}},
  partnerNameText:{fontSize:18,fontWeight:'800',color:'#60331F'},
  partnerFooter:{position:'absolute',left:0,right:0,bottom:0,backgroundColor:'#FFF3DB',paddingTop:15,gap:15},
  partnerPrompt:{fontSize:15,fontWeight:'700',color:'#25180F',textAlign:'center'},partnerButtons:{flexDirection:'row',gap:20},
  partnerGift:{flex:1,minHeight:55,borderRadius:20,backgroundColor:'#FFC344',alignItems:'center',justifyContent:'center',paddingHorizontal:8},
  partnerSurprise:{backgroundColor:'#63321C'},partnerGiftText:{fontSize:16,fontWeight:'800',color:'#231709'},
});
