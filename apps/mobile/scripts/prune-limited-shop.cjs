// EAS runs this in the isolated build checkout before Metro collects require() assets.
const { readFileSync, writeFileSync, renameSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const campaigns = [{slug:'holiday-2026', lastDeadline:'2026-12-29T00:00:00Z'}]; // Dec 28 noon in UTC−12.
async function prune(root, now, download) {
  for (const {slug,lastDeadline} of campaigns) {
    if (now < Date.parse(lastDeadline)) continue;
    const path = join(root,'src/lib/limited-shop-bundles',slug+'.ts');
    const previous = readFileSync(path,'utf8');
    const hashes = [...previous.matchAll(/'([0-9a-f]{64})': require\(/g)].map(match=>match[1]);
    if (!hashes.length) {
      if (previous.includes('require(')) throw Error('Unknown limited shop bundle format: '+slug);
      continue;
    }
    for (const hash of hashes) {
      const response = await download('https://media.novameapp.com/burrow/limited-shop/'+hash+'.webp');
      if (!response.ok || createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex')!==hash)
        throw Error('Cannot verify archived artwork: '+hash);
    }
    const next="import type { ImageSource } from 'expo-image';\nexport const holidayShopBanner: ImageSource | undefined = undefined;\nexport const limitedShopBundle: Record<string, ImageSource | undefined> = {};\n";
    writeFileSync(path+'.tmp',next);
    renameSync(path+'.tmp',path);
    console.log('Removed '+hashes.length+' bundled references for '+slug);
  }
}
module.exports={prune};
if(require.main===module)prune(join(__dirname,'..'),Date.now(),fetch).catch(error=>{console.error(error);process.exitCode=1;});
