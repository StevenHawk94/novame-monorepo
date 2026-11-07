import {Skia,PaintStyle,StrokeCap,ClipOp,type SkCanvas,type SkImage,type SkFont,type SkImageFilter,type SkColor} from '@shopify/react-native-skia';

/** Small native drawing adapter for the supplied fixed Canvas reference.
 * One scratch path/paint per frame, one shared head texture. No DOM, snapshots,
 * JS frame callbacks, media work, React nodes or per-particle image decoders. */
export function surpriseCanvasContext(canvas:SkCanvas,fonts:Record<string,SkFont>,colors:Record<string,SkColor>,glow:SkImageFilter){
 'worklet';
 const path=Skia.Path.Make(),paint=Skia.Paint();paint.setAntiAlias(true);
 const state={fillStyle:'#ffffff',strokeStyle:'#ffffff',lineWidth:1,lineCap:'butt',globalAlpha:1,shadowColor:'',shadowBlur:0};
 const stack:Array<typeof state>=[];
 const color=(s:string)=>colors[s]??Skia.Color(s);
 const configure=(stroke=false)=>{paint.setStyle(stroke?PaintStyle.Stroke:PaintStyle.Fill);paint.setStrokeWidth(state.lineWidth);paint.setStrokeCap(state.lineCap==='round'?StrokeCap.Round:StrokeCap.Butt);paint.setColor(color(stroke?state.strokeStyle:state.fillStyle));paint.setAlphaf(Math.max(0,Math.min(1,state.globalAlpha))*(color(stroke?state.strokeStyle:state.fillStyle)[3]??1));paint.setImageFilter(null);};
 const ctx={
  get fillStyle(){return state.fillStyle;},set fillStyle(v:string){state.fillStyle=v;},
  get strokeStyle(){return state.strokeStyle;},set strokeStyle(v:string){state.strokeStyle=v;},
  get lineWidth(){return state.lineWidth;},set lineWidth(v:number){state.lineWidth=v;},
  get lineCap(){return state.lineCap;},set lineCap(v:string){state.lineCap=v;},
  get globalAlpha(){return state.globalAlpha;},set globalAlpha(v:number){state.globalAlpha=v;},
  get shadowBlur(){return state.shadowBlur;},set shadowBlur(v:number){state.shadowBlur=v;},
  get shadowColor(){return state.shadowColor;},set shadowColor(v:string){state.shadowColor=v;},
  save(){canvas.save();stack.push({...state});},restore(){canvas.restore();const old=stack.pop();if(old)Object.assign(state,old);},
  translate(x:number,y:number){canvas.translate(x,y);},rotate(a:number){canvas.rotate(a*180/Math.PI,0,0);},scale(x:number,y:number){canvas.scale(x,y);},
  beginPath(){path.reset();},moveTo(x:number,y:number){path.moveTo(x,y);},lineTo(x:number,y:number){path.lineTo(x,y);},
  bezierCurveTo(a:number,b:number,c:number,d:number,e:number,f:number){path.cubicTo(a,b,c,d,e,f);},
  quadraticCurveTo(a:number,b:number,c:number,d:number){path.quadTo(a,b,c,d);},closePath(){path.close();},
  rect(x:number,y:number,w:number,h:number){path.addRect(Skia.XYWHRect(x,y,w,h));},
  roundRect(x:number,y:number,w:number,h:number,r:number){path.addRRect(Skia.RRectXY(Skia.XYWHRect(x,y,w,h),r,r));},
  arc(x:number,y:number,r:number,_start:number,_end:number){path.addCircle(x,y,r);},
  ellipse(x:number,y:number,rx:number,ry:number,rotation:number,_start:number,_end:number){
   if(!rotation){path.addOval(Skia.XYWHRect(x-rx,y-ry,rx*2,ry*2));return;}
   const c=Math.cos(rotation),s=Math.sin(rotation),k=.5522847498307936;
   const point=(a:number,b:number)=>[x+a*c-b*s,y+a*s+b*c];
   const start=point(rx,0);path.moveTo(start[0],start[1]);
   for(const [a,b,d,e,f,g]of[[rx,k*ry,k*rx,ry,0,ry],[-k*rx,ry,-rx,k*ry,-rx,0],[-rx,-k*ry,-k*rx,-ry,0,-ry],[k*rx,-ry,rx,-k*ry,rx,0]]){
    const p=point(a,b),q=point(d,e),r=point(f,g);path.cubicTo(p[0],p[1],q[0],q[1],r[0],r[1]);
   }path.close();
  },
  fill(){configure();canvas.drawPath(path,paint);},stroke(){configure(true);canvas.drawPath(path,paint);},
  clip(){canvas.clipPath(path,ClipOp.Intersect,true);},
  fillRect(x:number,y:number,w:number,h:number){configure();canvas.drawRect(Skia.XYWHRect(x,y,w,h),paint);},
  drawImage(image:SkImage,x:number,y:number,w:number,h:number){paint.setStyle(PaintStyle.Fill);paint.setColor(colors['#ffffff']??Skia.Color('#ffffff'));paint.setAlphaf(Math.max(0,Math.min(1,state.globalAlpha)));paint.setImageFilter(state.shadowBlur?glow:null);canvas.drawImageRect(image,Skia.XYWHRect(0,0,image.width(),image.height()),Skia.XYWHRect(x,y,w,h),paint);paint.setImageFilter(null);},
  label(s:string,x:number,y:number,size:number,ink:string,weight:number){const font=fonts[String(weight)]??fonts['800'];font.setSize(size);configure();paint.setColor(color(ink));paint.setAlphaf(state.globalAlpha);const metrics=font.getMetrics();canvas.drawText(s,x-font.measureText(s).width/2,y-(metrics.ascent+metrics.descent)/2,paint,font);},
 };
 return ctx;
}
