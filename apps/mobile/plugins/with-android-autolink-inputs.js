const {withSettingsGradle}=require('expo/config-plugins');
const fs=require('fs'),path=require('path');
/** RN's default cache inputs omit pnpm's workspace lock and patch files. A
 * local expo run can otherwise keep compiling a superseded dependency path. */
function updateAutolinkInputs(source,patches=[]){
 const original='ex.autolinkLibrariesFromCommand(expoAutolinking.rnConfigCommand)';
 const marker='// burrow-pnpm-autolink-inputs';
 const inputs=['package.json','react-native.config.js','../../package.json','../../pnpm-lock.yaml',...patches.map(p=>'../../'+p)];
 const replacement=`${marker}\n    ex.autolinkLibrariesFromCommand(expoAutolinking.rnConfigCommand, new File(rootDir, ".."),\n      layout.rootDirectory.dir("../").files(${inputs.map(s=>JSON.stringify(s)).join(', ')}))`;
 if(source.includes(marker))source=source.replace(/\/\/ burrow-pnpm-autolink-inputs\n\s*ex\.autolinkLibrariesFromCommand\(expoAutolinking\.rnConfigCommand, new File\(rootDir, "\.\."\),\n\s*layout\.rootDirectory\.dir\("\.\.\/"\)\.files\([^\n]*\)\)/,original);
 if(!source.includes(original))throw Error('Android autolinking template changed; review cache inputs before building.');
 return source.replace(original,replacement);
}
module.exports=config=>withSettingsGradle(config,mod=>{
 if(mod.modResults.language!=='groovy')throw Error('Burrow autolinking requires the reviewed Groovy settings template.');
 const root=path.resolve(mod.modRequest.projectRoot,'../..');
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
 mod.modResults.contents=updateAutolinkInputs(mod.modResults.contents,Object.values(manifest.pnpm?.patchedDependencies??{}));
 return mod;
});
module.exports.updateAutolinkInputs=updateAutolinkInputs;
