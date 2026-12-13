import { WallpaperRoll } from './wallpaper-roll';
import { PlushieThumbnail } from './plushie-thumbnail';
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, FlatList, Image as NativeImage, Platform, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Alert, Pressable } from '@/components/ui/feedback-pressable';
import {useAppViewport as useWindowDimensions} from '@/lib/app-viewport';
import { Image } from './burrow-image';
import { CoinLabel } from './coin-ui';
import {CoinWallet} from './coin-wallet';
import { router, type Href } from 'expo-router';
import { dismissToRetainedTab } from '@/lib/retained-tab-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BURROW_SHOP_CATEGORIES, burrowShopCategoryName } from '@/lib/burrow-shop-categories';
import type { MajorUpdateBootstrap, MajorUpdateCatalogItem } from '@/lib/app-major-update-api';
import { burrowClock, enqueueBurrowRoomEdit, enqueueBurrowPlushie, enqueueBurrowPurchase, getBurrowSnapshot, refreshBurrow } from '@/lib/burrow-store';
import { prepareHomeArt } from '@/lib/home-art-preparation';
import { withRoomDesign, isCurrentRoomItem } from '@/lib/room-edit-design';
import { showInsufficientCoins } from '@/lib/insufficient-coins';
import { useCoinPurchaseConfirmation } from '@/lib/use-coin-purchase-confirmation';
import { homeDesignKey, waitForHomeDesignCommit } from '@/lib/home-design-handoff';
import { roomSlots } from '@/lib/burrow-presentation';
import { limitedShopClock } from '@/lib/limited-shop-clock';
import { compareShopOffers } from '@/lib/shop-offer-order';
import { decorationOptions } from '@/lib/burrow-collection-options';
import { BURROW_BACKGROUNDS, burrowArtForItem } from '@/lib/burrow-art-assets';
import { FRAME_ART_REFERENCE_BOUNDS } from '@/lib/room-photo-crop';
import { BURROW_SHOP_ICONS } from '@/lib/burrow-shop-icons';
import { BackIcon, BurrowBackButton } from './burrow-back-button';
import { HomeArtPreview } from './home-art-preview';
import { ShopCategoryIcon } from './shop-category-icon';
import { shopPageIndex, shopInitialRows, shopRetainedCategories } from '@/lib/burrow-shop-paging';
import { LEFT_EDGE_BACK_WIDTH } from '@/lib/page-edge-gesture';
import { createShopThumbnailWarmer,shopThumbnailSize } from '@/lib/burrow-shop-thumbnails';
import { afterUiSettles } from '@/lib/ui-idle';
import { ShopItemPrice } from './shop-item-price';
import { SeasonalWindowArtwork } from './window-artwork';
import { ShopGiftInbox } from './shop-gift-inbox';
import {shopGiftAvailability,shopGiftButtonLabel} from '@/lib/shop-gift-availability';
import {useIsFocused} from '@react-navigation/native';
import {useBunnyVariant} from '@/lib/bunny-identity';
import {createDecorationPreviewWarmer,decorationPreviewNeighbours} from '@/lib/decoration-preview-preparation';

const cream = '#FFF9EF';
const brown = '#4A281E';
const rust = '#C9552C';
const categories = BURROW_SHOP_CATEGORIES;
const legacyCategories = categories.filter(category => category !== 'flower_vases');
type Category = typeof categories[number] | 'limited';
type ShopEvent = NonNullable<MajorUpdateBootstrap['limitedShopEvents']>[number];
const regularCategory=(value:string)=>categories.includes(value as typeof categories[number]);
function limitedShopNow(data:MajorUpdateBootstrap){
  const snapshot=data.limitedShopEvents?.length?getBurrowSnapshot():undefined;
  return snapshot?.data && snapshot.data.profile.id===data.profile.id
    ? Date.parse(snapshot.data.serverNow)+Math.max(0,burrowClock()-snapshot.receivedAt)
    : Date.parse(data.serverNow);
}
function useLimitedShop(data:MajorUpdateBootstrap,focused:boolean){
  const [,tick]=useState(0);
  const events=data.limitedShopEvents;
  const now=limitedShopNow(data);
  const {event,countdown,delay}=limitedShopClock(events,now);
  useEffect(()=>{
    if(!events?.length||!focused)return;
    const timer=delay!==null?setTimeout(()=>tick(n=>n+1),Math.ceil(delay)):undefined;
    const sub=AppState.addEventListener('change',state=>{if(state==='active')tick(n=>n+1);});
    return ()=>{clearTimeout(timer);sub.remove();};
  },[events,focused,now,delay]);
  return {event,countdown};
}
type Detail = { kind: 'item'; item: MajorUpdateCatalogItem };
const categorySlot: Record<string, string> = {
  cushions: 'cushion', tables: 'table', rugs: 'rug', vases: 'vase', flower_vases: 'flower_vase', lamps: 'lamp',
  windows: 'window', cabinets: 'cabinet', shelves: 'shelf', shelf_decor: 'shelf_decor',
  music_players: 'music_player', frames: 'frame', posters: 'poster',
  couple_dolls: 'couple_doll', light_strings: 'light_string', ladders: 'ladder',
  dresser_plants: 'dresser_plant', outfits: 'outfit', wallpapers: 'wallpaper',
};
const name = burrowShopCategoryName;
const isDefaultOutfit = (item: MajorUpdateCatalogItem) => item.category === 'outfits' && !!item.metadata.starter;

const SHOP_ART_SCALE = 0.7;
const Artwork = memo(function Artwork({ ownerId, item, size, visibleSize = size * SHOP_ART_SCALE, thumbnail = false, active = true }: {
  ownerId: string; item: MajorUpdateCatalogItem; size: number; visibleSize?: number; thumbnail?: boolean; active?: boolean;
}) {
  const thumbnailSize = thumbnail ? shopThumbnailSize(item, visibleSize) : undefined;
  const centered = (content:React.ReactNode) => <View style={{width:size,height:size,alignItems:'center',justifyContent:'center'}}>{content}</View>;
  if (isDefaultOutfit(item)) {
    const diameter = visibleSize * .72, stroke = diameter * .12;
    return <View testID="default-outfit-icon" pointerEvents="none" style={{width:size,height:size,alignItems:'center',justifyContent:'center'}}>
      <View style={{width:diameter,height:diameter,borderRadius:diameter/2,borderWidth:stroke,borderColor:brown}}/>
      <View style={{position:'absolute',left:(size-diameter*.88)/2,top:(size-stroke)/2,width:diameter*.88,height:stroke,backgroundColor:brown,transform:[{rotate:'-45deg'}]}}/>
    </View>;
  }
  const asset = burrowArtForItem(item);
  if(asset===null||!asset&&item.status==='retired')return <View style={{width:size,height:size}}/>;
  if (!asset) return <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <NativeImage source={BURROW_SHOP_ICONS[item.category as keyof typeof BURROW_SHOP_ICONS] ?? BURROW_SHOP_ICONS.outfits}
      resizeMode="contain" style={{ width: visibleSize * .55, height: visibleSize * .55 }} />
  </View>;
  if (item.category === 'wallpapers') return centered(<WallpaperRoll asset={asset} size={visibleSize} thumbnailSize={thumbnailSize}/>);
  if (item.category === 'couple_dolls') return centered(<PlushieThumbnail ownerId={ownerId} asset={asset}
    toyId={item.stable_id} size={visibleSize} thumbnailSize={thumbnailSize} active={active}/>);
  if (item.category === 'dresser_plants' || item.tags.includes('adventure_v2_gift')) return centered(
    <Image thumbnailSize={thumbnailSize} source={asset.source} contentFit="contain" style={{width:visibleSize,height:visibleSize}}/>);
  const [left, top, right, bottom] = item.category === 'frames' ? FRAME_ART_REFERENCE_BOUNDS : asset.bounds;
  const ratio = Math.min(visibleSize / (right - left), visibleSize / (bottom - top));
  const imageStyle = { position: 'absolute' as const,
    left: (size - (right - left) * ratio) / 2 - left * ratio,
    top: (size - (bottom - top) * ratio) / 2 - top * ratio,
    width: asset.width * ratio, height: asset.height * ratio };
  return <View style={{ width: size, height: size, overflow: 'hidden' }}>
    {item.category === 'windows' ? <SeasonalWindowArtwork asset={asset} style={imageStyle}/>
      : <Image thumbnailSize={thumbnailSize} source={asset.source} contentFit="fill" style={imageStyle}/>}
  </View>;
});

