const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const source='apps/mobile/src/lib/burrow-art-assets.ts';
const imports=Object.fromEntries([...fs.readFileSync(source,'utf8').matchAll(/require\((['"])(.*?)\1\)/g)].map(m=>[m[2],path.resolve(path.dirname(source),m[2])]));
const toys=load(source,imports).BURROW_ART.couple_dolls;
const jsx=(type,props)=>({type,props}),nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
test('all 45 Shop/Decorate preview toys use the same clipped photo/placeholder and geometry as placed Home',()=>{
 const h=hooks(),asset={source:1,width:500,height:500,bounds:[0,0,500,500]},layout=load('apps/mobile/src/lib/burrow-home-layout.ts');
 const {HomeArtScene}=load('apps/mobile/src/components/burrow/home-art-scene.tsx',{
 ...require('./home-pull-test-mocks.cjs'),...require('./burrow-attention-test-mocks.cjs'),
 react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',Text:'Text',Pressable:'Pressable',StyleSheet:{create:x=>x,absoluteFillObject:{}},useWindowDimensions:()=>({width:390,height:844})},
 './burrow-back-button':{BackIcon:'Back'},'./coin-ui':{CoinIcon:'CoinIcon',CoinLabel:'Text'},'@expo/vector-icons':{Feather:'Icon'},
 'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34})},'expo-status-bar':{StatusBar:'Status'},
 './burrow-image':{Image:'Image'},'./room-photo':{RoomPhoto:'RawPhoto'},'./doll-photo-preview':{DollPhotoPreview:'ClippedPhotoPreview'},
 './room-photo-placeholder':{RoomPhotoPlaceholder:'RawPlaceholder'},
 '@/lib/use-burrow-environment':{useBurrowEnvironment:()=>({season:'autumn',period:'day'})},
 '@/lib/burrow-toy-photos':load('apps/mobile/src/lib/burrow-toy-photos.ts'),
 '@/lib/burrow-doll-face':{framePhotoRect:()=>({})},
 '@/lib/burrow-art-assets':{HOME_BACKGROUND_FLOOR:asset,HOME_WINDOW_LANDSCAPES:{autumn:{day:1,night:2}},
 burrowArtFor:()=>asset,burrowArtForItem:(item,category)=>category==='couple_dolls'?toys.find(t=>t.name===item?.title):asset},
 '@/lib/burrow-home-layout':layout,
 });
 for(const toy of toys)for(const withPhoto of [false,true]){
  const item={stable_id:toy.name,title:toy.name,metadata:{slot:'couple_doll'},category:'couple_dolls'};
  const photo={id:'photo',kind:'doll',ownerId:'me',toyId:toy.name};
  const props={slots:{couple_doll:item},photos:withPhoto?[photo]:[],ownerId:'me',balance:0,onSlot(){},onToyInteract(){}};
  const preview=nodes(h.render(()=>HomeArtScene({...props,previewOnly:true}))).filter(n=>n.type==='ClippedPhotoPreview');
  assert.equal(preview.length,1,toy.name);assert.equal(preview[0].props.asset,toy);assert.equal(preview[0].props.photo,withPhoto?photo:undefined);
  assert.equal(preview[0].props.onEditPhoto,undefined,'preview does not open an editor or interactive toy');
  const home=nodes(h.render(()=>HomeArtScene(props))).find(n=>n.type==='ClippedPhotoPreview');
  assert.equal(home.props.asset,preview[0].props.asset);assert.equal(home.props.photo,preview[0].props.photo);
 }
 h.unmount();
});
test('the screenshot BBQ Dad gaps are genuine transparent background; clipped geometry cannot paint them',async()=>{
 const {faceMask}=require('./generate-plushie-face-masks.cjs'),{createRequire}=require('node:module');
 const sharp=createRequire(createRequire(path.resolve('apps/api/package.json')).resolve('next/package.json'))('sharp');
 const item=require('../catalog/burrow-shop-products.json').products.find(p=>p.id==='placeholder_couple_dolls_02');
 const toy={...item.art,source:path.resolve('apps/mobile/assets',item.art.file)},{data,info}=await sharp(toy.source).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const shape=faceMask(data,info.width,info.height,toy.photoBounds);let oldLeak=0;
 const [l,t,r,b]=toy.photoBounds;for(let y=t;y<b;y++)for(let x=l;x<r;x++){
  const p=y*info.width+x;if(data[p*4+3]<16&&!shape.face[p]){oldLeak++;assert.equal(shape.mask[p],0);}
 }
 assert.equal(oldLeak,545,'the old rectangular camera fill covered these background pixels');
});
