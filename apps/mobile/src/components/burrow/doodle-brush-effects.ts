import { ClipOp, PaintStyle, Skia, type SkCanvas, type SkPaint } from '@shopify/react-native-skia';
import type { DoodleMotif, DoodlePoint, DoodleStroke } from '@novame/domain';

const pink = ['#ff61a7','#ffa5cd','#ff377d','#ffd2e5'];
const candy = ['#ff527b','#ffc66b','#f08bee','#fef2cb'];
const berry = ['#e73565','#ff7291','#a32b6c','#ffc1ba'];
const cloud = ['#e894ec','#a98cff','#ff9ecb','#fff1ee'];
const rainbow = ['#ff547c','#ffc151','#b4dd68','#67dacf','#9298ff','#eb8cf2'];
const peach = ['#ff805f','#ffae85','#ffd7a4','#ff5c83'];
const brushes = [
  ['radial','solid',pink,65,650], ['float','bubble',cloud,75,1200], ['flip','duo',candy,105,950],
  ['fountain','solid',pink,120,1020], ['wings','sticker',berry,112,720], ['rain','solid',pink,125,1100],
  ['firework','gem',rainbow,135,1120], ['ring','mixed',candy,109,860],
  ['float','jelly',pink,106,1550], ['fountain','bubble',peach,105,1140],
  ['firework','sticker',rainbow,140,1110], ['flip','duo',rainbow,117,1160], ['wings','mixed',rainbow,144,930],
] as const;
const heart = Skia.Path.MakeFromSVGString('M0,-.39 C-.30,-.82 -.86,-.53 -.86,-.12 C-.86,.29 -.39,.62 0,.9 C.39,.62 .86,.29 .86,-.12 C.86,-.53 .30,-.82 0,-.39Z')!;
const star = Skia.Path.MakeFromSVGString('M0,-1L.23,-.23L1,0L.23,.23L0,1L-.23,.23L-1,0L-.23,-.23Z')!;
const facets = Skia.Path.MakeFromSVGString('M-.85,-.24 L-.32,-.50 L0,-.18 L.35,-.53 L.84,-.2 L.40,.20 L0,.85 L-.22,.18 Z')!;
const shine = Skia.Path.MakeFromSVGString('M-.85,-.24 L-.32,-.50 L0,-.18 L-.22,.18 Z M.35,-.53 L.84,-.2 L.40,.20 L0,-.18 Z')!;
const rightHalf = Skia.XYWHRect(0,-1,1,2);
const jellyShine = Skia.XYWHRect(-.65,-.46,.44,.20);
// Unit-size paths are prepared once. A multipart cookie or Santa is one moving particle.
const shape = (svg:string)=>Skia.Path.MakeFromSVGString(svg)!;
function disc(x:number,y:number,r:number){
  return `M${x-r},${y}a${r},${r} 0 1,0 ${2*r},0a${r},${r} 0 1,0 ${-2*r},0Z`;
}
const snowflake=shape(Array.from({length:6},(_,i)=>{
  const angle=i*Math.PI/3;
  const point=(x:number,y:number)=>[x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle)].join(',');
  return `M0,0L${point(0,-1)}M${point(-.22,-.79)}L${point(0,-.56)}L${point(.22,-.79)}`;
}).join(' '));
const cookie=shape(disc(0,-.59,.42)+disc(0,.07,.49)+disc(-.52,-.04,.25)+disc(.52,-.04,.25)+disc(-.29,.59,.27)+disc(.29,.59,.27));
const buttons=shape(disc(0,-.02,.09)+disc(0,.24,.09));
const wrapper=shape('M-1,-.45L0,0L-1,.45Z M1,-.45L0,0L1,.45Z');
const stripe=shape('M-.12,-.46h.24v.92h-.24Z');
const pine=shape('M0,-1L.56,-.14H.32L.78,.56H.13V.8H-.13V.56H-.78L-.32,-.14H-.56Z');
const cap=shape('M-.69,-.39L-.22,-1L.2,-1.12L.88,-.52L.45,-.59L.55,-.34Z');
const trim=shape(disc(.85,-.48,.22)+'M-.64,-.48h1.23v.23h-1.23Z');
const eyes=shape(disc(-.19,-.08,.07)+disc(.19,-.08,.07));
const moustache=shape(disc(-.15,.27,.22)+disc(.15,.27,.22));
const seasonal = {
  snow:{speed:52,gravity:12,life:1.6,palette:['#ecffff','#a7dbe3','#c3efe6']},
  gingerbread:{speed:85,gravity:64,life:1.15,palette:['#d5965a','#e7ac72']},
  pine:{speed:63,gravity:-19,life:1.35,palette:['#99cf9f','#f8d783']},
  santa:{speed:60,gravity:30,life:1.4,palette:['#ed655b']},
} as const;
const seasonalColors=[...Object.values(seasonal).flatMap(b=>[...b.palette]),'#f17b76','#fff0d7','#ee7770','#fff1d4','#fff4e2','#f2b38f','#543731','#de997f'];
const colors = Object.fromEntries([...pink,...candy,...berry,...cloud,...rainbow,...peach,...seasonalColors,'#fff6f1','#ffffff'].map(color => [color,Skia.Color(color)]));

