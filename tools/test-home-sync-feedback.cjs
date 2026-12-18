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
test('Home stays quiet for all temporary failures including empty cache, retries, and operations from another screen',()=>{
 const h=harness();
 for(const error of ['network_error','Internal error','request_timeout','major_update_bootstrap_failed','offline','gateway_timeout']){
  for(const data of [null,{profile:{id:'A'}},{profile:{id:'C'}}]){
   for(const errorOrigin of ['read','action'])for(const syncFailures of [1,2,10]){
    h.set({error,errorOrigin,data,syncError:error,syncFailures});assert.equal(h.render(),null);
   }
  }
 }
 h.set({errorOrigin:'action',error:'insufficient_balance',syncError:null});assert.equal(h.render(),null);
 assert.equal(h.calls.length,0);
 h.set({syncError:null,syncFailures:0,error:null,errorOrigin:null});assert.equal(h.render(),null);
});
test('confirmed access and authentication failures retain an accessible recovery path, including on silent refresh',()=>{
 for(const error of ['not_paired','Unauthorized','auth_refresh_failed','feature_disabled']){
  const h=harness();h.set({error,syncError:error});const tree=h.render();assert.equal(tree.props.testID,'home-read-error');assert.equal(tree.props.accessibilityRole,'alert');
  tree.props.children[1].props.onPress();assert.equal(h.calls[0].silent,false);
  h.set({error:null,errorOrigin:null});assert.equal(h.render().props.testID,'home-read-error');
 }
});
test('loading and busy only disable the recovery button; no new global wait, timer, overlay or private-content bypass',()=>{
 const h=harness();h.set({error:'Unauthorized',loading:true});assert.equal(h.render().props.children[1].props.disabled,true);
 const component=fs.readFileSync('apps/mobile/src/components/burrow/home-sync-feedback.tsx','utf8');
 assert.doesNotMatch(component,/setTimeout|setInterval|Modal|ScreenOverlay|pointerEvents|pairAccessVerified\s*=/);
 const host=fs.readFileSync('apps/mobile/src/components/burrow/burrow-screen.tsx','utf8');
 assert.match(host,/section==='home'\?\(!roomGuide&&<HomeSyncFeedback\/>\):error&&/,'other pages keep their original error presentation; first-Home guide owns its two copy blocks');
});
