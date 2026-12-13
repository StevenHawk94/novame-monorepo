const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript'),{createHash}=require('node:crypto');
const base=process.argv[2],version=process.argv[3];assert.ok(base?.startsWith('/private/tmp/burrow-eas'));assert.match(version??'',/^\d+\.\d+\.\d+$/,'Supply the approved release version');const files=[];
function walk(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())walk(file);else{assert.ok(!entry.isSymbolicLink(),'Unexpected symlink: '+file);files.push(path.relative(base,file));}}}walk(base);
for(const file of files){
 assert.ok(!/^(\.git|\.vercel|\.pnpm-store|\.turbo|tools|docs|outputs|supabase|apps\/admin)\//.test(file),file);
 assert.ok(!/^apps\/mobile\/(ios|android|modules\/adventure-video)\//.test(file),file);
 assert.ok(!file.split('/').some(part=>part==='node_modules'||part==='.next'||part==='.expo'),file);
 assert.ok(!file.split('/').some(part=>part.startsWith('.env')&&part!=='.env.example'),file);
 assert.ok(!/\.(p8|pem|key|p12|mobileprovision|keystore|ipa|apk|aab|log|zip|tsbuildinfo)$/.test(file),file);
 assert.ok(!/firebase-adminsdk|firebase-fcm-service-account|credentials\.json/.test(file),file);
 if(file.startsWith('apps/api/'))assert.equal(file,'apps/api/src/data/burrow-game-room-v1.json');
 assert.deepEqual(fs.readFileSync(path.join(base,file)),fs.readFileSync(file),'Archive bytes differ from current workspace: '+file);
}
for(const required of ['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','apps/mobile/app.json','apps/mobile/eas.json','apps/mobile/metro.config.js','apps/api/src/data/burrow-game-room-v1.json',
 'apps/mobile/package.json','apps/mobile/scripts/verify-shop-capability.cjs','apps/mobile/src/lib/generated/shop-catalog-capability.json','apps/mobile/src/lib/generated/shop-catalog-version.ts',
 'apps/mobile/assets/icon.png','apps/mobile/assets/icon-transparent.png','apps/mobile/assets/notification-icon.png','apps/mobile/assets/branding/manifest.json',
 'apps/mobile/plugins/with-mobile-branding.js','apps/mobile/plugins/branding-assets.cjs',
 'apps/mobile/plugins/with-android-card-motion.js','apps/mobile/plugins/with-android-autolink-inputs.js',
 'apps/mobile/modules/android-activity/android/src/main/java/com/burrow/androidactivity/AndroidActivityModule.kt',
 'apps/mobile/modules/android-scene/android/src/main/java/com/burrow/androidscene/AndroidSceneModule.kt',
 'patches/react-native-screens@4.16.0.patch',
 'patches/react-native-svg@15.12.1.patch',
 'patches/react-native-fbsdk-next@13.4.3.patch',
 'apps/mobile/modules/coin-haptics/ios/CoinHapticsModule.swift','apps/mobile/modules/coin-haptics/android/src/main/java/com/burrow/coinhaptics/CoinHapticsModule.kt',
 'apps/mobile/modules/monster-audio/ios/MonsterAudioModule.swift','apps/mobile/modules/monster-audio/android/src/main/java/com/burrow/monsteraudio/MonsterAudioModule.kt',
 'apps/mobile/modules/tiktok-events/ios/TikTokEventsModule.swift',
 'apps/mobile/modules/widget-sync/ios/WidgetSyncModule.swift'])assert.ok(files.includes(required),'Required archive input missing: '+required);
assert.equal(JSON.parse(fs.readFileSync(path.join(base,'apps/mobile/app.json'),'utf8')).expo.version,version);
assert.equal(JSON.parse(fs.readFileSync(path.join(base,'apps/mobile/package.json'),'utf8')).scripts['eas-build-pre-install'],
 'node scripts/verify-shop-capability.cjs --eas-hook');
const archivedPaths=new Set(files);
const metroResolver=require('../apps/mobile/metro.config.js').resolver.resolveRequest;
const archiveEntries=new Map();
for(const file of files){
 const normalized=file.normalize('NFC');
 assert.ok(!archiveEntries.has(normalized),'Ambiguous Unicode paths in archive: '+file);
 archiveEntries.set(normalized,file);
}
let resolved=0;
for(const file of files.filter(f=>f.startsWith('apps/mobile/')&&/\.(tsx?|jsx?|cjs|mjs)$/.test(f))){
 const ast=ts.createSourceFile(file,fs.readFileSync(path.join(base,file),'utf8'),ts.ScriptTarget.Latest,true);
 function visit(node){let value;
  if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='require'&&node.arguments.length===1&&ts.isStringLiteralLike(node.arguments[0]))value=node.arguments[0].text;
  if(ts.isImportDeclaration(node)&&ts.isStringLiteralLike(node.moduleSpecifier))value=node.moduleSpecifier.text;
  if(value&&/\.(png|jpe?g|gif|webp|avif|heic|svg|wav|mp3|m4a|aac|aiff|mp4|mov|m4v|lottie|ttf|otf|json|dict)$/i.test(value)){
   const target=value.startsWith('@/')?path.join(base,'apps/mobile/src',value.slice(2)):value.startsWith('.')?path.resolve(base,path.dirname(file),value):null;
   if(target){
    const expected=path.relative(base,target);
    if(!archivedPaths.has(expected)){
     const actual=archiveEntries.get(expected.normalize('NFC'));
     const resolvedRequest=metroResolver?.({resolveRequest:(_context,request)=>request},value,'android');
     assert.ok(actual&&resolvedRequest&&path.relative(base,path.resolve(base,path.dirname(file),resolvedRequest))===actual,
      'Archive filename case/Unicode mismatch: '+file+' -> '+value);
    }
    resolved++;
   }
  }ts.forEachChild(node,visit);
 }visit(ast);
}
console.log(JSON.stringify({files:files.length,resolvedAssetReferences:resolved,bytes:files.reduce((n,f)=>n+fs.statSync(path.join(base,f)).size,0),version,rootIgnoreApplied:true,secretsAndLocalOutputsExcluded:true,customNativeModulesIncluded:true,sourceManifest:createHash('sha256').update(files.sort().map(f=>f+':'+createHash('sha256').update(fs.readFileSync(path.join(base,f))).digest('hex')).join('\n')).digest('hex')}));