export type DoodleBurst = { point:DoodlePoint; brush:number; seed:number; motif?:DoodleMotif };
type DoodleBurstCursor = { distance:number; index:number };
export const DOODLE_PARTICLES_PER_SAMPLE = 3;
export const DOODLE_EFFECT_TAIL = 1920;
const burstSpacing = 230;
const maxSegmentBursts = 16;

export function sampleDoodleBursts(stroke: Pick<DoodleStroke,'brush'|'seed'|'motif'>, point:DoodlePoint,
  aspect:number, previous?:DoodlePoint, cursor?:DoodleBurstCursor){
  'worklet';
  if(!previous||!cursor)return {
    bursts:[{point,brush:stroke.brush,seed:stroke.seed,motif:stroke.motif}],
    cursor:{distance:0,index:1},
  };
  // Measure in canvas-width units so vertical and horizontal gaps look alike.
  const dx=point[0]-previous[0],dy=point[1]-previous[1];
  const length=Math.hypot(dx,dy/aspect);
  const total=cursor.distance+length;
  const count=Math.floor(total/burstSpacing);
  if(!count)return {bursts:[],cursor:{...cursor,distance:total}};

  // Very sparse touch events still cover the whole segment, with a bounded batch.
  const step=Math.max(1,Math.ceil(count/maxSegmentBursts));
  const bursts:DoodleBurst[]=[];
  for(let i=0;i<count;i+=step){
    const fraction=((i+1)*burstSpacing-cursor.distance)/length;
    const stamp=Math.round(previous[2]+(point[2]-previous[2])*fraction);
    bursts.push({
      point:[Math.round(previous[0]+dx*fraction),Math.round(previous[1]+dy*fraction),stamp],
      brush:stroke.brush,seed:(stroke.seed+(cursor.index+i)*7607)&0x7fffffff,motif:stroke.motif,
    });
  }
  return {bursts,cursor:{distance:total%burstSpacing,index:cursor.index+count}};
}

export function doodleReplayBursts(strokes: DoodleStroke[],aspect:number):DoodleBurst[] {
  const result:DoodleBurst[]=[];
  for(const stroke of strokes){
    sampleDoodleStroke(stroke,aspect,0,undefined,result);
  }
  return result;
}

export function sampleDoodleStroke(stroke:DoodleStroke|undefined,aspect:number,offset=0,
  cursor?:DoodleBurstCursor,bursts?:DoodleBurst[]){
  'worklet';
  if(!stroke||stroke.erase||stroke.noEffect)return undefined;
  for(let i=offset;i<stroke.points.length;i++){
    const sample=sampleDoodleBursts(stroke,stroke.points[i],aspect,stroke.points[i-1],cursor);
    if(bursts)bursts.push(...sample.bursts);
    cursor=sample.cursor;
  }
  return cursor;
}

export function doodleLiveBursts(previous:DoodleStroke[],next:DoodleStroke[],aspect:number,cursor?:DoodleBurstCursor){
  'worklet';
  const bursts:DoodleBurst[]=[];
  // A validated increment can extend the last stroke and append more strokes.
  for(let i=Math.max(0,previous.length-1);i<next.length;i++){
    const offset=previous[i]?.points.length??0;
    cursor=sampleDoodleStroke(next[i],aspect,offset,offset?cursor:undefined,bursts);
  }
  return {bursts,cursor};
}

