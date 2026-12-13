const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {load}=require('./lifecycle-test-utils.cjs');
const sharp=require(require.resolve('sharp',{paths:['./apps/api']}));
const {galleryFloorMarks,galleryFloorPaths}=load('apps/mobile/src/lib/gallery-floor.ts');
const reference=fs.readFileSync('tools/fixtures/gallery-floor-reference.js','utf8');
function referenceMarks(theme,origin){
 const marks=[],context={fillStyle:'',globalAlpha:1,fillRect(x,y,width){marks.push({x:x+origin,y,width,color:this.fillStyle,opacity:this.globalAlpha});}};
 vm.runInNewContext(reference+';paintFloor();',{currentTheme:theme,currentScale:1,scroller:{scrollLeft:origin*2+40},floor:{width:255,style:{}},floorContext:context,floorWindow:undefined,paintedFloorTheme:undefined});
 return marks;
}
function pixel(marks,x,y){
 let rgb=[0,0,0];
 for(const m of marks)if(m.y===y&&x>=m.x&&x<m.x+m.width){
  const color=m.color.slice(1).match(/../g).map(n=>parseInt(n,16));rgb=color.map((c,i)=>Math.round(c*m.opacity+rgb[i]*(1-m.opacity)));
 }
 return rgb;
}
for(const theme of ['ruby','forest','midnight','peach','coast']){
 test(`${theme}: native batched SVG matches original HTML Canvas floor pixels`,async()=>{
  for(const origin of [0,24,192,432]){
   const marks=referenceMarks(theme,origin),paths=galleryFloorPaths(theme,origin,255);
   assert.ok(paths.length<32,'floor uses a bounded number of native vector nodes');
   const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="255" height="84" viewBox="${origin} 0 255 84">${paths.map(p=>`<path d="${p.d}" fill="${p.color}" opacity="${p.opacity}"/>`).join('')}</svg>`;
   const raster=await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
   for(let y=0;y<84;y++)for(let x=0;x<255;x++){
    const expected=pixel(marks,origin+x+.5,y);
    for(let c=0;c<3;c++)assert.ok(Math.abs(raster[(y*255+x)*3+c]-expected[c])<=1,`${theme} origin=${origin} pixel=${x},${y},${c}`);
   }
  }
 });
 test(`${theme}: fractional phone-page boundaries preserve world pattern across repeated pages`,()=>{
  const width=211.378;
  const whole=galleryFloorMarks(theme,0,width*8);
  for(let page=0;page<8;page++){
   const origin=width*page,part=galleryFloorMarks(theme,origin,width);
   for(let y=0;y<84;y++)for(const x of [origin+.001,origin+.5,origin+width/2,origin+width-.5,origin+width-.001])assert.deepEqual(pixel(part,x,y),pixel(whole,x,y));
  }
 });
}

test('short floors clip and tall floors extend all five themes at the same pixel scale',()=>{
 for(const theme of ['ruby','forest','midnight','peach','coast']){
  const base=galleryFloorMarks(theme,0,255),tall=galleryFloorMarks(theme,0,255,131);
  assert.deepEqual(tall.filter(m=>m.y<84),base);
  assert.deepEqual(galleryFloorMarks(theme,0,255,57).filter(m=>m.y<57),base.filter(m=>m.y<57));
  const rows=new Set(tall.filter(m=>m.layer===0).map(m=>m.y));
  for(let y=0;y<131;y++)assert.ok(rows.has(y));
 }
});

const {galleryWallPaths}=load('apps/mobile/src/lib/gallery-wall.ts');
const {galleryScene}=load('apps/mobile/src/lib/gallery-model.ts');
const {galleryThemes}=load('apps/mobile/src/lib/gallery-theme.ts',{react:{createContext:x=>x}});
for(const [theme,colors] of Object.entries(galleryThemes)){
 test(theme+': wall keeps its board pitch across different heights and clipped pages',async()=>{
  for(const [w,h] of [[320,460],[390,739],[430,910]]){
   const {scale,wallHeight}=galleryScene(w,h),unit=scale*370/390;
   const width=w/unit,height=wallHeight/unit;
   const render=async(page,count)=>{
    const x=page*width;
    const paths=galleryWallPaths(theme,x,count*width,height);
    assert.equal(!paths.length,theme==='ruby');
    assert.ok(paths.length<=4);
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w*count}" height="${Math.round(wallHeight)}" viewBox="${x} 0 ${width*count} ${height}" preserveAspectRatio="none"><rect x="${x-1}" width="${width*count+2}" height="${height+1}" fill="${colors.wall}"/>${paths.map(p=>`<path d="${p.d}" fill="${p.color}"/>`).join('')}</svg>`;
    return sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
   };
   const whole=await render(0,3);
   for(let page=0;page<3;page++){
    const section=await render(page,1);
    let max=0;
    for(let y=0;y<Math.round(wallHeight);y++)for(let i=0;i<w*3;i++)
     max=Math.max(max,Math.abs(section[y*w*3+i]-whole[(y*3+page)*w*3+i]));
    assert.ok(max<=2,theme+' '+w+' page '+page+' delta '+max);
   }
  }
 });
}
