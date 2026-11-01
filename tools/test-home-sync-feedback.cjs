const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./lifecycle-test-utils.cjs');
const model=load('apps/mobile/src/lib/home-sync-feedback.ts');
const jsx=(type,props)=>({type,props});
function harness(){let state={data:{profile:{id:'A'}},error:'request_timeout',errorOrigin:'read',syncError:'request_timeout',syncFailures:1,loading:false,busy:false},owner='A';const calls=[];
 const {HomeSyncFeedback}=load('apps/mobile/src/components/burrow/home-sync-feedback.tsx',{
  'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',Text:'Text',Pressable:'Pressable',StyleSheet:{create:x=>x}},
  '@/lib/burrow-store':{useBurrowSelector:select=>select(state),refreshBurrow:options=>calls.push(options),burrowErrorMessage:code=>'message:'+code},
  '@/lib/home-sync-feedback':model,'@/lib/session-lifecycle':{sessionUserId:()=>owner},
 });return{render:HomeSyncFeedback,calls,set:patch=>{state={...state,...patch};},owner:id=>{owner=id;}};
}
test('first recoverable read failure is invisible; consecutive failures show a small inline retry, not an overlay or alert',()=>{
 const h=harness();assert.equal(h.render(),null);h.set({syncFailures:2});const tree=h.render();
 assert.equal(tree.props.testID,'home-sync-notice');assert.equal(tree.props.accessibilityRole,undefined);
 assert.equal(tree.props.style[1].flexDirection,'row');assert.equal(tree.props.style[1].paddingVertical,4);
 assert.equal(tree.props.children[0].props.children,'Couldn’t refresh your room. We’ll keep trying.');
 const button=tree.props.children[1];assert.equal(button.props.accessibilityState.disabled,false);button.props.onPress();
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].silent,true,'retry does not make the cached Home a loading screen');
 h.set({syncError:null,syncFailures:0,error:null,errorOrigin:null});assert.equal(h.render(),null);
});
test('no-cache, non-recoverable and command errors stay visible and retryable; cache from another owner cannot suppress recovery',()=>{
 for(const patch of [{data:null},{errorOrigin:'action'},{error:'not_paired',syncError:'not_paired'},{error:'auth_refresh_failed'}]){
  const h=harness();h.set(patch);const tree=h.render();assert.equal(tree.props.testID,'home-read-error');assert.equal(tree.props.accessibilityRole,'alert');
  tree.props.children[1].props.onPress();assert.equal(h.calls[0].silent,false);
 }
 const h=harness();h.owner('C');assert.equal(h.render().props.testID,'home-read-error');
});
test('loading and busy only disable the recovery button; no new global wait, timer, overlay or private-content bypass',()=>{
 const h=harness();h.set({syncFailures:2,loading:true});assert.equal(h.render().props.children[1].props.disabled,true);
 const component=fs.readFileSync('apps/mobile/src/components/burrow/home-sync-feedback.tsx','utf8');
 assert.doesNotMatch(component,/setTimeout|setInterval|Modal|ScreenOverlay|pointerEvents|pairAccessVerified\s*=/);
 const host=fs.readFileSync('apps/mobile/src/components/burrow/burrow-screen.tsx','utf8');
 assert.match(host,/section==='home'\?\(!roomGuide&&<HomeSyncFeedback\/>\):error&&/,'other pages keep their original error presentation; first-Home guide owns its two copy blocks');
});
