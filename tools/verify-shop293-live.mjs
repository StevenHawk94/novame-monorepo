// Public Admin images only. No account login, private media or user mutation.
import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
const run=promisify(execFile),manifest=JSON.parse(fs.readFileSync('catalog/burrow-shop-products.json')),admin=JSON.parse(fs.readFileSync('apps/admin/src/generated/shop-art.json'));
const products=manifest.products.filter(p=>p.art&&['cabinets','light_strings','couple_dolls'].includes(p.category));
const urls=[...new Set(products.map(p=>admin.products[p.id].preview.url))];let cursor=0,verified=0;
await Promise.all(Array.from({length:4},async()=>{while(cursor<urls.length){const url=urls[cursor++];
 const {stdout}=await run('curl',['--silent','--show-error','--fail','--connect-timeout','10','--max-time','35','--retry','1','https://novame-monorepo-admin.vercel.app'+url],{encoding:'buffer',maxBuffer:4*1024*1024});
 assert.equal('/shop-art/'+createHash('sha256').update(stdout).digest('hex').slice(0,24)+'.webp',url);verified++;
}}));
const result={checkedAt:new Date().toISOString(),origin:'https://novame-monorepo-admin.vercel.app',products:products.length,uniqueImages:urls.length,verified,byteIdentical:true,publicReadOnly:true};
const report=process.argv.find(a=>a.startsWith('--report='))?.slice(9);if(report)fs.writeFileSync(report,JSON.stringify(result,null,2));console.log(JSON.stringify(result));