function Button({ label, onPress, outline = false, disabled = false }: {
  label: string; onPress: () => void; outline?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, outline && styles.outlineButton, (pressed || disabled) && { opacity: .55 }]}>
    <CoinLabel style={[styles.buttonText, outline && styles.outlineButtonText]}>{label}</CoinLabel>
  </Pressable>;
}

export const CategoryRail = memo(function CategoryRail({ selected, onChange, categoryList = categories }: {
  selected: Category; onChange: (category: Category) => void; categoryList?: readonly Category[];
}) {
  const ref = useRef<ScrollView>(null);
  const { width } = useWindowDimensions();
  const viewport = useRef(width);
  const browsing = useRef(false);
  const lastTarget = useRef<number | null>(null);
  const selectedRef = useRef(selected); selectedRef.current = selected;
  const centerSelected = useCallback(() => {
    if (browsing.current) return;
    const index = categoryList.indexOf(selectedRef.current);
    // Include the leading inset and clamp to the real scrollable range. Never
    // let automatic centering fight a finger browsing the category rail.
    const x = Math.min(Math.max(0, categoryList.length * 62 + 18 - viewport.current),
      Math.max(0, 9 + index * 62 + 31 - viewport.current / 2));
    if (index >= 0 && lastTarget.current !== x) {
      lastTarget.current = x; ref.current?.scrollTo({ x, animated: true });
    }
  }, [categoryList]);
  useEffect(() => {
    centerSelected();
  }, [selected, centerSelected]);
  return <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} style={styles.rail}
    onLayout={event => { viewport.current = event.nativeEvent.layout.width; centerSelected(); }}
    onScrollBeginDrag={() => { browsing.current = true; lastTarget.current = null; }}
    onScrollEndDrag={event => { if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < .01) browsing.current = false; }}
    onMomentumScrollEnd={() => { browsing.current = false; }}
    bounces={false} overScrollMode="never" directionalLockEnabled nestedScrollEnabled contentContainerStyle={styles.railItems}>
    {categoryList.map(cat => <Pressable key={cat} accessibilityRole="button"
      accessibilityLabel={cat==='limited'?'Limited shop':name(cat)} accessibilityState={{ selected: selected === cat }}
      onPress={() => { browsing.current = false; onChange(cat); }} style={[styles.railItem, selected === cat && styles.railSelected]}>
       {cat==='limited'?<Text style={{fontSize:32,lineHeight:38,color:'#FFC744'}}>★</Text>:<ShopCategoryIcon category={cat} selected={selected === cat} />}
    </Pressable>)}
  </ScrollView>;
});

type ProductPageProps = {
  ownerId: string;
  event?:ShopEvent;countdown?:string;category: Category; items: MajorUpdateCatalogItem[]; width: number;active?:boolean;
  owned: ReadonlySet<string>; mine: ReadonlySet<string>; partnerOwned: ReadonlySet<string>;
  giftMode: boolean; hasPlus: boolean; partnerName: string; onOpen: (next: Detail) => void;
};
const ShopProductCard=memo(function ShopProductCard({ownerId,item,column,artSize,owned,hasPlus,onOpen,active}:{
  ownerId:string;item:MajorUpdateCatalogItem;column:number;artSize:number;owned:boolean;hasPlus:boolean;onOpen:(next:Detail)=>void;active:boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`Preview ${item.title}`}
    onPress={()=>onOpen({kind:'item',item})} style={[styles.product,{width:column,marginBottom:12}]}>
    <Artwork ownerId={ownerId} item={item} size={column-12} visibleSize={artSize} thumbnail active={active}/><Text numberOfLines={2} style={styles.productTitle}>{item.title}</Text>
    <View style={styles.productOffer}><ShopItemPrice item={item} hasPlus={hasPlus} owned={owned} shopBadge={item.stable_id.startsWith('limited:') ? 'compact' : 'standard'}
      fontSize={Math.min(16,Math.max(13,column/7.4))}/></View>
  </Pressable>;
});
const ShopProductPage = memo(function ShopProductPage({ ownerId,event,countdown,category, items, width, owned, mine, partnerOwned, giftMode, hasPlus, partnerName, onOpen,active=true }: ProductPageProps) {
  const column=(width-56)/3,viewport=useWindowDimensions();
  const artSize = useCallback((item:MajorUpdateCatalogItem)=>{
    const scale = item.category === 'vases' ? 0.8 : item.category === 'flower_vases' ? 0.7 : 1;
    return (column - 12) * SHOP_ART_SCALE * scale;
  },[column]);
  const [height,setHeight]=useState(Math.max(160,viewport.height-260));
  const rows=shopInitialRows(width,height,giftMode);
  const warmer=useMemo(()=>createShopThumbnailWarmer(true),[]);
  useEffect(()=>{
    const cancel=afterUiSettles(()=>warmer.warm(items.slice(0,rows*3),artSize));
    return()=>{cancel();warmer.cancel();};
  },[active,items,artSize,rows,warmer]);
  const renderItem=useCallback(({item}:{item:MajorUpdateCatalogItem})=><ShopProductCard ownerId={ownerId} item={item} column={column} artSize={artSize(item)}
    owned={(giftMode?partnerOwned:(item.category==='outfits'?mine:owned)).has(item.stable_id)}
    hasPlus={hasPlus} onOpen={onOpen} active={active}/>,[ownerId,column,artSize,giftMode,partnerOwned,mine,owned,hasPlus,onOpen,active]);
  const limitedRows=useMemo(()=>{
    if(category!=='limited')return [];
    const result:{heading?:string;products:MajorUpdateCatalogItem[]}[]=[];
    let previous:unknown;
    for(const item of items){
      const group=item.metadata.limitedGroup;
      const row=result.at(-1);
      if(!row||row.products.length===3||group!==previous){
        result.push({heading:group!==previous&&typeof group==='string'?group:undefined,products:[item]});
      }else row.products.push(item);
      previous=group;
    }
    return result;
  },[category,items]);
  const holidayBanner=category==='limited'&&(event?.id==='holiday-2026'||event?.id==='qa350-noon-starting')
    ? (require('@/lib/limited-shop-bundles/holiday-2026') as typeof import('@/lib/limited-shop-bundles/holiday-2026')).holidayShopBanner
    : undefined;
  const header=<>
    {category==='limited'&&event?<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:15}}>
      <Text style={[styles.sectionTitle,{flexShrink:1}]}>{event.title}</Text><Text style={{color:brown}}>Ends in {countdown}</Text>
    </View>:<Text style={[styles.sectionTitle,!giftMode&&styles.sectionTitleAlone]}>{name(category)}</Text>}
    {giftMode&&<Text style={styles.subtitle}>{`Choosing a gift for ${partnerName}.`}</Text>}
  </>;
  return <View style={{width,height:'100%'}} onLayout={event=>{
    const next=Math.round(event.nativeEvent.layout.height);if(next>0)setHeight(old=>old===next?old:next);
  }}>
    {category==='limited'?<FlatList style={styles.list} data={limitedRows} nestedScrollEnabled directionalLockEnabled
      bounces={false} overScrollMode="never" removeClippedSubviews={false}
      keyExtractor={row=>row.products[0].stable_id} initialNumToRender={rows} maxToRenderPerBatch={1}
      updateCellsBatchingPeriod={32} windowSize={active?3:1}
      contentContainerStyle={{paddingBottom:30}}
      ListHeaderComponent={<>
        {holidayBanner?<Image source={holidayBanner} contentFit="contain" style={{width:'100%',aspectRatio:3}}
          accessible={active} accessibilityElementsHidden={!active} importantForAccessibility={active?'yes':'no-hide-descendants'}
          accessibilityLabel="Christmas time! Deck out your burrow with festive decor." testID="holiday-limited-banner"/>:null}
        <View style={{paddingTop:18,paddingHorizontal:18}}>{header}</View>
      </>}
      renderItem={({item:row})=><View style={{paddingHorizontal:18}}>
        {row.heading?<Text accessibilityRole="header" style={{fontSize:18,fontWeight:'800',color:brown,marginTop:6,marginBottom:12}}>{row.heading}</Text>:null}
        <View style={{flexDirection:'row',gap:8}}>
          {row.products.map(item=><Fragment key={item.stable_id}>{renderItem({item})}</Fragment>)}
        </View>
      </View>}/>:<FlatList style={styles.list} data={items} numColumns={3} nestedScrollEnabled directionalLockEnabled
      bounces={false} overScrollMode="never" removeClippedSubviews={false}
      keyExtractor={item=>item.stable_id} initialNumToRender={rows} maxToRenderPerBatch={1}
      updateCellsBatchingPeriod={32} windowSize={active?3:1}
      columnWrapperStyle={{gap:8}} contentContainerStyle={{padding:18,paddingBottom:30}}
      ListHeaderComponent={header}
      renderItem={renderItem}
      ListEmptyComponent={<Text style={styles.empty}>More designs are coming soon.</Text>}/>}
  </View>;
});

