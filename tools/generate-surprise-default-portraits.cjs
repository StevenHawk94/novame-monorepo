// Current Surprise uses one supplied transparent head, never frame composites.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const root=path.resolve(__dirname,'..');const sharp=createRequire(path.join(root,'apps/api/package.json'))('sharp');
async function generate(check=false){
 const source='apps/mobile/assets/burrow-webp/surprise-room/default-face.webp',meta=await sharp(path.join(root,source)).metadata();
 if(!meta.hasAlpha||meta.width>1024||meta.height>1024)throw Error('Default head must be a bounded transparent image');
 const registry="// One bundled public default head; no retired frame assets or private photos.\nimport {SURPRISE_DEFAULT_FACE} from './surprise-frame-assets';\nexport const surpriseDefaultPortrait=(_frame:string)=>SURPRISE_DEFAULT_FACE;\n";
 const file=path.join(root,'apps/mobile/src/lib/surprise-default-portraits.ts');
 if(check){if(fs.readFileSync(file,'utf8')!==registry)throw Error('Stale default head registry');}else fs.writeFileSync(file,registry);
 return{count:1,bytes:fs.statSync(path.join(root,source)).size};
}
module.exports={generate};if(require.main===module)generate(process.argv.includes('--check')).then(console.log).catch(e=>{console.error(e);process.exitCode=1;});
