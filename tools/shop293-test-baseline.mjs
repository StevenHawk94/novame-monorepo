// Frozen pre-refresh catalog for testing historical migrations 279/283, not a
// runtime offer source. Future products must not silently alter those fixtures.
import fs from 'node:fs';
export function preShop293Release(){
 const approved=JSON.parse(fs.readFileSync('catalog/approvals/shop-art-refresh-2026-10-30.json')),
 current=JSON.parse(fs.readFileSync('catalog/generated/shop-catalog-release.json')),
 before=JSON.parse(fs.readFileSync('tools/fixtures/shop293-before-catalog.json'));
 return {...current,release:Object.keys(approved.oldClients).at(-1),clients:approved.oldClients,products:current.products.filter(p=>!approved.newIds.includes(p.id)).map(p=>{
  const b=before.find(r=>r.id===p.id)?.row;return b?{...p,status:b.status,asset:b.asset,metadata:b.metadata,seed:{price:b.price,plusOnly:b.plus_only,tradable:b.tradable}}:p;
 })};
}
