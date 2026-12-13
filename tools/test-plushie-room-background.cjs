const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {load}=require('./lifecycle-test-utils.cjs');
const model=load('apps/mobile/src/lib/burrow-home-layout.ts');
const registry='apps/mobile/src/lib/burrow-art-assets.ts';
const art=load(registry,Object.fromEntries([...fs.readFileSync(registry,'utf8').matchAll(/require\((['"])(.*?)\1\)/g)].map(m=>[m[2],path.resolve(path.dirname(registry),m[2])])));
const jsx=(type,props)=>({type,props});
const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
const {PlushieRoomBackground}=load('apps/mobile/src/components/burrow/plushie-room-background.tsx',{
 'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'react-native':{View:'View',StyleSheet:{absoluteFillObject:{position:'absolute',top:0,left:0,right:0,bottom:0}}},
 '@/lib/burrow-art-assets':art,'@/lib/burrow-home-layout':model,'./burrow-image':{Image:'Image'},
});
const find=(tree,name)=>nodes(tree).find(n=>n.props?.testID===`plushie-room-${name}`);
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} ≈ ${expected}`);

test('Plushie background shares the Home scene scale and screen coordinates across viewport and safe-area sizes',()=>{
 const {HOME_WALLPAPER_LAYOUT:wallpaper}=model;
 const {floor}=model.homeBackgroundLayout();
 for(const [width,height,topInset,safeBottom] of [[320,568,88,0],[390,844,115,34],[430,932,130,34],[360,804,92,48],[320,1000,115,24],[560,744,88,20]]){
  const tab=model.homeTabBarHeight(width,safeBottom);
  const home=model.homeArtLayout(width,height-tab,tab);
  const tree=PlushieRoomBackground({width,height,topInset});
  assert.equal(tree.props.pointerEvents,'none');
  assert.equal(tree.props.style[1].top,topInset);
  const canvasTop=height-home.artHeight;
  for(const [name,box] of [['wallpaper',wallpaper],['floor',floor]]){
   const style=find(tree,name).props.style;
   near(style.left,home.left+box.x*home.scale);
   near(height-style.bottom-style.height,canvasTop+box.y*home.scale);
   near(style.width,box.width*home.scale);near(style.height,box.height*home.scale);
  }
  const wall=find(tree,'wallpaper').props.style,floorStyle=find(tree,'floor').props.style;
  near(floorStyle.bottom,0);
  assert.equal(floorStyle.top,undefined,'native route height may differ from the logical window');
  assert.ok(wall.bottom<floorStyle.bottom+floorStyle.height,'the wallpaper covers the seam through the floor alpha margin');
  assert.equal(nodes(tree).some(n=>n.props?.contentFit==='cover'),home.left>0||canvasTop+wallpaper.y*home.scale>topInset);
 }
});

test('background uses the Home floor, the active wallpaper and the same default fallback',()=>{
 const base={width:390,height:844,topInset:115};
 const draw=item=>PlushieRoomBackground({...base,wallpaper:item});
 const def=draw();
 assert.equal(find(def,'floor').props.source,art.HOME_BACKGROUND_FLOOR.source);
 assert.equal(find(def,'wallpaper').props.source,art.burrowArtFor('wallpapers').source);
 for(const ordinal of [2,3,5]){
  const selected={category:'wallpapers',metadata:{artOrdinal:ordinal}};
  const selectedWall=find(draw(selected),'wallpaper');
  assert.equal(selectedWall.props.source,art.burrowArtForItem(selected,'wallpapers').source);
  assert.deepEqual(selectedWall.props.style,find(def,'wallpaper').props.style);
 }
});
