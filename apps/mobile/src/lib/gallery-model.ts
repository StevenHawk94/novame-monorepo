export type GalleryDates = Record<string,string|{label:string;day:string}>;
export type Exhibit = {id:string;source:'frame'|'recap'|'import'|'handoff';taken:string;published:string;width:number;height:number};
export const compliments = [
 'Cute!', 'Lovely!', 'Beautiful!', 'Adorable!', 'Gorgeous!', 'Precious!', 'So sweet!', 'Love it!', 'Perfect!', 'Too cute!',
 'Aww! 🥹', 'My fave!', 'Frame it!', 'Dreamy!', 'Pure joy!', 'So cozy!', 'Wow! ✨', 'Cuties!', 'Magic!', 'Big smiles!',
 'More pics!', 'Say cheese!', 'Lovebirds!', 'Heart eyes!', 'Blushing!', 'Swoon! 💘', 'A keeper!', 'So happy!', 'Ooh! 💖', 'Lucky you!',
 'Forever 💕', 'Big hugs!', 'Love this!', 'Stunning!', 'Tiny joys!', 'My heart!', 'Best day!', 'Mwah! 💋', '🥰', '💗💗',
];

export function createVisitorPhrases(random=Math.random){
 let deck:string[]=[],last:string|undefined;
 return ()=>{
  if(!deck.length){
   deck=[...compliments];
   for(let i=deck.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [deck[i],deck[j]]=[deck[j],deck[i]];
   }
   const end=deck.length-1;
   if(deck[end]===last)[deck[0],deck[end]]=[deck[end],deck[0]];
  }
  last=deck.pop()!;
  return last;
 };
}
// 15 visitors, one complete cast per 11 screens. Strides are coprime to 15.
const visitorCounts=[2,1,1,2,1,1,2,1,1,2,1];
export function galleryAudience(page:number,photos:number,seed:number){
 const slot=page%visitorCounts.length;
 const count=!photos?0:page===0&&photos<=3?1:visitorCounts[slot];
 const start=slot+Math.ceil(slot/3);
 const stride=[1,4,7,2,8,11,13,14][seed%8];
 return {bench:page>0,walkEvery:10000,
  cast:Array.from({length:count},(_,i)=>(seed+(start+i)*stride)%15)};
}
export function captureDay(exif:Record<string,unknown>|null|undefined) {
  // Keep the calendar day written by the camera, even when it includes an offset.
  // TIFF DateTime alone can be an export/edit timestamp.
  for(const raw of [exif?.DateTimeOriginal,exif?.DateTimeDigitized]){
    const date=String(raw??'').trim().match(/^(\d{4})[:-](\d\d)[:-](\d\d)(?:$|[T\s])/);
    const parsed=date?.slice(1).join('-');
    if(parsed&&validDay(parsed))return parsed;
  }
  return undefined;
}
export function compareExhibits(a:Exhibit,b:Exhibit){
  return b.taken.localeCompare(a.taken)||Date.parse(b.published)-Date.parse(a.published)||b.id.localeCompare(a.id);
}
export function photoDay(exif:Record<string,unknown>|null|undefined,now=new Date()) {
  return captureDay(exif) ?? [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
export function validDay(s:string) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const d=new Date(s+'T12:00:00Z');
  return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;
}
export function occasion(day:string,dates?:GalleryDates) {
  return Object.entries(dates??{}).filter(([,v])=>(typeof v==='string'?v:v.day).slice(5)===day.slice(5))
    .map(([k,v])=>typeof v==='object'?v.label:k==='anniversary'?'Anniversary':'Birthday')
    .filter((label,index,all)=>all.indexOf(label)===index).join(' · ');
}
export type Crop={zoom:number;x:number;y:number};
export type GalleryStyle={ratio?:number;crop?:Crop;hidden?:boolean};
export type WallPhoto={width:number;height:number;special:boolean;caption?:string;ratio?:number;key?:string};
export const galleryAspect=(p:Pick<WallPhoto,'width'|'height'|'ratio'>)=>
 Math.max(9/16,Math.min(16/9,p.ratio||(p.width||1)/(p.height||1)));
export const photoClass=(r:number)=>r<=.67?'long':r<.90?'portrait':r<=1.10?'square':r<1.60?'landscape':'wide';
export function galleryCrop(width:number,height:number,aspect:number,crop:Crop){
 'worklet';
 const zoom=Math.max(1,Math.min(5,crop.zoom));
 const w=Math.max(width,height*aspect)*zoom,h=w/aspect;
 const dx=Math.max(0,(w-width)/2),dy=Math.max(0,(h-height)/2);
 const x=Math.max(-dx,Math.min(dx,crop.x*width)),y=Math.max(-dy,Math.min(dy,crop.y*height));
 return {width:w,height:h,left:x-dx,top:y-dy,crop:{zoom,x:x/width,y:y/height}};
}

// Geometry in continuous wall coordinates. A page is only a paint window.
export function galleryScene(width:number,height:number){
 const scale=Math.min(width/370,height/668);
 const floorHeight=Math.min(220*scale,Math.max(96*scale,height-572*scale));
 return {scale,wallHeight:height-floorHeight,floorHeight,lamps:[width/4,width*3/4]};
}

export function galleryRows(photos:WallPhoto[],viewport:number,wallHeight:number,s:number,edge:number,fontScale:number,previous:string[][]=[]){
 const font=Math.max(1,Math.min(1.3,fontScale));
 const rim=12*edge, gap=22*s, inset=20*s;
 // Both plaques include the shadow, bevel and margin. Keep the crest above the frame.
 const date=11+Math.ceil(15*font), title=10+Math.ceil(32*font);
 const top=94*s+Math.max(0,wallHeight-572*s)/2;
 const between=24*s, available=wallHeight-top-78*s-between;
 const old=new Map<string,number>();
 if(previous[0]?.[0]==='rows-v1')previous.slice(1,3).forEach((row,i)=>row.forEach(k=>old.set(k,i)));
 const layout=[['rows-v1'],[] as string[],[] as string[]];
 const next=[inset,inset],heights=[0,0];
 const cards=photos.map((p,i)=>{
  const r=galleryAspect(p);
  const short=p.caption&&p.caption.length<=12;
  const labels=date+(p.special?(short?10+Math.ceil(16*font):title):0);
  const bias=next[0]-next[1];
  const remembered=p.key?old.get(p.key):undefined;
  let row=bias<=0?0:1;
  if(i>1&&remembered!==undefined&&Math.abs(bias)<120*s)row=remembered;
  else if(Math.abs(bias)<60*s){
   if(p.special)row=0;
   else if(photos[i+1]?.special||r>1.1&&photos[i+1]&&galleryAspect(photos[i+1])<.9)row=1;
  }
  // Give the upper row a little extra room for the feature and its second plaque.
  const bonus=photos[0]?.special?Math.min(18*s,Math.max(0,available/2-date-title-rim-72*s)):0;
  const budget=photos.length===1?available:available/2+(row?-bonus:bonus);
  const maxWidth=(p.special?179:r>1.1?166:133)*s;
  const maxHeight=(p.special?192:r<.9?153:137)*s;
  const height=Math.max(1,Math.min(maxHeight-rim,(maxWidth-rim)/r,budget-labels-rim));
  const width=height*r;
  // A narrow portrait still needs a legible date plate.
  const footprint=Math.max(width+rim,(p.special?96:84)*Math.min(1.14,font)*Math.max(.90,s));
  const left=next[row];
  next[row]+=footprint+gap;
  const fullHeight=height+rim+labels;
  heights[row]=Math.max(heights[row],fullHeight);
  if(p.key)layout[row+1].push(p.key);
  return {i,left,row,width,height,footprint,fullHeight,top:0};
 });
 const both=heights.every(h=>h>0);
 const start=top+(available-heights[0]-heights[1]+(both?0:between))/2;
 const length=Math.max(viewport,Math.max(...next)-gap+inset);
 const pages=Array.from({length:Math.ceil(length/viewport)},()=>[] as typeof cards);
 for(const card of cards){
  card.top=start+(card.row&&both?heights[0]+between:0);
  const page=Math.floor(card.left/viewport);
  pages[page].push(card);
  if(card.left+card.footprint>(page+1)*viewport)pages[page+1].push(card);
 }
 return {pages,cards,length,layout};
}
export function validLabel(value:string) {
  if (!value.trim() || value.length>120) return false;
  const NativeSegmenter=(Intl as unknown as {Segmenter?:new()=>{segment:(s:string)=>Iterable<unknown>}}).Segmenter;
  return NativeSegmenter ? Array.from(new NativeSegmenter().segment(value)).length<=15 : Array.from(value).length<=15;
}