/** Keep the reserved edge OUT of both native scroll views' hit-test ancestry.
 * Waiting for JS onScrollBeginDrag is too late: the pager can already move
 * while its retained-tab/native-stack parent recognizes the back gesture.
 * This transparent sibling leaves taps/scrolling outside the edge unchanged. */
export function ShopCategoryBrowser({children}:{children:import('react').ReactNode}){
  return <View style={styles.categoryBrowser}>
    {children}
    <View testID="shop-edge-back-guard" collapsable={false} pointerEvents="auto" accessible={false}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{position:'absolute',left:0,top:0,bottom:0,width:LEFT_EDGE_BACK_WIDTH,zIndex:2}}/>
  </View>;
}

/** Keep lightweight native page shells so a tab jump never lands in a virtual
 * spacer. Recent grids stay mounted (six max); neighbours prepare at idle.
 * Catalogue data stays in the shared
 * catalogue and artwork in the shared native cache, not a second Shop cache. */
export function ShopCategoryPager({ selected, selectionRevision = 0, onChange, pages, width, categoryList = categories, active = true, ...pageProps }: Omit<ProductPageProps,'category'|'items'> & {
  selected: Category; selectionRevision?: number; onChange: (category: Category) => void; pages: Record<string, MajorUpdateCatalogItem[]>; categoryList?: readonly Category[];
}) {
  const [retained,setRetained]=useState<Category[]>([selected]);
  const mounted=shopRetainedCategories(retained,selected);
  useEffect(()=>{
    let cancel:(()=>void)|undefined,stopped=false;
    const neighbours=[categoryList[categoryList.indexOf(selected)-1],categoryList[categoryList.indexOf(selected)+1]].filter(Boolean);
    const next=(index:number)=>{cancel=afterUiSettles(()=>{
      if(stopped)return;
      setRetained(previous=>shopRetainedCategories(previous,selected,neighbours[index]));
      if(index+1<neighbours.length)next(index+1);
    });};
    next(0);return()=>{stopped=true;cancel?.();};
  },[selected,categoryList]);
  const ref = useRef<ScrollView>(null);
  const initialIndex = useRef(Math.max(0,categoryList.indexOf(selected))).current;
  const offset = useRef(initialIndex*width);
  const pageWidth = useRef(width);
  const selectedRef = useRef(selected); selectedRef.current = selected;
  const motion = useRef<'idle' | 'programmatic' | 'dragging' | 'settling'>('idle');
  const target = useRef(initialIndex * width);
  const instantJump = useRef(false);
  const latestEvent = useRef(0);
  const readEvent = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Native events queued before a newer gesture/scroll must not take ownership.
    if (event.timeStamp && event.timeStamp < latestEvent.current) return null;
    if (event.timeStamp) latestEvent.current = event.timeStamp;
    return event.nativeEvent.contentOffset.x;
  }, []);
  const commit = useCallback((x: number) => {
    offset.current = x; motion.current = 'idle';
    const next = categoryList[shopPageIndex(x, pageWidth.current, categoryList.length)];
    if (next !== selectedRef.current) onChange(next);
  }, [onChange, categoryList]);
  useLayoutEffect(()=>{
    const nextIndex=Math.max(0,categoryList.indexOf(selected)),next=nextIndex*width;
    const previousIndex=shopPageIndex(offset.current,pageWidth.current,categoryList.length);
    const resized=pageWidth.current!==width; pageWidth.current=width;
    if(resized||Math.abs(offset.current-next)>1||motion.current!=='idle') {
      motion.current='programmatic'; target.current=next;
      // A tab tap is a destination, not a request to tour intermediate pages.
      // Adjacent taps retain the short slide; long jumps and resize are direct.
      const animated=!resized&&Math.abs(previousIndex-nextIndex)===1;
      instantJump.current=!animated;
      ref.current?.scrollTo({x:next,animated});
      if(!animated)offset.current=next;
    }
  },[selected,width,selectionRevision,categoryList]);
  return <ScrollView ref={ref} style={styles.list} horizontal pagingEnabled
    contentContainerStyle={{height:'100%'}} contentOffset={{x:initialIndex*width,y:0}}
    removeClippedSubviews={false}
    bounces={false} overScrollMode="never" directionalLockEnabled nestedScrollEnabled
    showsHorizontalScrollIndicator={false} decelerationRate="fast"
    scrollEventThrottle={16}
    onScroll={event=>{
      const x=readEvent(event);
      if(x!==null&&(!instantJump.current||Math.abs(x-target.current)<1))offset.current=x;
    }}
    onScrollBeginDrag={event=>{
      const x=readEvent(event); if(x===null)return;
      instantJump.current=false;offset.current=x; motion.current='dragging';
    }}
    onScrollEndDrag={event=>{
      const x=readEvent(event); if(x===null||motion.current!=='dragging')return;
      offset.current=x; motion.current='settling';
      const destination=event.nativeEvent.targetContentOffset?.x??x;
      // A stationary release at a page boundary need not emit momentum events.
      if(Math.abs(event.nativeEvent.velocity?.x??0)<.01&&Math.abs(destination-x)<1&&
        Math.abs(x-shopPageIndex(x,width,categoryList.length)*width)<1)commit(x);
    }}
    onMomentumScrollEnd={event=>{
      const x=readEvent(event); if(x===null)return;
      if(motion.current==='programmatic') {
        if(Math.abs(x-target.current)<1){offset.current=x;motion.current='idle';}
        return;
      }
      // Only a current user gesture may select a category. Animation completions
      // (including interrupted, older tab taps) never feed back into selection.
      if(motion.current==='settling'&&Math.abs(x-offset.current)<1)commit(x);
    }}
    >{categoryList.map(category=><View key={category} style={{width,height:'100%'}}>
      {mounted.includes(category)&&<ShopProductPage {...pageProps}
        active={active&&category===selected} width={width} category={category} items={pages[category]}/>}
    </View>)}</ScrollView>
}

