const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
test('announcement upload uses the derivative MIME in presign, HTTP fallback and body, without rewriting existing rows',()=>{
 const page=require('node:fs').readFileSync('apps/admin/src/app/admin/announcements/page.tsx','utf8');
 assert.match(page,/prepareAnnouncementImage\(imageFile\)/);assert.match(page,/contentType: displayImage.type/);
 assert.match(page,/'Content-Type': presign.contentType \|\| displayImage.type/);assert.match(page,/body: displayImage/);
});
function harness({width=3600,height=2400,size=2000000,type='image/png',outputType='image/webp',outputSize=120000,decodeError=false}={}){
 const calls=[],canvas={width:0,height:0,getContext:()=>({drawImage:(...v)=>calls.push(['draw',...v.slice(1)]),fillRect:()=>calls.push(['matte'])}),toBlob(fn,type,q){calls.push(['encode',type,q]);fn({type:outputType,size:outputSize});}};
 const api=load('apps/admin/src/lib/announcement-image.ts',{}, {Image:class{naturalWidth=width;naturalHeight=height;async decode(){if(decodeError)throw Error('bad image');}},
  URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL:u=>calls.push(['revoke',u])},document:{createElement:()=>canvas},File:class{constructor(parts,name,options){this.size=parts[0].size;this.type=options.type;this.name=name;}}});
 const input={size,type};return{api,calls,canvas,input};
}
test('large announcement is proportionally resized to 1200px and uploaded as a lightweight WebP',async()=>{
 const h=harness(),image=await h.api.prepareAnnouncementImage(h.input);assert.equal(image.type,'image/webp');assert.equal(image.size,120000);
 assert.equal(h.canvas.width,1200);assert.equal(h.canvas.height,800);assert.equal(h.calls.at(-1)[0],'revoke');
});
test('small original is not enlarged or replaced by a larger encoding; encode/decode failures release resources',async()=>{
 const h=harness({width:400,height:300,size:20000});assert.equal(await h.api.prepareAnnouncementImage(h.input),h.input);assert.equal(h.canvas.width,400);
 const bad=harness({decodeError:true});await assert.rejects(bad.api.prepareAnnouncementImage(bad.input));assert.equal(bad.calls.at(-1)[0],'revoke');
 await assert.rejects(h.api.prepareAnnouncementImage({type:'image/svg+xml',size:10}));
});
test('oversized encoded WebP gets one bounded quality retry; browsers without WebP have a white-frame compatible fallback',async()=>{
 const h=harness({outputSize:700000});await h.api.prepareAnnouncementImage(h.input);assert.equal(h.calls.filter(x=>x[0]==='encode').length,2);
 const p=harness({outputType:'image/png',outputSize:700000});await p.api.prepareAnnouncementImage(p.input);assert.ok(p.calls.some(x=>x[0]==='matte'));assert.equal(p.calls.filter(x=>x[0]==='encode').at(-1)[1],'image/jpeg');
});