export function scheduleDoodleLiveBursts(bursts:DoodleBurst[],now:number){
  'worklet';
  if(!bursts.length)return [];
  const start=bursts[0].point[2];
  const span=bursts[bursts.length-1].point[2]-start;
  const scale=span>0?Math.min(1,420/span):0;
  // Keep a dense packet within the viewer's particle budget while covering the full path.
  const stride=Math.max(1,Math.ceil(bursts.length/96));
  const result:DoodleBurst[]=[];
  for(let i=0;i<bursts.length;i+=stride){
    const burst=bursts[i];
    result.push({...burst,point:[burst.point[0],burst.point[1],now+(burst.point[2]-start)*scale]});
  }
  return result;
}

type Brush = typeof brushes[number];
function prng(seed:number, i:number){
  'worklet';
  let n=(seed+Math.imul(0x9e3779b9,i+1))|0;
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
function tint(paint:SkPaint,color:string,alpha:number,width=0){
  'worklet';
  paint.setStyle(width?PaintStyle.Stroke:PaintStyle.Fill);
  if(width)paint.setStrokeWidth(width);
  paint.setColor(colors[color]);paint.setAlphaf(alpha);
}
function particle(canvas:SkCanvas,paint:SkPaint,style:Brush[1],color:string,accent:string,i:number,alpha:number){
  'worklet';
  if(style==='mixed'&&i%3===0){
    tint(paint,accent,alpha);canvas.drawPath(star,paint);return;
  }
  if(style==='sticker'){
    tint(paint,'#fff6f1',alpha,.23);canvas.drawPath(heart,paint);
  }
  if(style==='bubble'){
    tint(paint,accent,alpha*.42);canvas.drawCircle(0,0,1.06,paint);
    tint(paint,color,alpha,.075);canvas.drawCircle(0,0,1.06,paint);
    canvas.save();canvas.scale(.69,.69);
    tint(paint,color,alpha);canvas.drawPath(heart,paint);
    canvas.restore();
    tint(paint,'#fff6f1',alpha);canvas.drawCircle(-.5,-.53,.13,paint);
    return;
  }
  tint(paint,color,alpha);canvas.drawPath(heart,paint);
  if(style==='duo'||style==='gem'||style==='jelly'){
    canvas.save();
    canvas.clipPath(heart,ClipOp.Intersect,true);
    tint(paint,accent,alpha);
    if(style==='duo')canvas.drawRect(rightHalf,paint);
    if(style==='gem'){
      canvas.drawPath(facets,paint);
      tint(paint,'#ffffff',alpha*.43);canvas.drawPath(shine,paint);
    }
    if(style==='jelly'){
      canvas.rotate(-25,-.42,-.36);
      tint(paint,accent,alpha*.62);canvas.drawOval(jellyShine,paint);
    }
    canvas.restore();
  }
}
function motion(flow:Brush[0],a:number,r:number,reach:number,t:number){
  'worklet';
  const out=1-(1-t)**3;
  switch(flow){
    case 'ring': return [Math.cos(a)*reach*out,Math.sin(a)*reach*out];
    case 'wings': {
      const fan=Math.sin(a)*.75;
      return [(Math.cos(a)<0?-1:1)*Math.cos(fan)*r*out,Math.sin(fan)*r*out-t*reach*.16];
    }
    case 'float': return [Math.cos(a)*r*.62*out+Math.sin(t*7+a)*r*.14*t,-r*t*1.47];
    case 'fountain': return [Math.cos(a)*r*.7*out,-r*3.4*t+r*3.5*t*t];
    case 'rain': return [Math.cos(a)*r*out,-r*1.65*t+r*2.88*t*t];
    case 'flip': return [Math.cos(a)*r*out,Math.sin(a)*r*.8*out+r*t*t*.46];
    default: return [Math.cos(a)*r*out,Math.sin(a)*r*out+(flow==='firework'?r*t*t*.30:0)];
  }
}
function drawSeasonal(canvas:SkCanvas,paint:SkPaint,motif:DoodleMotif,color:string,alt:boolean,alpha:number){
  'worklet';
  tint(paint,color,alpha);
  switch(motif){
    case 'snow':
      if(alt)canvas.drawCircle(0,0,.24,paint);
      else {tint(paint,color,alpha,.14);canvas.drawPath(snowflake,paint);}
      return;
    case 'gingerbread':
      if(alt){
        tint(paint,'#f17b76',alpha);canvas.drawPath(wrapper,paint);
        tint(paint,'#fff0d7',alpha);canvas.drawCircle(0,0,.52,paint);
        tint(paint,'#ee7770',alpha);canvas.drawPath(stripe,paint);
      }else{
        canvas.drawPath(cookie,paint);
        tint(paint,'#fff1d4',alpha);canvas.drawPath(buttons,paint);
      }
      return;
    case 'pine':
      tint(paint,alt?'#f8d783':'#99cf9f',alpha);canvas.drawPath(alt?star:pine,paint);
      return;
    case 'santa':
      tint(paint,'#fff4e2',alpha);canvas.drawCircle(0,.22,.72,paint);
      tint(paint,'#f2b38f',alpha);canvas.drawCircle(0,-.02,.53,paint);
      tint(paint,color,alpha);canvas.drawPath(cap,paint);
      tint(paint,'#fff4e2',alpha);canvas.drawPath(trim,paint);
      tint(paint,'#543731',alpha);canvas.drawPath(eyes,paint);
      tint(paint,'#fff4e2',alpha);canvas.drawPath(moustache,paint);
      tint(paint,'#de997f',alpha);canvas.drawCircle(0,.12,.13,paint);
  }
}
export function drawDoodleBurst(canvas:SkCanvas,paint:SkPaint,burst:DoodleBurst,now:number,size:number,reduced:boolean,height=size){
  'worklet';
  const [nx,ny,ms]=burst.point;
  const age=now-ms;
  if(age<0||age>=DOODLE_EFFECT_TAIL)return;
  const {motif}=burst;
  const spec=motif?seasonal[motif]:undefined;
  const [flow,style,legacyPalette,distance,legacyLife]=brushes[burst.brush];
  const scale=Math.max(.45,Math.min(size/520,1.1));
  const attenuation=reduced?.18:1;
  const palette=spec?.palette??legacyPalette;
  const seconds=age/1000;
  const reach=distance*scale;
  for(let i=0;i<DOODLE_PARTICLES_PER_SAMPLE;i++){
    const seed=(burst.seed+Math.imul(i,0x9e3779b9))|0;
    const life=spec?spec.life*(.7+prng(seed,0)*.5)*1000:legacyLife;
    const t=age/life;
    if(t>=1)continue;
    const a=prng(seed,1)*2*Math.PI;
    const rand=prng(seed,2);
    const speed=spec?spec.speed*(.35+rand)*scale:0;
    const [dx,dy]=spec
      ? [Math.cos(a)*speed*seconds,Math.sin(a)*speed*seconds+.5*spec.gravity*scale*seconds*seconds]
      : motion(flow,a,(.52+rand*.51)*reach,reach,t);
    const index=Math.floor(prng(seed,3)*palette.length);
    const alpha=Math.min(1,(1-t)*3);
    const radius=(6+prng(seed,4)*7)*scale*(1-.38*t);
    const angle=prng(seed,5)-.5+(prng(seed,6)-.5)*2*seconds;
    canvas.save();
    canvas.translate(nx*size/4096+dx*attenuation,ny*height/4096+dy*attenuation);
    canvas.rotate(angle*180/Math.PI,0,0);canvas.scale(radius,radius);
    if(motif)drawSeasonal(canvas,paint,motif,palette[index],prng(seed,7)<.35,alpha);
    else{
      if(flow==='flip')canvas.scale(Math.max(.17,Math.abs(Math.cos(t*9+a))),1);
      particle(canvas,paint,style,palette[index],palette[(index+1)%palette.length],Math.floor(prng(seed,7)*12),alpha);
    }
    canvas.restore();
  }
}