const OPTION_WIDTH = 105, OPTION_GAP = 9, OPTION_INSET = 12;
const optionKey = (item: MajorUpdateCatalogItem) => item.stable_id;
// RN's cell contains its separator; its measured length must match the estimate,
// including when it is replaced by a virtual spacer during a fast fling.
const optionLayout = (data: ArrayLike<MajorUpdateCatalogItem> | null | undefined, index: number) => ({
  length: OPTION_WIDTH + (index < (data?.length ?? 0) - 1 ? OPTION_GAP : 0),
  offset: OPTION_INSET + index * (OPTION_WIDTH + OPTION_GAP), index });
const OptionSeparator = () => <View style={styles.optionSeparator} />;
const DecorationOption = memo(function DecorationOption({ ownerId, item, selected, owned, hasPlus, onSelect }: {
  ownerId: string; item: MajorUpdateCatalogItem; selected: boolean; owned: boolean; hasPlus: boolean;
  onSelect: (item: MajorUpdateCatalogItem) => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`Preview ${item.title}`}
    accessibilityState={{ selected }} onPress={() => onSelect(item)}
    style={[styles.optionCard, selected && styles.optionSelected]}>
    <Artwork ownerId={ownerId} item={item} size={74} thumbnail/><Text numberOfLines={1} style={styles.optionName}>{item.title.replace(/^.* · /, '')}</Text>
    <ShopItemPrice item={item} hasPlus={hasPlus} owned={owned} shopBadge="standard" fontSize={12}/>
  </Pressable>;
});

/** A category owns its native offset. Changing category remounts only this small
 * rail, not the room. Fixed metrics avoid async gap/extent estimates on flings. */
export const DecorationOptions = memo(function DecorationOptions({ ownerId, items, selectedId, selectedSlots, owned, hasPlus, onSelect, compact=false }: {
  ownerId:string; items: MajorUpdateCatalogItem[]; selectedId?: string; selectedSlots?: Record<string, MajorUpdateCatalogItem>; owned: ReadonlySet<string>; hasPlus: boolean;
  onSelect: (item: MajorUpdateCatalogItem) => void; compact?: boolean;
}) {
  const warmer = useMemo(() => createShopThumbnailWarmer(), []);
  const live = useRef(false);
  useEffect(() => {
    live.current = true; warmer.warm(items.slice(0, 12),74 * SHOP_ART_SCALE);
    return () => { live.current = false; warmer.cancel(); };
  }, [items, warmer]);
  const itemsRef = useRef(items); itemsRef.current = items;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: { index: number | null }[] }) => {
    if (!live.current) return;
    const first = viewableItems[0]?.index ?? 0;
    warmer.warm(itemsRef.current.slice(Math.max(0, first - 2), first + 12),74 * SHOP_ART_SCALE);
  }).current;
  const renderItem = useCallback(({ item }: { item: MajorUpdateCatalogItem }) => <DecorationOption ownerId={ownerId} item={item}
    selected={(selectedSlots?.[item.metadata.slot??'']?.stable_id ?? selectedId) === item.stable_id} owned={owned.has(item.stable_id)} hasPlus={hasPlus} onSelect={onSelect}/>,
  [ownerId, selectedId, selectedSlots, owned, hasPlus, onSelect]);
  return <FlatList horizontal data={items} keyExtractor={optionKey} extraData={selectedSlots??selectedId}
    style={Platform.OS==='android'||compact?styles.androidOptions:undefined}
    getItemLayout={optionLayout} ItemSeparatorComponent={OptionSeparator}
    initialNumToRender={10} maxToRenderPerBatch={6} windowSize={5} updateCellsBatchingPeriod={16}
    removeClippedSubviews={false} bounces={false} overScrollMode="never" directionalLockEnabled
    onViewableItemsChanged={onViewableItemsChanged}
    showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow} renderItem={renderItem}/>;
});

/** Android sheets and iOS Decorate take only their content height. Scroll on short windows
 * or large text, instead of reserving empty vertical space beside a small rail. */
function ShopSheetBody({children,maxHeight,gap=0,compact=false}:{children:React.ReactNode;maxHeight:number;gap?:number;compact?:boolean}) {
  return Platform.OS==='android'||compact
    ? <ScrollView style={{flexGrow:0,flexShrink:1,maxHeight}} contentContainerStyle={{gap}}
        bounces={false} showsVerticalScrollIndicator={false}>{children}</ScrollView>
    : <>{children}</>;
}

