const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, hooks, deferred, flush, clock } = require('./lifecycle-test-utils.cjs');

const jsx = (type, props, key) => ({ type, props, key });
const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes)
  : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];

for(const [platform,kind] of [['ios','doll'],['android','doll'],['android','frame']])test(`${platform} ${kind} camera serializes lens switches, preserves crop flow and acknowledges the shutter immediately`, async () => {
  const h = hooks(), picture = deferred(), timer = clock();
  let vibration = 0, saved = 0, closed = 0;
  const { RoomPhotoEditor } = load('apps/mobile/src/components/burrow/room-photo.tsx', {
    react: h.react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Platform:{OS:platform},ActivityIndicator: 'ActivityIndicator', AppState:{currentState:'active',addEventListener:()=>({remove(){}})}, Alert: { alert() {} }, Modal: 'Modal',
      PanResponder: { create: () => ({ panHandlers: {} }) }, Pressable: 'Pressable', ScrollView: 'ScrollView',
      StyleSheet: { create: value => value, absoluteFillObject: {} }, Text: 'Text', View: 'View',
      useWindowDimensions: () => ({ width: 390, height: 844 }) },
'./burrow-image': { Image: 'Image' }, 'expo-image': { Image: 'Image' }, 'expo-image-picker': {}, 'expo-router': { useFocusEffect() {} },
    './room-photo-placeholder': { RoomPhotoPlaceholder: 'PhotoPlaceholder' },
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},'expo-camera': { CameraView: 'CameraView', useCameraPermissions: () => [{ granted: true }, async () => ({ granted: true })] },
    'expo-crypto': { randomUUID: () => 'photo-key' },
    'expo-image-manipulator': { SaveFormat: { JPEG: 'jpeg' }, manipulateAsync: async () => ({ uri: 'processed', base64: 'jpeg-bytes' }) },
    '@/lib/app-major-update-api': { saveRoomPhoto: async (...args) => { assert.equal(args[6], 'toy-A'); return { photoId: 'saved-photo', photo: { id: 'saved-photo', ownerId: 'me', kind: 'doll', toyId:'toy-A', updatedAt: '2026-10-05T12:00:00Z' } }; } },
    '@/lib/burrow-room-photo-cache': { cachedRoomPhotoUri: () => null, loadRoomPhoto: async () => '', keepRoomPhotoPreview: async () => '', invalidateRoomPhotoCache() {} },
    '@/lib/burrow-store': { enqueueFramePhoto:async()=>{},enqueuePlushiePhoto:async()=>{},setBurrowPhotoLocally() {}, scheduleBurrowRefresh() {}, refreshBurrow: async () => {}, refreshBurrowAfterCurrent: async () => {}, getBurrowSnapshot: () => ({ data: { roomPhotos: [] } }) },
    '@/lib/burrow-photo-drafts': { readPhotoDraft: () => null, persistPhotoDraft() {}, removePhotoDraft() {} },
    '@/lib/burrow-doll-face': { dollFaceBounds: () => [100, 100, 300, 300], dollFaceRect: () => ({}) },
    '@/lib/room-photo-errors': load('apps/mobile/src/lib/room-photo-errors.ts'),
    '@/lib/room-photo-crop': load('apps/mobile/src/lib/room-photo-crop.ts'),
    '@/lib/burrow-toy-photos': load('apps/mobile/src/lib/burrow-toy-photos.ts'),
    '@/lib/haptics': { haptics: { medium: async () => { vibration++; } } },
    '@/lib/session-lifecycle': { sessionEpoch: () => 1, subscribeSessionIdentity: () => () => {} },
    './burrow-back-button': { BurrowBackButton: 'BurrowBackButton' },
    './frame-photo-cropper': { FramePhotoCropper: 'FramePhotoCropper' },
  }, timer.globals);
  const toyAsset={source:1,width:600,height:600,bounds:[0,0,600,600]};
  const render = () => h.render(() => RoomPhotoEditor({ data: { profile: { id: 'me' }, roomPhotos: [] }, ownerId: 'me',
    kind, toyId:kind==='doll'?'toy-A':undefined, toyAsset:kind==='doll'?toyAsset:undefined,
    initialSource: 'camera', captureOnly: kind==='doll', onSaved: () => saved++, onClose: () => closed++ }));
  let tree = render();if(kind==='frame'){timer.advance(280);await flush();tree=render();}
  let canvas;
  if(kind==='doll')for(const bounds of [[0,0,600,600],[100,20,500,590],[230,80,360,560]]){
    toyAsset.bounds=bounds;tree=render();
    const image=nodes(tree).find(node=>node.type==='Image'&&node.props.source===1);
    const box=JSON.parse(JSON.stringify(image.props.style[1]));canvas??=box;assert.deepEqual(box,canvas);
    assert.equal(box.width,box.height);
  }
  toyAsset.bounds=[0,0,600,600];tree=render();
  let cam=nodes(tree).find(node=>node.type==='CameraView');cam.props.onCameraReady();tree=render();const firstKey=cam.key;
  for(let i=0;i<4;i++){
    const old=nodes(tree).find(node=>node.type==='CameraView'),flip=nodes(tree).find(node=>node.props?.accessibilityLabel==='Flip camera').props.onPress;
    flip();flip();tree=render();cam=nodes(tree).find(node=>node.type==='CameraView');
    assert.equal(cam.props.facing,(i%2===0)!==(kind==='frame')?'back':'front');
    if(platform==='android')assert.equal(cam.key,firstKey,'CameraX owner survives facing changes');
    old.props.onCameraReady();tree=render();assert.equal(nodes(tree).find(node=>node.props?.accessibilityLabel==='Take photo').props.disabled,true,'stale lens readiness is ignored');
    cam=nodes(tree).find(node=>node.type==='CameraView');cam.props.onCameraReady();tree=render();
  }
  nodes(tree).find(node => node.type === 'CameraView').props.ref.current = { takePictureAsync: () => picture.promise };
  nodes(tree).find(node => node.type === 'CameraView').props.onCameraReady();tree=render();
  nodes(tree).find(node => node.props?.accessibilityLabel === 'Take photo').props.onPress();
  tree = render();
  assert.equal(vibration, 1);
  assert.equal(nodes(tree).find(node => node.props?.accessibilityLabel === 'Take photo').props.disabled, true);
  assert.ok(nodes(tree).some(node => node.props?.children === 'Processing your photo...'));
  picture.resolve({ uri: 'captured', width: 600, height: 600 });
  await flush(); await flush();
  if(kind==='frame'){tree=render();const cropper=nodes(tree).find(node=>node.type==='FramePhotoCropper');assert.equal(cropper.props.asset.uri,'captured');assert.equal(saved,0);assert.equal(closed,0);await cropper.props.onConfirm({originX:0,originY:0,width:201,height:290});tree=render();nodes(tree).find(node=>node.props?.label==='Save / retry photo').props.onPress();await flush();}
  assert.equal(saved, 1); assert.equal(closed, 1);h.unmount();
});
