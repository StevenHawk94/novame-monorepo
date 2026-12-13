const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load,hooks,flush}=require('./lifecycle-test-utils.cjs');
const model=load('apps/mobile/src/lib/burrow-shop-paging.ts');
const edge=load('apps/mobile/src/lib/page-edge-gesture.ts');
const categories=['wallpapers','outfits','cushions','tables','dresser_plants'];
const jsx=(type,props,key)=>({type,props,key});
function harness(asset,platform='ios') {
  const h=hooks(),nativeScrolls=[],changes=[],warmSizes=[];
  let selected='wallpapers',width=390,selectionRevision=0;
  const imports={...require('./coin-purchase-test-mock.cjs')().imports,react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{Platform:{OS:platform},FlatList:'List',ScrollView:'Rail',Image:'NativeImage',Pressable:'Button',Text:'Text',View:'View',
      StyleSheet:{create:x=>x,absoluteFillObject:{}},useWindowDimensions:()=>({width,height:844})},
    './burrow-image':{Image:'Image'},'./coin-ui':{CoinLabel:'CoinLabel'},'expo-router':{router:{}},
    '@/lib/retained-tab-navigation':{},'react-native-safe-area-context':{},
    '@/lib/burrow-shop-categories':{BURROW_SHOP_CATEGORIES:categories,burrowShopCategoryName:x=>x},
    '@/lib/app-major-update-api':{},'@/lib/burrow-store':{},'@/lib/burrow-presentation':{},
    '@/lib/burrow-collection-options':{},'@/lib/burrow-art-assets':{burrowArtForItem:()=>asset},'@/lib/room-photo-crop':{},
    '@/lib/burrow-shop-icons':{},'./burrow-back-button':{},'./outfit-bunny':{},'./home-art-preview':{},
    './shop-category-icon':{ShopCategoryIcon:'CategoryIcon'},'@/lib/burrow-shop-paging':model,'@/lib/page-edge-gesture':edge};
  imports['@/lib/burrow-shop-thumbnails']={
    createShopThumbnailWarmer:()=>({warm(items,size){for(const item of items)warmSizes.push(typeof size==='function'?size(item):size);},cancel(){}}),
    shopThumbnailSize:(_item,size)=>size,
  };
  imports['./shop-item-price']={ShopItemPrice:'ShopItemPrice'};
  imports['@/lib/limited-shop-bundles/holiday-2026']={holidayShopBanner:73};
  imports['@/lib/insufficient-coins']={showInsufficientCoins(){}};
  const components=load('apps/mobile/src/components/burrow/burrow-shop.tsx',imports);
  const pages=Object.fromEntries(categories.map(cat=>[cat,[]]));
  const props=()=>({ownerId:"room-owner",selected,selectionRevision,width,pages,owned:new Set(),mine:new Set(),partnerOwned:new Set(),giftMode:false,hasPlus:false,partnerName:'Alex',onOpen(){},
    onChange:next=>{changes.push(next);selected=next;}});
  let node;
  const render=()=>{
    node=h.render(()=>components.ShopCategoryPager(props()));
    node.props.ref.current={scrollTo:({x,animated})=>nativeScrolls.push({offset:x,animated})};return node;
  };
  return {h,components,pages,render,nativeScrolls,changes,warmSizes,select:next=>{selected=next;selectionRevision++;},resize:next=>{width=next;},selected:()=>selected};
}
test('shop uses native bounded grids in persistent page shells with warm adjacent grids and no network or per-frame category state',()=>{
  const h=harness(),pager=h.render();
  assert.equal(pager.type,'Rail');assert.equal(pager.props.horizontal,true);assert.equal(pager.props.pagingEnabled,true);
  assert.equal(pager.props.bounces,false);assert.equal(pager.props.children.length,categories.length);
  assert.equal(pager.props.children.filter(page=>!!page.props.children).length,1,'no synchronous neighbour mount on entry');
  assert.equal(pager.props.contentContainerStyle.height,'100%','nested vertical grids have a bounded viewport');
  assert.equal(pager.props.directionalLockEnabled,true);assert.equal(pager.props.nestedScrollEnabled,true);
  assert.equal(pager.props.scrollEventThrottle,16,'scroll positions update refs, never React state');
  h.select('outfits');const page=h.render().props.children[categories.indexOf('outfits')].props.children;
  assert.equal(page.props.items,h.pages.outfits);assert.equal(page.props.category,'outfits');assert.equal(page.props.width,390);
  h.h.unmount();
});
test('swipes retain native paging; distant tab taps jump directly and rotation never animates',()=>{
  const h=harness();let pager=h.render();
  pager.props.onScrollBeginDrag(event(0));pager.props.onScrollEndDrag(event(200,1));
  pager.props.onScroll(event(390));pager.props.onMomentumScrollEnd(event(390));pager=h.render();
  assert.equal(h.selected(),'outfits');assert.deepEqual(h.changes,['outfits']);assert.equal(h.nativeScrolls.length,0);
  h.select('tables');h.render();assert.deepEqual(JSON.parse(JSON.stringify(h.nativeScrolls[0])),{offset:1170,animated:false});
  pager=h.render();pager.props.onMomentumScrollEnd({nativeEvent:{contentOffset:{x:1170}}});h.render();
  assert.deepEqual(h.changes,['outfits'],'settling a tapped category does not select it again');
  h.resize(430);h.render();assert.deepEqual(JSON.parse(JSON.stringify(h.nativeScrolls.at(-1))),{offset:1290,animated:false});h.h.unmount();
});
test('edge-back guard is a native sibling above rail/pager, not another competing scroll recognizer',()=>{
  const h=harness(),rail={type:'Rail'},pager={type:'List'};
  const browser=h.components.ShopCategoryBrowser({children:[rail,pager]});
  assert.equal(browser.props.style.flex,1);assert.deepEqual(browser.props.children[0],[rail,pager]);
  const guard=browser.props.children[1];assert.equal(guard.type,'View');assert.equal(guard.props.collapsable,false);
  assert.equal(guard.props.pointerEvents,'auto');assert.equal(guard.props.style.left,0);
  assert.equal(guard.props.style.width,edge.LEFT_EDGE_BACK_WIDTH);assert.equal(guard.props.style.zIndex,2);
  assert.equal(guard.props.children,undefined,'edge touch targets no native pager or rail ancestor');
  assert.equal(guard.props.onStartShouldSetResponder,undefined,'back recognition stays with existing outer navigation');h.h.unmount();
});
test('adjacent tab taps keep short animation; distant jump rejects old scroll updates and leaves no selection lock',()=>{
  const h=harness();h.render();h.select('outfits');let pager=h.render();assert.equal(h.nativeScrolls.at(-1).animated,true);
  h.select('dresser_plants');pager=h.render();assert.equal(h.nativeScrolls.at(-1).animated,false);
  pager.props.onScroll(event(390));pager.props.onMomentumScrollEnd(event(390));h.render();
  h.select('tables');pager=h.render();assert.equal(h.nativeScrolls.at(-1).animated,true,'stale offset must not turn an adjacent tap into a long jump');
  pager.props.onScrollBeginDrag(event(1170));pager.props.onScrollEndDrag(event(780,1));
  pager.props.onScroll(event(780));pager.props.onMomentumScrollEnd(event(780));h.render();
  assert.equal(h.selected(),'cushions');h.h.unmount();
});
test('category rail scrolling stays independent and selected icons track pager commits',()=>{
  let selected='wallpapers';
  // CategoryRail uses its own hooks, so load its component with a fresh hook scope.
  const isolated=harness();let rail=isolated.h.render(()=>isolated.components.CategoryRail({selected,onChange:next=>{selected=next;}}));
  assert.equal(rail.type,'Rail');assert.equal(rail.props.horizontal,true);
  assert.equal(rail.props.onScroll,undefined);assert.equal(rail.props.bounces,false);
  rail.props.children[1].props.onPress();assert.equal(selected,'outfits');
  rail=isolated.h.render(()=>isolated.components.CategoryRail({selected,onChange(){}}));
  assert.equal(rail.props.children[1].props.accessibilityState.selected,true);isolated.h.unmount();
});
function event(x,velocity=0,timeStamp=0,target=x){return{timeStamp,nativeEvent:{contentOffset:{x},velocity:{x:velocity},targetContentOffset:{x:target}}};}