export function BurrowShop({ data, section, initialCategory, away, initialDetail, ownedOnly = false, initialItemId, collectionOwnerId, giftRecipientId, giftActorId, retainedTab = false }: {
  data: MajorUpdateBootstrap;
  section: 'shop' | 'decorate';
  initialCategory?: string;
  away: boolean;
  initialDetail?: { itemId?: string };
  ownedOnly?: boolean;
  initialItemId?: string;
  collectionOwnerId?: string;
  giftRecipientId?: string;
  giftActorId?: string;
  retainedTab?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const android=Platform.OS==='android';
  const detailRoomRef=useRef<View>(null);
  const [measuredRoomHeight,setMeasuredRoomHeight]=useState<number|null>(null);
  const measureRoom=useCallback((event:{nativeEvent:{layout:{height:number}}})=>{
    const next=event.nativeEvent.layout.height;
    if(next>0)setMeasuredRoomHeight(old=>old===next?old:next);
  },[]);
  const giftMode=!!giftRecipientId;
  const giftAllowed=giftMode&&giftActorId===data.profile.id&&giftRecipientId===data.partner?.id;
  const giftInFlight=useRef(false);
  const checkoutLock=useRef(false);
  const checkout=useCoinPurchaseConfirmation(`${data.profile.id}:${data.partner?.id??''}:${data.pairVersion??''}`);
  const viewOwnerId = giftAllowed ? giftRecipientId! : ownedOnly && data.partner && collectionOwnerId === data.partner.id ? data.partner.id : data.profile.id;
  const readOnly = viewOwnerId !== data.profile.id;
  const focused=useIsFocused(),bunnyVariant=useBunnyVariant(viewOwnerId);
  const previewWarmer=useMemo(()=>createDecorationPreviewWarmer(),[]);
  const {event,countdown}=useLimitedShop(data,focused);
  const baseCategories = data.catalog.some(item => item.category === 'flower_vases' && (item.status == null || item.status === 'active') &&
    (!item.stable_id.startsWith('limited:') || ((section === 'decorate' || ownedOnly) &&
      data.inventory.some(row=>row.owner_id===viewOwnerId && row.item_id===item.stable_id))))
    ? categories : legacyCategories;
  const showLimited=!!event && !ownedOnly;
  const categoryList=useMemo<readonly Category[]>(()=>showLimited?['limited',...baseCategories]:baseCategories,[baseCategories,showLimited]);
  const [requestedCategory, setCategory] = useState<Category | null>(
    section==='decorate' && initialCategory && regularCategory(initialCategory) ? initialCategory as Category : null);
  const defaultCategory = section==='decorate' && !showLimited ? 'cushions' : categoryList[0];
  const category = requestedCategory && categoryList.includes(requestedCategory) ? requestedCategory
    : categoryList.includes(defaultCategory) ? defaultCategory : categoryList[0];
  const [categoryRevision, setCategoryRevision] = useState(0);
  const [detail, setDetail] = useState<Detail | null>(() => initialDetail?.itemId ? (() => { const item = data.catalog.find(entry => entry.stable_id === initialDetail.itemId);
      return item && regularCategory(item.category) ? { kind: 'item' as const, item } : null; })() : null);
  const [draft, setDraft] = useState<Record<string, MajorUpdateCatalogItem> | null>(() => {
    if (!ownedOnly || !initialItemId) return null;
    const item = data.catalog.find(entry => entry.stable_id === initialItemId);
    if (!item?.metadata.slot || !regularCategory(item.category) ||
      !data.inventory.some(row => row.owner_id === viewOwnerId && row.item_id === item.stable_id)) return null;
    return { ...roomSlots(data, viewOwnerId), [item.metadata.slot]: item };
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    // Keep the chosen objects, but never retain a stale price after refresh.
    const current = new Map(data.catalog.map(item => [item.stable_id, item]));
    setDetail(old => old ? current.has(old.item.stable_id) ? current.get(old.item.stable_id)===old.item ? old : { ...old, item: current.get(old.item.stable_id)! } : null : old);
    setDraft(old => old && Object.values(old).some(item=>current.has(item.stable_id)&&current.get(item.stable_id)!==item)
      ? Object.fromEntries(Object.entries(old).map(([slot, item]) => [slot, current.get(item.stable_id) ?? item])) : old);
  }, [data.catalog]);
  const saved = useMemo(() => roomSlots(data, viewOwnerId), [data.catalog,data.loadouts,data.adventureCollection?.displays,data.profile.id,data.partner?.id,viewOwnerId]);
  const selectedSlots = draft ?? saved;
  // Android's sheet follows its contents. Read the native flex layout in the
  // layout phase so the slide starts at the same height it will settle on.
  const showingDetail=Boolean(detail);
  useLayoutEffect(()=>{
    if (android && showingDetail) detailRoomRef.current?.measure((_x,_y,_w,h)=>{
      if (h>0) setMeasuredRoomHeight(h);
    });
  },[android,showingDetail,width,height,insets.top,insets.bottom]);
  const preview = useMemo(()=>detail?.item.metadata.slot
      ? { ...saved, [detail.item.metadata.slot]: detail.item } : saved,[saved,detail?.item]);
  const giftStatus=detail?shopGiftAvailability(data,detail.item.stable_id):'available';
  // Preview is local presentation, not a Home design commit. Its own bounded
  // static warmup must not prepare Skia suites/photos or replace Home's pins.
  // Keep full Home preparation exclusively in the existing apply/return path.
  const inventory = useMemo(() => new Set(data.inventory.filter(row => row.owner_id === data.profile.id)
    .map(row => row.item_id)), [data.inventory, data.profile.id]);
  const mine = useMemo(() => new Set(data.inventory.filter(row => row.owner_id === data.profile.id).map(row => row.item_id)), [data.inventory, data.profile.id]);
  useEffect(()=>{
    if(section!=='decorate' || ownedOnly)return;
    setDraft(current=>{
      if(!current)return current;
      const expired=Object.entries(current).filter(([,item])=>item.stable_id.startsWith('limited:') &&
        !inventory.has(item.stable_id) && !event?.items.includes(item.stable_id));
      if(!expired.length)return current;
      const next={...current};
      for(const [slot] of expired){
        if(saved[slot])next[slot]=saved[slot];
        else delete next[slot];
      }
      return next;
    });
  },[section,ownedOnly,event,inventory,saved]);
  const partnerOwned = useMemo(()=>new Set(data.inventory.filter(row=>row.owner_id===data.partner?.id).map(row=>row.item_id)),[data.inventory,data.partner?.id]);
  const nonPlaceable = ownedOnly && initialItemId ? data.catalog.find(item =>
    item.stable_id === initialItemId && (!item.metadata.slot || !regularCategory(item.category))) : undefined;
  const unowned = (slots: Record<string, MajorUpdateCatalogItem>) => Object.entries(slots)
    .filter(([slot, item]) => slot !== 'outfit' && isCurrentRoomItem(item) && !inventory.has(item.stable_id))
    .map(([, item]) => item);
  const changedOutfit = (slots: Record<string, MajorUpdateCatalogItem>) => slots.outfit?.stable_id !== saved.outfit?.stable_id ? slots.outfit : undefined;
  const cost = (slots: Record<string, MajorUpdateCatalogItem>) => unowned(slots)
    .reduce((sum, item) => sum + (item.price ?? 0), 0) +
    (changedOutfit(slots) && !mine.has(slots.outfit.stable_id) ? slots.outfit.price ?? 0 : 0);
  const total = ownedOnly ? 0 : cost(selectedSlots);
  const inUse = Object.entries(selectedSlots).every(([slot,item])=>item.stable_id===saved[slot]?.stable_id);
  const canReplace = !saving && total === 0 && !inUse && !nonPlaceable && !readOnly;
  const detailPrice = giftMode ? detail?.item.price??0 : detail?.kind === 'item' && detail.item.category === 'outfits'
    ? mine.has(detail.item.stable_id) ? 0 : detail.item.price ?? 0 : cost(preview);
  const fullRoomIds = (slots: Record<string, MajorUpdateCatalogItem>) => Object.fromEntries(Object.entries(slots)
    .filter(([slot, item]) => slot !== 'outfit' && isCurrentRoomItem(item))
    .map(([slot, item]) => [slot, item.stable_id]));
  const openDetail = useCallback((next: Detail) => router.push({ pathname: '/(main)/shop-detail', params: { itemId: next.item.stable_id,
    ...(giftMode?{giftTo:giftRecipientId,giftFrom:giftActorId}:{}) } } as Href),[giftMode,giftRecipientId,giftActorId]);
  const collection = () => retainedTab ? router.navigate('/(main)/(tabs)/collection' as Href) : dismissToRetainedTab('/(main)/(tabs)/collection');
  const carrots = () => router.push('/(main)/coin-shop' as Href);
  const changeCategory = useCallback((next: Category) => {
    if (categoryList.includes(next)) { setCategory(next); setCategoryRevision(value => value + 1); setMessage(null); }
  },[categoryList]);
  const chooseSlot = useCallback((slot: string) => {
    const found = categories.find(item => categorySlot[item] === slot);
    if (found) setCategory(found);
  }, []);
  const lastPreviewedId = useRef<string | undefined>(undefined);
  const selectDecoration = useCallback((item: MajorUpdateCatalogItem) => {
    const slot = item.metadata.slot;
    if (!slot)return;
    lastPreviewedId.current=item.stable_id;
    setDraft(current => {
      const slots = current ?? saved;
      return slots[slot]?.stable_id === item.stable_id ? current : { ...slots, [slot]: item };
    });
  }, [saved]);

  async function failedPurchase(fallback: string) {
    const error = getBurrowSnapshot().error;
    if (error === 'insufficient_balance') { showInsufficientCoins(); return; }
    if (error === 'price_changed') {
      setMessage('The price changed. Refreshing prices… No coins were spent.');
      await refreshBurrow({ silent: true });
      if (!checkout.isCurrent()) return;
      setMessage(getBurrowSnapshot().error
        ? 'Could not refresh prices. Check your connection and try again. No coins were spent.'
        : 'Prices refreshed. Review the total and tap Pay / Buy again. No coins were spent.');
    } else setMessage(error === 'price_confirmation_required' ? 'Please update the app before purchasing this item. No coins were spent.' : fallback);
  }

  async function applyRoom(slots: Record<string, MajorUpdateCatalogItem>) {
    if (readOnly) { router.back(); return; }
    if (saving || checkoutLock.current) return;
    const missing = unowned(slots);
    const outfit = changedOutfit(slots);
    if (ownedOnly && (missing.length > 0 || (outfit && !mine.has(outfit.stable_id)))) {
      setMessage('This collection view can only place items you already own.');
      return;
    }
    if ([...missing, ...(outfit && !mine.has(outfit.stable_id) ? [outfit] : [])].some(item => item.plus_only && !data.hasPlus)) {
      router.push('/(main)/(modals)/subscription-paywall' as Href); return;
    }
    const total = cost(slots);
    if (total > 0 && total > data.wallet.balance) { showInsufficientCoins(); return; }
    checkoutLock.current=true;
    const ids = fullRoomIds(slots);
    const purchasedItems=[...missing,...(outfit&&!mine.has(outfit.stable_id)?[outfit]:[])];
    const purchaseName=purchasedItems.length===1?purchasedItems[0].title:`${purchasedItems.length} items`;
    try {
      if(total>0&&!await checkout.confirm({name:purchaseName,price:total,
        artwork:<View style={{flexDirection:'row',justifyContent:'center',flexWrap:'wrap'}}>{purchasedItems.slice(0,4).map(item=><Artwork ownerId={viewOwnerId} key={item.stable_id} item={item} size={purchasedItems.length===1?155:80}/>)}</View>}))return;
      if(!checkout.isCurrent())return;
      setSaving(true); setMessage(null);
      const target={...ids,...(slots.outfit?{outfit:slots.outfit.stable_id}:{})};
      // Usually already resolved by selection warmup. This waits only for
      // local native resources, NEVER a network save/financial confirmation.
      await prepareHomeArt(withRoomDesign(data,target));
      if(!checkout.isCurrent())return;
      const limitedPurchases=purchasedItems.filter(item=>item.stable_id.startsWith('limited:'));
      if(limitedPurchases.length){
        const latest=getBurrowSnapshot().data??data;
        const active=limitedShopClock(latest.limitedShopEvents,limitedShopNow(latest)).event;
        if(limitedPurchases.some(item=>!active?.items.includes(item.stable_id))){
          setMessage('The event has ended. Review your room before paying.');
          return;
        }
      }
      const changed=Object.entries(target).filter(([slot,id])=>saved[slot]?.stable_id!==id);
      if(changed.length===1&&changed[0][0]==='couple_doll')enqueueBurrowPlushie(changed[0][1]);
      else enqueueBurrowRoomEdit(target,purchasedItems.map(item=>item.stable_id),purchaseName,total);
      // Commit the hidden retained Home before the native pop reveals it.
      await waitForHomeDesignCommit(homeDesignKey(data.profile.id,data.partner?.id,data.pairVersion,target));
      if(!checkout.isCurrent())return;
      dismissToRetainedTab('/(main)/(tabs)');
    } catch(error) {
      if(error instanceof Error&&error.message==='insufficient_balance'){showInsufficientCoins();return;}
      setMessage(error instanceof Error&&error.message==='intent_not_saved'
        ?'Could not save this change on your device. Free some space and try again.'
        :'Could not prepare this room change. Please try again.');
    } finally { checkoutLock.current=false; setSaving(false); }
  }

  async function buyOutfit(item: MajorUpdateCatalogItem) {
    await applyRoom({...saved,outfit:item});
  }

  async function giftItem(item: MajorUpdateCatalogItem) {
    if(saving||giftInFlight.current||checkoutLock.current)return;
    if (!data.partner) { Alert.alert('Connect first', 'Connect with your person to send a gift.'); return; }
    if(giftMode&&!giftAllowed){setMessage('Your connection changed. Reopen your partner’s room.');return;}
    if (!item.tradable) { Alert.alert('Not giftable', 'This item is only for your room.'); return; }
    if(item.plus_only&&!data.hasPlus){router.push('/(main)/(modals)/subscription-paywall' as Href);return;}
    if((item.price??0)>0&&(item.price??0)>data.wallet.balance){showInsufficientCoins();return;}
    const actor=data.profile.id,recipient=data.partner.id,pairVersion=data.pairVersion;
    if(shopGiftAvailability(data,item.stable_id)!=='available'){
      setMessage('Your person already has this item. Choose another gift.');return;
    }
    giftInFlight.current=true;checkoutLock.current=true;
    try {
        if(!await checkout.confirm({name:item.title,price:item.price??0,artwork:<Artwork ownerId={data.partner.id} item={item} size={155}/>,description:`A gift for ${data.partner.display_name?.trim()||'your partner'}.`}))return;
        const current=getBurrowSnapshot().data;
        if(!checkout.isCurrent())return;
        if(current?.profile.id!==actor||current.partner?.id!==recipient||current.pairVersion!==pairVersion){setMessage('Your connection changed. Reopen your partner’s room.');return;}
        setSaving(true); setMessage(null);
        enqueueBurrowPurchase(item.stable_id,recipient,item.price??0,item.title);
        setDetail(null);
    } catch(error) {
      if(error instanceof Error&&error.message==='insufficient_balance')showInsufficientCoins();
      else if(error instanceof Error&&error.message==='already_owned')setMessage('Your person already has this item or a gift waiting to be claimed.');
      else setMessage('The gift could not be saved on this device. Please try again.');
    } finally { giftInFlight.current=false;checkoutLock.current=false;setSaving(false); }
  }

  const eventItems = useMemo(()=>{
    const catalogById = new Map(data.catalog.map(item=>[item.stable_id,item]));
    return (event?.items??[]).flatMap(id=>{
      const item=catalogById.get(id);
      return item?[item]:[];
    }).sort(compareShopOffers);
  },[event,data.catalog]);
  const selectedItems = useMemo(()=>category==='limited' ? eventItems.filter(isCurrentRoomItem)
    : decorationOptions(data.catalog, category, ownedOnly, viewOwnerId, data.inventory)
      .filter(item=>!giftMode||(item.tradable&&!!item.price)),[category,eventItems,data.catalog,ownedOnly,viewOwnerId,data.inventory,giftMode]);
  const pages = useMemo(()=>Object.fromEntries(categoryList.map(category=>[category,
    (category==='limited' ? eventItems : decorationOptions(data.catalog,category,ownedOnly,viewOwnerId,data.inventory).filter(item=>!item.stable_id.startsWith('limited:')))
      .filter(item=>!isDefaultOutfit(item)&&(!giftMode||(item.tradable&&!!item.price)))])),[categoryList,eventItems,data.catalog,ownedOnly,viewOwnerId,data.inventory,giftMode]);
  const detailCategory=detail?.item.category;
  const limitedDetail=detail?.item.stable_id.startsWith('limited:') ?? false;
  const inCurrentEvent=!!detail && event?.items.includes(detail.item.stable_id);
  const detailChoices=useMemo(()=>{
    if (!detailCategory) return [];
    if (limitedDetail) return inCurrentEvent ? pages.limited ?? [] : [];
    return decorationOptions(data.catalog,detailCategory,false,viewOwnerId,data.inventory)
      .filter(item=>!item.stable_id.startsWith('limited:')&&!isDefaultOutfit(item)&&(!giftMode||(item.tradable&&!!item.price)));
  },[detailCategory,limitedDetail,inCurrentEvent,pages,data.catalog,viewOwnerId,data.inventory,giftMode]);
  const previewChoices=detail ? detailChoices : selectedItems;
  const previewSelection=detail?.item.stable_id??(category==='limited'?lastPreviewedId.current:selectedSlots[categorySlot[category]]?.stable_id);
  useEffect(()=>{
    if(!focused)return;
    const cancel=afterUiSettles(()=>previewWarmer.warm(decorationPreviewNeighbours(previewChoices,previewSelection,bunnyVariant)));
    return()=>{cancel();previewWarmer.cancel();};
  },[focused,previewChoices,previewSelection,bunnyVariant,previewWarmer]);

  if(giftMode&&!giftAllowed)return <View style={[styles.root,{paddingTop:insets.top+12,paddingHorizontal:18}]}>
    <BurrowBackButton onPress={()=>router.back()}/><Text style={styles.empty}>Your connection changed. Reopen your partner’s room to choose a gift.</Text>
  </View>;
  if (section === 'decorate') {
    // Content-sized controls leave all remaining height to the room. The
    // estimate is used only until native layout reports the actual viewport.
    const previewHeight = android
      ? Math.max(210,height-insets.top-insets.bottom-72-Math.min(355,Math.max(260,height*.41)))
      : Math.max(190,height-insets.top-insets.bottom-72-260);
    return <View style={styles.root}>
      <View style={[styles.decorateHeader, { height: 72 + insets.top, paddingTop: insets.top + 6 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel decorating" onPress={() => router.back()} style={[styles.cancel,{flexDirection:'row',alignItems:'center'}]}><BackIcon/><Text style={styles.cancelText}>Cancel</Text></Pressable>
        <Text style={styles.decorateTitle}>Decorate</Text>
        <Pressable accessibilityRole="button" accessibilityState={{disabled:!canReplace}}
          onPress={() => {if(canReplace)void applyRoom(selectedSlots);}} disabled={!canReplace}
          style={[styles.doneButton, !canReplace && { opacity: .45 }]}><Text style={styles.doneText}>{inUse?'In use':'Replace'}</Text></Pressable>
      </View>
      <View style={[styles.decoratePreview, styles.androidRoom]}
        onLayout={measureRoom}>
          <HomeArtPreview timeZone={data.profile.timezone_name} slots={selectedSlots} photos={data.roomPhotos} ownerId={viewOwnerId} away={away}
          availableHeight={measuredRoomHeight??previewHeight} onSlot={chooseSlot} />
        <Pressable accessibilityRole="button" onPress={() => { setDraft(null); setMessage(null); }} style={styles.reset}>
          <Text style={styles.resetText}>↶  Reset</Text>
        </Pressable>
      </View>
      <View style={[styles.decoratePanel, {paddingBottom:insets.bottom+8}]}>
        <ShopSheetBody compact maxHeight={Math.max(160,height-insets.top-insets.bottom-72-190)}>
        {nonPlaceable ? <View style={[styles.collectiblePreview,{flex:0,minHeight:190}]}>
          <Artwork ownerId={viewOwnerId} item={nonPlaceable} size={94} />
          <Text style={styles.optionName}>{nonPlaceable.title}</Text>
          <Text style={styles.optionPrice}>Owned</Text>
          <Text style={styles.optionPrice}>This collectible has no Home placement slot</Text>
        </View> : <>
          <CategoryRail selected={category} onChange={changeCategory} categoryList={categoryList} />
          <DecorationOptions selectedSlots={category==='limited'?selectedSlots:undefined} ownerId={viewOwnerId} compact key={category} items={selectedItems}
            selectedId={selectedSlots[categorySlot[category]]?.stable_id} owned={category==='outfits'?mine:inventory}
            hasPlus={data.hasPlus} onSelect={selectDecoration}/>
        </>}
        {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
        <View style={styles.totalRow}><CoinLabel iconSize={22} style={styles.total}>{ownedOnly ? readOnly ? 'Partner’s collection' : 'Your collection' : `Total: {coin} ${total}`}</CoinLabel>
          {!ownedOnly&&<Pressable accessibilityRole="button" disabled={saving || total === 0} onPress={() => void applyRoom(selectedSlots)}
            style={[styles.pay, (saving || total === 0) && { opacity: .45 }]}><Text style={styles.payText}>{total ? 'Pay' : 'Owned'}</Text></Pressable>}</View>
        </ShopSheetBody>
      </View>
    </View>;
  }

  if (detail?.item.stable_id.startsWith('limited:') && !event?.items.includes(detail.item.stable_id) && (giftMode||!mine.has(detail.item.stable_id))) {
    return <View style={[styles.root,{paddingTop:insets.top+16,paddingHorizontal:18}]}><BurrowBackButton onPress={()=>router.back()}/><Text style={styles.sectionTitle}>This item is currently unavailable.</Text></View>;
  }
  if (detail) {
    const detailName = detail.item.title;
    const previewHeight = Math.max(295, height - insets.top - insets.bottom - 285);
    const detailOwned=(giftMode?partnerOwned:(detail.item.category==='outfits'?mine:inventory)).has(detail.item.stable_id);
    const detailPlusLocked=detail.item.plus_only&&!data.hasPlus&&!detailOwned;
    const variants = (limitedDetail && !inCurrentEvent ? [detail.item] : detailChoices).map(item=>({title:item.title,item}));
    return <View style={styles.root}>
      <View ref={detailRoomRef} collapsable={false} style={[styles.detailPreview,android?styles.androidRoom:{height:previewHeight+insets.top}]}
        onLayout={android?measureRoom:undefined}>
        <HomeArtPreview timeZone={data.profile.timezone_name} slots={preview} photos={data.roomPhotos} ownerId={viewOwnerId} away={away}
          availableWidth={width} availableHeight={android?(measuredRoomHeight??previewHeight+insets.top):previewHeight+insets.top} />
        <View style={[styles.detailTop, { top: insets.top + 7 }]}>
          <BurrowBackButton light onPress={() => router.back()} />
          <CoinWallet balance={data.wallet.balance} onPress={carrots}/>
        </View>
      </View>
      <View style={[styles.detailSheet,android&&{flex:0}, { paddingBottom: insets.bottom + 12 }]}>
        <ShopSheetBody gap={7} maxHeight={Math.max(160,height-insets.top-insets.bottom-210)}>
        <View style={styles.handle} /><View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Text numberOfLines={1} style={[styles.detailTitle, { flexShrink: 1 }]}>{detailName}</Text>
          <ShopItemPrice item={detail.item} hasPlus={data.hasPlus} owned={detailOwned} fontSize={17} shopBadge={detail.item.stable_id.startsWith('limited:') ? 'compact' : 'standard'}/>
        </View>
        {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
        <Button label={giftMode&&giftStatus!=='available'?shopGiftButtonLabel(giftStatus):detailPlusLocked ? 'Try Plus' : giftMode ? `Gift ${data.partner?.display_name?.trim()||'your person'} · {coin} ${detailPrice}` : detailPrice ? `Buy for {coin} ${detailPrice}` : 'Place in my room'}
          disabled={saving || (giftMode&&(giftStatus!=='available'||!detail.item.tradable||!detail.item.price))} onPress={() => {
            if(detailPlusLocked){router.push('/(main)/(modals)/subscription-paywall' as Href);return;}
            if(giftMode)giftItem(detail.item);else void (detail.kind === 'item' && detail.item.category === 'outfits'
            ? buyOutfit(detail.item) : applyRoom(preview));}} />
        {!giftMode&&detail.kind === 'item' && (!detail.item.stable_id.startsWith('limited:')||event?.items.includes(detail.item.stable_id)) && <Button outline label={shopGiftButtonLabel(giftStatus)} disabled={saving || giftStatus!=='available' || !detail.item.tradable || !detail.item.price}
          onPress={() => giftItem(detail.item)} />}
        <FlatList horizontal data={variants}
          initialScrollIndex={limitedDetail ? Math.max(0,variants.findIndex(choice=>choice.item.stable_id===initialDetail?.itemId)) : undefined}
          getItemLayout={(_,index)=>({index,length:72,offset:index*81})}
          style={android?styles.androidVariants:undefined} keyExtractor={choice=>choice.item.stable_id} initialNumToRender={4} maxToRenderPerBatch={4} windowSize={3}
          directionalLockEnabled bounces={false} alwaysBounceVertical={false} alwaysBounceHorizontal={false} overScrollMode="never"
          showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.variants} renderItem={({item:choice}) => <Pressable accessibilityRole="button"
            accessibilityLabel={`Preview ${choice.title}`} accessibilityState={{selected:choice.item.stable_id===detail.item.stable_id}}
            onPress={() => {setMessage(null);setDetail({kind:'item',item:choice.item});}}
            style={[styles.variant, choice.item.stable_id === detail.item.stable_id && styles.variantSelected]}>
            <Artwork ownerId={viewOwnerId} item={choice.item} size={68} />
          </Pressable>}/>
        </ShopSheetBody>
      </View>
    </View>;
  }

  return <View style={styles.root}>
    {!giftMode&&!ownedOnly&&<ShopGiftInbox data={data} artwork={(item,size)=><Artwork ownerId={data.profile.id} item={item} size={size}/>}/>}
    <View style={[styles.shopHeader, { paddingTop: insets.top + 16 }]}>
      <Image source={BURROW_BACKGROUNDS.common} contentFit="cover" contentPosition="top" style={StyleSheet.absoluteFillObject} />
      <View style={styles.headerWash} />
      <View style={styles.shopHeaderRow}>
        <BurrowBackButton retainedTab={retainedTab} onPress={() => router.back()} />
        <View pointerEvents="none" style={styles.shopTitleLayer}>
          <Text style={styles.shopTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.5}>{giftMode?'Gift Shop':'Shop'}</Text>
        </View>
        <CoinWallet balance={data.wallet.balance} onPress={carrots}/>
      </View>
    </View>
    <ShopCategoryBrowser>
      <CategoryRail selected={category} onChange={changeCategory} categoryList={categoryList} />
      <ShopCategoryPager ownerId={viewOwnerId} event={event} countdown={countdown} selected={category} selectionRevision={categoryRevision} onChange={changeCategory} categoryList={categoryList} pages={pages} width={width} owned={inventory} mine={mine} active={focused}
        partnerOwned={partnerOwned} giftMode={giftMode} hasPlus={data.hasPlus} partnerName={data.partner?.display_name?.trim()||'your person'} onOpen={openDetail}/>
    </ShopCategoryBrowser>
    <View style={[styles.shopFooter, { paddingBottom: insets.bottom + 10 }]}>
      <View style={{ flex: 1 }}><Button outline label="My collection" onPress={collection} /></View>
      <View style={{ flex: 1 }}><Button label="Decorate room" onPress={() => router.push({ pathname: '/(main)/burrow-detail', params: { section: 'decorate' } } as Href)} /></View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: cream },
  categoryBrowser:{flex:1},
  // Previously the controls began ~32pt below the safe area. Use half that
  // space and one shared row instead of an independently positioned title.
  shopHeader: { paddingHorizontal:18,paddingBottom:16,overflow:'hidden' },
  shopHeaderRow: { minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'space-between' },
  shopTitleLayer: {...StyleSheet.absoluteFillObject,alignItems:'center',justifyContent:'center'},
  headerWash: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(127,47,22,.38)' },
  shopTitle: { maxWidth:'25%',textAlign:'center',color:'#FFF',fontSize:28,fontWeight:'900' },
  rail: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: '#E9DDD1', backgroundColor: '#FFFBF5' },
  railItems: { alignItems: 'center', paddingHorizontal: 9 },
  railItem: { width: 62, height: 61, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  railSelected: { borderBottomColor: rust },
  list: { flex: 1 },
  sectionTitle: { fontSize: 28, fontWeight: '900', color: brown, marginTop: 4 },
  sectionTitleAlone: { marginBottom:15 },
  subtitle: { fontSize: 14, color: '#947262', marginTop: 2, marginBottom: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  product: { backgroundColor: '#FFFDF9', borderWidth: 1, borderColor: '#F2E8DB', borderRadius: 15, padding: 5,
    alignItems: 'center', gap: 4, overflow: 'hidden' },
  productTitle: { fontSize: 12, fontWeight: '800', color: brown, textAlign: 'center', minHeight: 31 },
  productOffer: { minHeight: 32, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  empty: { color: '#8F7666', textAlign: 'center', marginTop: 35 },
  shopFooter: { flexDirection: 'row', gap: 9, paddingTop: 9, paddingHorizontal: 14, backgroundColor: cream,
    borderTopWidth: 1, borderTopColor: '#EFE2D5' },
  button: { width: '100%', minHeight: 45, backgroundColor: rust, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9 },
  buttonText: { color: '#FFF', fontSize: 14, fontWeight: '900', textAlign: 'center' },
  outlineButton: { backgroundColor: '#FFFDF7', borderColor: '#C9957C', borderWidth: 1 },
  outlineButtonText: { color: '#A45235' },
  detailPreview: { backgroundColor: '#9B4A2B', alignItems: 'center', justifyContent: 'flex-end' },
  androidRoom:{flex:1,minHeight:0},
  androidVariants:{flexGrow:0,flexShrink:0,height:86},
  androidOptions:{flexGrow:0,flexShrink:0,height:146},
  detailTop: { position: 'absolute', left: 16, right: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailSheet: { flex: 1, backgroundColor: cream, borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingHorizontal: 18, paddingTop: 9, gap: 7, marginTop: -12 },
  handle: { width: 45, height: 5, borderRadius: 4, backgroundColor: '#DDCDBD', alignSelf: 'center', marginBottom: 2 },
  detailTitle: { color: brown, fontSize: 25, fontWeight: '900', marginBottom: 3 },
  variants: { gap: 9, alignItems: 'center', paddingVertical: 4 },
  variant: { width: 72, height: 78, borderRadius: 10, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  variantSelected: { borderColor: rust },
  decorateHeader: { height: 72, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, backgroundColor: cream },
  cancel: { minWidth: 80, justifyContent: 'center' },
  cancelText: { color: brown, fontSize: 15, fontWeight: '800' },
  decorateTitle: { color: brown, fontSize: 23, fontWeight: '900' },
  doneButton: { backgroundColor: rust, paddingHorizontal: 20, paddingVertical: 9, borderRadius: 13 },
  doneText: { color: '#FFF', fontSize: 15, fontWeight: '900' },
  decoratePreview: { backgroundColor: '#A55231', alignItems: 'center', justifyContent: 'center' },
  reset: { position: 'absolute', top: 12, right: 13, backgroundColor: cream, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  resetText: { color: brown, fontSize: 14, fontWeight: '800' },
  decoratePanel: { backgroundColor: cream, borderTopLeftRadius: 22, borderTopRightRadius: 22, marginTop: -10, overflow: 'hidden' },
  collectiblePreview: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  optionRow: { paddingHorizontal: OPTION_INSET, paddingTop: 12, paddingBottom: 8 },
  optionSeparator: { width: OPTION_GAP },
  optionCard: { width: 105, height: 126, backgroundColor: '#FFFCF7', borderRadius: 13, borderWidth: 1, borderColor: '#F1E5D7', alignItems: 'center', justifyContent: 'center' },
  optionSelected: { borderColor: rust, borderWidth: 2 },
  optionName: { color: brown, fontSize: 11, fontWeight: '800', marginTop: 2 },
  optionPrice: { color: brown, fontSize: 11, fontWeight: '700', marginTop: 3 },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 7 },
  total: { color: brown, fontSize: 19, fontWeight: '900' },
  pay: { backgroundColor: rust, minWidth: 103, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  payText: { color: '#FFF', fontSize: 15, fontWeight: '900' },
  error: { color: '#A43E2A', fontSize: 12, textAlign: 'center' },
});
