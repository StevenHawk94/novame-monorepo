const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
test('clean cloud AppCheckCore 11.3.2 dependency retains RecaptchaInterop module maps, preserves Google auth and is idempotent',()=>{
 let source="target 'Burrow' do\n  use_expo_modules!\n  pod 'RecaptchaInterop', :modular_headers => true\n  pod 'CustomDependency', :path => '../custom'\nend\n";
 const plugin=load('apps/mobile/plugins/with-ios-modular-headers.js',{
  'expo/config-plugins':{withDangerousMod:(config,[_platform,run])=>run(config)},
  fs:{readFileSync:()=>source,writeFileSync:(_path,value)=>{source=value;}},path:require('node:path'),
 });
 const config={modRequest:{platformProjectRoot:'/isolated-ios'}};
 plugin(config);assert.match(source,/pod 'RecaptchaInterop', :modular_headers => true/);
 assert.match(source,/pod 'GoogleUtilities', :modular_headers => true/);
 assert.match(source,/use_expo_modules!/);
 assert.match(source,/pod 'CustomDependency', :path => '\.\.\/custom'/);assert.doesNotMatch(source,/^\s*use_modular_headers!/m);
 const once=source;plugin(config);assert.equal(source,once);
});
test('a freshly generated Podfile gets both Google dependency module maps without changing React/Expo linkage',()=>{
 for(const original of ["target 'Burrow' do\n  use_expo_modules!\n  use_react_native!\nend\n","\ntarget 'Burrow' do\n  use_react_native!\nend\n"]){
  let source=original;const plugin=load('apps/mobile/plugins/with-ios-modular-headers.js',{
   'expo/config-plugins':{withDangerousMod:(config,[_platform,run])=>run(config)},
   fs:{readFileSync:()=>source,writeFileSync:(_path,value)=>{source=value;}},path:require('node:path'),
  });
  const config={modRequest:{platformProjectRoot:'/isolated-ios'}};plugin(config);
  for(const name of ['GoogleUtilities','RecaptchaInterop'])assert.equal((source.match(new RegExp("pod '"+name+"', :modular_headers => true",'g'))??[]).length,1,name);
  assert.match(source,/use_react_native!/);assert.doesNotMatch(source,/^\s*use_modular_headers!|use_frameworks!/m);
  const once=source;plugin(config);assert.equal(source,once);
 }
});
