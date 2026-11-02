const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),host=process.argv[2],baseApp=process.argv[3];
if(!host?.startsWith('/private/tmp/burrow-photo-recovery-native.')||!baseApp?.endsWith('.app'))throw Error('Isolated native QA host and simulator app required');
const app=host+'/PhotoRecoveryQA.app';fs.cpSync(baseApp,app,{recursive:true});fs.rmSync(app+'/PlugIns',{recursive:true,force:true});
const plist=app+'/Info.plist';
execFileSync('/usr/libexec/PlistBuddy',['-c','Set CFBundleIdentifier com.novame.photorecoveryqa',plist]);
execFileSync('/usr/libexec/PlistBuddy',['-c','Set CFBundleDisplayName Photo Recovery QA',plist]);
for(const key of ['FacebookAutoInitEnabled','FacebookAutoLogAppEventsEnabled','FacebookAdvertiserIDCollectionEnabled']){
 try{execFileSync('/usr/libexec/PlistBuddy',['-c','Set '+key+' false',plist],{stdio:'ignore'});}catch{execFileSync('/usr/libexec/PlistBuddy',['-c','Add '+key+' bool false',plist]);}
}
(async()=>{
 const sharp=require(root+'/apps/api/node_modules/sharp');const fixtures={};
 for(const [key,color]of [['own','#E7A53D'],['partner','#78ABCC'],['newer','#B375C8']])fixtures[key]=(await sharp({create:{width:160,height:160,channels:3,background:color}}).jpeg({quality:80}).toBuffer()).toString('base64');
 fs.writeFileSync(host+'/fixture.js','export default '+JSON.stringify(fixtures));
 const Metro=require(root+'/node_modules/.pnpm/metro@0.83.3/node_modules/metro');
 const config=await Metro.loadConfig({config:root+'/apps/mobile/metro.config.js',cwd:root+'/apps/mobile'});
 config.watchFolders=[...new Set([...config.watchFolders,host])];config.maxWorkers=2;
 const original=config.resolver.resolveRequest;
 config.resolver.resolveRequest=(context,name,platform)=>{
  if(name==='./mmkv'&&context.originModulePath.includes('/shared/storage/'))return{type:'sourceFile',filePath:__dirname+'/native-room-photo-recovery-state.js'};
  if(['./storage','@/lib/storage'].includes(name))return{type:'sourceFile',filePath:__dirname+'/native-room-photo-recovery-state.js'};
  if(name==='./room-photo-recovery-fixture')return{type:'sourceFile',filePath:host+'/fixture.js'};
  if(['./session-lifecycle','@/lib/session-lifecycle','./app-major-update-api'].includes(name))return{type:'sourceFile',filePath:__dirname+'/native-room-photo-recovery-state.js'};
  if(name.startsWith('@babel/runtime/helpers/'))return{type:'sourceFile',filePath:root+'/node_modules/.pnpm/@babel+runtime@7.29.2/node_modules/'+name+'.js'};
  if(name==='@react-native/assets-registry/registry')return{type:'sourceFile',filePath:require('node:module').createRequire(require.resolve('react-native/package.json',{paths:[root+'/apps/mobile']})).resolve(name)};
  if(name==='@react-navigation/native-stack')return{type:'sourceFile',filePath:require('node:module').createRequire(require.resolve('expo-router/package.json',{paths:[root+'/apps/mobile']})).resolve(name)};
  if(name.startsWith('@/'))name=root+'/apps/mobile/src/'+name.slice(2);
  if(name==='react'||name.startsWith('react/'))return{type:'sourceFile',filePath:require.resolve(name,{paths:[root+'/apps/mobile']})};
  return original?original(context,name,platform):context.resolveRequest(context,name,platform);
 };
 const result=await Metro.runBuild(config,{entry:__dirname+'/native-room-photo-recovery-probe.jsx',platform:'ios',dev:false,minify:true,assets:true,bundleOut:app+'/main.jsbundle'});
 const save=require(root+'/node_modules/.pnpm/@react-native+community-cli-plugin@0.81.5/node_modules/@react-native/community-cli-plugin/dist/commands/bundle/saveAssets').default;
 await save(result.assets,'ios',app);execFileSync('/usr/bin/codesign',['--force','--deep','--sign','-',app],{stdio:'ignore'});
 console.log(app);
})().catch(error=>{console.error(error);process.exitCode=1;});
