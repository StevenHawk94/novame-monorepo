const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load, hooks, deferred, flush } = require('./lifecycle-test-utils.cjs');
const crop = load('apps/mobile/src/lib/room-photo-crop.ts');
const registryFile = 'apps/mobile/src/lib/burrow-art-assets.ts';
const imports = Object.fromEntries([...fs.readFileSync(registryFile, 'utf8').matchAll(/require\((['"])(.*?)\1\)/g)]
  .map(m => [m[2], path.resolve(path.dirname(registryFile), m[2])]));
const art = load(registryFile, imports);
const { framePhotoRect } = load('apps/mobile/src/lib/burrow-doll-face.ts', { './burrow-art-assets': art, './room-photo-crop': crop,
  './plushie-face-paint-bounds':load('apps/mobile/src/lib/plushie-face-paint-bounds.ts',{'./generated/plushie-face-masks.json':require('../apps/mobile/src/lib/generated/plushie-face-masks.json')}) });
const layout = load('apps/mobile/src/lib/burrow-home-layout.ts');

test('all ten frame variants have identical 201:290 photo sizes and positions in Home/preview', () => {
  assert.equal(art.BURROW_ART.frames.length, 10);
  for (const scale of [.35, .5, 1]) {
    let baseline;
    for (const frame of art.BURROW_ART.frames) {
      assert.equal(frame.width, 500);
      assert.equal(frame.height, 500);
      assert.deepEqual(Array.from(frame.photoBounds), [150, 128, 351, 418]);
      const box = layout.homeAnchoredBox(frame, layout.HOME_FRAME_PLACEMENT, scale);
      const inset = framePhotoRect(frame);
      const photo = {
        left: box.left + parseFloat(inset.left) / 100 * box.width,
        top: box.top + parseFloat(inset.top) / 100 * box.height,
        width: parseFloat(inset.width) / 100 * box.width,
        height: parseFloat(inset.height) / 100 * box.height,
      };
      baseline ??= photo;
      assert.deepEqual(photo, baseline);
      assert.ok(Math.abs(photo.width / photo.height - crop.FRAME_PHOTO_ASPECT) < 1e-10);
    }
  }
});

test('Shop and Collection thumbnails use the same frame envelope', () => {
  for (const file of ['burrow-shop', 'burrow-screen']) {
    assert.match(fs.readFileSync(`apps/mobile/src/components/burrow/${file}.tsx`, 'utf8'), /item.category\s*===\s*'frames'\s*\?\s*FRAME_ART_REFERENCE_BOUNDS\s*:\s*asset.bounds/);
  }
  assert.deepEqual(Array.from(crop.FRAME_ART_REFERENCE_BOUNDS), Array.from(art.BURROW_ART.frames[0].bounds));
});

const jsx = (type, props) => ({ type, props });
const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];
test('frame editor uses the shared 201:290 viewport and stays in the existing window; OS close is guarded during save',()=>{
 const h=hooks();let cancels=0;const {FramePhotoCropper}=load('apps/mobile/src/components/burrow/frame-photo-cropper.tsx',{
 react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',StyleSheet:{absoluteFill:{}}},
 '@/components/layout/app-modal':{AppModal:'Modal'},'./photo-adjuster':{PhotoAdjuster:'Adjuster'},'@/lib/room-photo-crop':crop});
 const props={asset:{uri:'photo',width:1200,height:800},onCancel:()=>cancels++,onConfirm:async()=>{}};
 let tree=h.render(()=>FramePhotoCropper(props)),editor=nodes(tree).find(n=>n.type==='Adjuster');
 assert.equal(editor.props.aspect,201/290);assert.equal(editor.props.decoration,undefined);
 editor.props.onBusyChange(true);tree.props.onRequestClose();assert.equal(cancels,0);
 editor.props.onBusyChange(false);tree.props.onRequestClose();assert.equal(cancels,1);
 tree=h.render(()=>FramePhotoCropper({...props,embedded:true}));assert.equal(tree.type,'View');assert.equal(nodes(tree).some(n=>n.type==='Modal'),false);
 assert.equal(crop.FRAME_PHOTO_OUTPUT_SIZE.width*290,crop.FRAME_PHOTO_OUTPUT_SIZE.height*201);h.unmount();
});