test('rapid category taps ignore every interrupted animation completion, including reverse-to-origin',()=>{
 const h=harness();let pager=h.render();
 h.select('tables');pager=h.render();h.select('dresser_plants');pager=h.render();
 pager.props.onMomentumScrollEnd(event(1170));pager=h.render();
 assert.equal(h.selected(),'dresser_plants');assert.deepEqual(h.changes,[]);
 h.select('wallpapers');pager=h.render();
 assert.equal(h.nativeScrolls.at(-1).offset,0,'reverse request cancels pending scroll even when observed offset is still zero');
 pager.props.onMomentumScrollEnd(event(1560));pager=h.render();
 pager.props.onScroll(event(0));pager.props.onMomentumScrollEnd(event(0));pager=h.render();
 pager.props.onMomentumScrollEnd(event(1170));h.render();
 assert.equal(h.selected(),'wallpapers');assert.deepEqual(h.changes,[]);h.h.unmount();
});
test('a tab tap takes ownership from a fast fling; a new gesture may interrupt a tab animation',()=>{
 const h=harness();let pager=h.render();
 pager.props.onScrollBeginDrag(event(0,0,100));pager.props.onScrollEndDrag(event(200,2,110,1170));
 h.select('dresser_plants');pager=h.render();
 pager.props.onScroll(event(1170,0,120));pager.props.onMomentumScrollEnd(event(1170,0,121));h.render();
 assert.equal(h.selected(),'dresser_plants');assert.deepEqual(h.changes,[]);
 pager.props.onScrollBeginDrag(event(1200,0,130));pager.props.onMomentumScrollEnd(event(1560,0,125));
 pager.props.onScrollEndDrag(event(900,-1,140,780));pager.props.onScroll(event(780,0,150));
 pager.props.onMomentumScrollEnd(event(780,0,151));pager=h.render();
 assert.equal(h.selected(),'cushions');assert.deepEqual(h.changes,['cushions']);
 assert.equal(h.nativeScrolls.length,1,'gesture settlement does not cause a second programmatic scroll');h.h.unmount();
});
test('tapping the already-selected category cancels an in-flight gesture instead of silently ignoring the tap',()=>{
 const h=harness();let pager=h.render();
 pager.props.onScrollBeginDrag(event(0,0,100));pager.props.onScrollEndDrag(event(200,2,110,780));
 h.select('wallpapers');pager=h.render();
 assert.equal(h.nativeScrolls.at(-1).offset,0);
 pager.props.onScroll(event(780,0,120));pager.props.onMomentumScrollEnd(event(780,0,121));h.render();
 assert.equal(h.selected(),'wallpapers');assert.deepEqual(h.changes,[]);h.h.unmount();
});
test('fast bidirectional swipes, stationary releases and delayed events cannot oscillate selection',()=>{
 const h=harness();let pager=h.render();let time=100;
 for(const x of [390,1560,780,1170,0,390,0]){
  pager.props.onScrollBeginDrag(event(0,0,time++));pager.props.onScrollEndDrag(event(x,1,time++,x));
  pager.props.onScroll(event(x,0,time++));pager.props.onMomentumScrollEnd(event(x,0,time++));pager=h.render();
  assert.equal(h.selected(),categories[x/390]);
  pager.props.onMomentumScrollEnd(event(1560,0,time-10));pager=h.render();
  assert.equal(h.selected(),categories[x/390]);
 }
 const count=h.changes.length;
 pager.props.onScrollBeginDrag(event(0,0,time++));pager.props.onScrollEndDrag(event(0,0,time++));
 pager.props.onMomentumScrollEnd(event(390,0,time++));h.render();
 assert.equal(h.selected(),'wallpapers');assert.equal(h.changes.length,count);h.h.unmount();
});
test('category rail uses its measured viewport, clamps both ends and does not fight manual browsing',()=>{
 const h=harness(),scrolls=[];let selected='wallpapers';
 const render=()=>{
  const node=h.h.render(()=>h.components.CategoryRail({selected,onChange:next=>{selected=next;}}));
  node.props.ref.current={scrollTo:value=>scrolls.push(value)};return node;
 };
 let rail=render();rail.props.onLayout({nativeEvent:{layout:{width:200}}});
 selected='dresser_plants';rail=render();assert.equal(scrolls.at(-1).x,128);
 rail.props.onScrollBeginDrag();selected='outfits';rail=render();assert.equal(scrolls.at(-1).x,128);
 rail.props.onMomentumScrollEnd();rail.props.children[0].props.onPress();rail=render();
 assert.equal(scrolls.at(-1).x,0);h.h.unmount();
});
test('each category keeps its existing vertical three-column product list and preview tap behavior',()=>{
  const h=harness(),pager=h.render(),page=pager.props.children[0].props.children,opened=[];
  const item={stable_id:'outfit-1',title:'Cherry Gingham',category:'outfits',price:300,metadata:{}};
  const tree=page.type({...page.props,items:[item],onOpen:next=>opened.push(next)});
  assert.equal(tree.props.style.width,390);
  assert.equal(tree.props.style.height,'100%');
  const list=tree.props.children;
  assert.equal(list.props.numColumns,3);assert.equal(list.props.nestedScrollEnabled,true);
  assert.equal(list.props.horizontal,undefined);assert.equal(list.props.directionalLockEnabled,true);
  const cardNode=list.props.renderItem({item}),card=cardNode.type(cardNode.props);card.props.onPress();
  assert.equal(opened[0].kind,'item');assert.equal(opened[0].item,item);h.h.unmount();
});
test('Shop product headings omit the generic tagline while keeping the gift-recipient context',()=>{
 const h=harness(),page=h.render().props.children[0].props.children;
 const heading=giftMode=>page.type({...page.props,giftMode}).props.children.props.ListHeaderComponent.props.children;
 assert.equal(heading(false)[1],false);assert.equal(heading(true)[1].props.children,'Choosing a gift for Alex.');h.h.unmount();
});
test('Christmas banner is the first full-width item of the Holiday category header only',()=>{
 const h=harness(),page=h.render().props.children[0].props.children;
 const header=(category,id,active=true)=>page.type({...page.props,category,active,
   event:id?{id,title:'Holiday Limited'}:undefined}).props.children.props.ListHeaderComponent.props.children;
 for(const id of ['holiday-2026','qa350-noon-starting']){
  const [banner,title]=header('limited',id);
  assert.equal(banner.props.source,73);
  assert.equal(banner.props.style.width,'100%');
  assert.equal(banner.props.style.aspectRatio,3);
  assert.equal(banner.props.accessible,true);
  assert.ok(title.props.children);
 }
 assert.equal(header('limited','holiday-2026',false)[0].props.accessibilityElementsHidden,true);
 assert.equal(header('limited','next-event')[0],null);
 assert.equal(header('limited')[0],null);
 assert.equal(header('outfits','holiday-2026')[0].props.children,'outfits');
 h.h.unmount();
});
test('Shop grids inset flower and vase artwork without moving card layout or changing the shared detail artwork',async()=>{
  const bounds=[25,75,225,375];
  const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} ≠ ${expected}`);
  for(const [category,factor] of [['vases',0.8],['flower_vases',0.7],['tables',1]]){
    const h=harness({source:1,width:500,height:500,bounds});
    const page=h.render().props.children[0].props.children;
    const item={stable_id:category,title:'Example',category,tags:[],metadata:{}};
    const list=page.type({...page.props,category,items:[item]}).props.children;
    const node=list.props.renderItem({item});
    const [artwork,title]=node.type(node.props).props.children;
    const rendered=artwork.type(artwork.props),preview=artwork.type({item,size:artwork.props.size});
    const size=page.props.width/3-56/3-12;
    const image=rendered.props.children.props,style=image.style;
    close(rendered.props.style.width,size);
    close(rendered.props.style.height,size);
    close(style.height,preview.props.children.props.style.height*factor);
    close(style.width,preview.props.children.props.style.width*factor);
    close(style.left+125*style.width/500,size/2);
    close(style.top+225*style.height/500,size/2);
    assert.equal(title.props.children,item.title);
    h.render();await flush();
    close(h.warmSizes.at(-1),image.thumbnailSize);
    close(image.thumbnailSize,size*.7*factor);
    h.h.unmount();
  }
});
test('mixed Holiday rows use the ordinary artwork proportions of each item',()=>{
  const h=harness(),page=h.render().props.children[0].props.children;
  const items=['tables','vases','flower_vases'].map(category=>({stable_id:'limited:'+category,category,metadata:{limitedGroup:'Red Gold'}}));
  const list=page.type({...page.props,category:'limited',items}).props.children;
  const row=list.props.renderItem({item:list.props.data[0]});
  const cells=row.props.children[1].props.children.map(fragment=>fragment.props.children);
  const size=(390-56)/3-12;
  assert.deepEqual(Array.from(cells,cell=>cell.props.artSize),[size*.7,size*.7*.8,size*.7*.7]);
  h.h.unmount();
});
test('page indices and edge ownership cannot wrap, drift on rotation, or turn center swipes into exits',()=>{
  for(const [x,width,n,index] of [[0,390,5,0],[390,390,5,1],[780,390,5,2],[-200,390,5,0],[9999,390,5,4],[1290,430,5,3]])
    assert.equal(model.shopPageIndex(x,width,n),index);
  assert.equal(model.shopPageIndex(NaN,390,5),0);assert.equal(model.shopPageIndex(300,0,5),0);
  assert.equal(edge.shouldStartEdgeBack(160,120,0),false);assert.equal(edge.shouldStartEdgeBack(10,120,0),true);
});
test('Shop Plushie thumbnails keep the common portrait viewport rather than normalizing each silhouette',()=>{
 const calls=[], tinted={uri:'file:///colored-plushie.png'};
 const {PlushieThumbnail}=load('apps/mobile/src/components/burrow/plushie-thumbnail.tsx',{
  react:{memo:component=>component},'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View'},
  './burrow-image':{Image:'Image'},'@/lib/plushie-room-layout':load('apps/mobile/src/lib/plushie-room-layout.ts'),
  '@/lib/plushie-appearance':{useOwnerPlushieAppearance:(asset,ownerId,toyId,preview,active)=>{
   calls.push({ownerId,toyId,preview,active});return {...asset,source:tinted};
  }},
 });
 for(const bounds of [[100,10,400,512],[40,10,470,512],[180,90,320,470]]){
  const h=harness({source:1,width:512,height:512,bounds});const pager=h.render();
  const page=pager.props.children[0].props.children,item={stable_id:'toy',category:'couple_dolls',metadata:{},title:'Toy'};
  const list=page.type({...page.props,items:[item]}).props.children;
  const cardNode=list.props.renderItem({item}),card=cardNode.type(cardNode.props),artwork=card.props.children[0],thumbnail=artwork.type(artwork.props).props.children;
  assert.equal(thumbnail.type,'PlushieThumbnail');
  const image=PlushieThumbnail(thumbnail.props);
  assert.equal(image.type,'View');assert.equal(image.props.style.overflow,'hidden');
  const art=image.props.children;assert.equal(art.type,'Image');assert.equal(art.props.contentFit,'fill');
  assert.equal(image.props.style.width,image.props.style.height,'shared square viewport');
  assert.equal(art.props.source,tinted,'the displayed image uses the viewer’s prepared color');
  assert.ok(art.props.style.width>0&&art.props.style.height>0);h.h.unmount();
 }
 assert.deepEqual(calls,Array(3).fill({ownerId:'room-owner',toyId:'toy',preview:true,active:true}));
});

test('every distant category tap mounts its real first viewport in the same render, without idle or network readiness',()=>{
 const h=harness();
 for(const category of ['dresser_plants','wallpapers','tables','outfits','dresser_plants']){
  h.select(category);const pager=h.render();
  assert.equal(pager.props.children.length,categories.length);
  assert.ok(pager.props.children.filter(p=>p.props.children).length<=3);
  const page=pager.props.children[categories.indexOf(category)].props.children;
  assert.equal(page.props.category,category);assert.equal(page.props.items,h.pages[category]);
  const tree=page.type(page.props),list=tree.props.children;
  assert.equal(list.props.data,h.pages[category]);assert.equal(list.props.initialNumToRender,model.shopInitialRows(390,584));
  assert.ok(list.props.initialNumToRender<=4);
 }h.h.unmount();
});

test('Android adjacent grids have real cards before idle work, and revisiting a category never waits for preparation',()=>{
 const h=harness(undefined,'android');
 for(const category of ['wallpapers','tables','dresser_plants','wallpapers']){
  h.select(category);const pager=h.render();
  for(const shell of pager.props.children){
   const page=shell.props.children;if(!page)continue;
   const tree=page.type(page.props);
   assert.ok(tree.props.children,'adjacent grids must not be blank readiness gates');
   assert.equal(tree.props.children.props.data,h.pages[page.props.category]);
   assert.ok(tree.props.children.props.initialNumToRender<=4);
  }
 }h.h.unmount();
});

test('row budget covers viewport without treating 12 cards as 12 rows',()=>{
 for(const [w,h]of [[320,400],[390,584],[430,700],[768,650]]){
  const rows=model.shopInitialRows(w,h);assert.ok(rows<=5);
  assert.ok(rows*((w-56)/3+81)+68>=h);
 }
});
test('recent-page retention is bounded and moves the selected page to the front',()=>{
 let retained=[];for(let i=0;i<20;i++)retained=model.shopRetainedCategories(retained,'cat'+i);
 assert.equal(retained.length,6);assert.equal(retained[0],'cat19');
 const revisit=model.shopRetainedCategories(retained,'cat16');assert.equal(revisit[0],'cat16');
 assert.equal(new Set(revisit).size,6);assert.equal(model.shopRetainedCategories(revisit,'cat16','adjacent').length,6);
});
test('neighbour preparation occurs only at idle and recent real grids survive revisits',async()=>{
 const h=harness();let pager=h.render();assert.equal(pager.props.children.filter(p=>p.props.children).length,1);
 await flush();pager=h.render();assert.ok(pager.props.children[1].props.children);
 h.select('tables');pager=h.render();assert.ok(pager.props.children[0].props.children,'recent page retained');
 await flush();pager=h.render();assert.ok(pager.props.children[3].props.children);
 h.select('wallpapers');pager=h.render();assert.ok(pager.props.children[3].props.children);h.h.unmount();
});
