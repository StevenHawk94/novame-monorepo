const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
const jsx=(type,props)=>({type,props}),nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
test('plushie shared editor uses exact current costume and expanded mask; OS close cannot interrupt local save',()=>{
 const h=hooks();let cancelled=0;const toy={source:77,width:600,height:600},mask={path:'M0 0 Z',edgePath:'M1 1 Z'};
 const {PlushiePhotoCropper}=load('apps/mobile/src/components/burrow/plushie-photo-cropper.tsx',{
 react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'@/components/layout/app-modal':{AppModal:'Modal'},'./photo-adjuster':{PhotoAdjuster:'Adjuster'},
 '@/lib/burrow-doll-face':{dollFaceBounds:()=>[200,150,400,350]},'@/lib/plushie-face-mask':{plushieFaceMask:()=>mask}});
 const tree=h.render(()=>PlushiePhotoCropper({asset:{uri:'photo',width:1200,height:800},toy,onCancel:()=>cancelled++,onConfirm:async()=>{}}));
 const editor=nodes(tree).find(n=>n.type==='Adjuster');assert.equal(editor.props.aspect,1);assert.equal(editor.props.decoration.source,77);
 assert.deepEqual([...editor.props.decoration.bounds],[200,150,400,350]);assert.equal(editor.props.decoration.path,mask.path);assert.equal(editor.props.decoration.edgePath,mask.edgePath);
 editor.props.onBusyChange(true);tree.props.onRequestClose();assert.equal(cancelled,0);editor.props.onBusyChange(false);tree.props.onRequestClose();assert.equal(cancelled,1);h.unmount();
});
