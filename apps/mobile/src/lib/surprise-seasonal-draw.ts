// Scene geometry and timing from burrow-animation-collection (5).html.
// SHA-256 31a466ab861c3e33664826cc5ec8b00a30c7ccdae81de6f05f68426eba4d12b2.
import type {SkImage} from '@shopify/react-native-skia';
import type {SurpriseLoveContext} from './surprise-love-context';
import {terrain,ground,falling,colors,maple,heart,holidayScenes,seasonalGlyphs,universeStars} from './surprise-seasonal-data';
import {
 FALLING_LETTERING, SORRY_LETTERING, UNIVERSE_FIRST_CAPTION, UNIVERSE_SECOND_CAPTION, UNIVERSE_STAR_FIRST_PATH,
} from './surprise-seasonal-vectors';

const STAGE_HEIGHT=400*16/9;
const CHRISTMAS_PERIOD=2.08;
// The opening color also fills the viewport before the scene is painted.
export const SURPRISE_SEASONAL_COLORS=['#edb88e','#fee8b6','#dab4e7','#7176bb','#fd975a','#ffc882','#eadcf4','#fac0bb','#3a346a','#fdf3d0'] as const;
const durations=[5.4,CHRISTMAS_PERIOD,CHRISTMAS_PERIOD,CHRISTMAS_PERIOD,CHRISTMAS_PERIOD,2.9,7.74,2.65,3.65,2.4];
const loops=[false,true,true,true,true,false,false,false,false,true];

export function drawSurpriseSeasonalScene(ctx:SurpriseLoveContext,image:SkImage,art:readonly SkImage[],scene:number,seconds:number,still:boolean,viewport:{insetX:number;insetY:number}){
 'worklet';
 const duration=durations[scene];
 const elapsed=still?(loops[scene]?duration*.54:duration):seconds;
 const t=loops[scene]?elapsed%duration:Math.min(elapsed,duration);
 const detailTime=()=>elapsed;
 const clamp=(value:number)=>Math.max(0,Math.min(1,value));
 const E=(value:number)=>{const x=clamp(value);return x*x*(3-2*x);};
 const P=(start:number,end:number)=>E((t-start)/(end-start));
 const L=(start:number,end:number,p:number)=>start+(end-start)*p;
 const TAU=2*Math.PI;

 ctx.fillStyle=SURPRISE_SEASONAL_COLORS[scene];
 ctx.fillRect(-viewport.insetX,-viewport.insetY,400+2*viewport.insetX,STAGE_HEIGHT+2*viewport.insetY);
 if(scene===0){
  const groundTop=(STAGE_HEIGHT+500)/2-1;
  ctx.fillStyle='#a96146';
  ctx.fillRect(-viewport.insetX,groundTop,400+2*viewport.insetX,STAGE_HEIGHT+viewport.insetY-groundTop);
 }

 function extendArtwork(background:SkImage,w:number,h:number,insetX:number,insetY:number){
  if(insetY>0){
   ctx.drawImageRegion(background,[0,0,background.width(),1],0,-insetY,w,insetY+.5);
   ctx.drawImageRegion(background,[0,background.height()-1,background.width(),1],0,h-.5,w,insetY+1);
  }
  if(insetX>0){
   ctx.drawImageRegion(background,[0,0,1,background.height()],-insetX,0,insetX+.5,h);
   ctx.drawImageRegion(background,[background.width()-1,0,1,background.height()],w-.5,0,insetX+1,h);
  }
 }
 function fullArtwork(background:SkImage){
  const scale=941/400;
  const height=STAGE_HEIGHT*scale;
  extendArtwork(background,941,height,viewport.insetX*scale,viewport.insetY*scale);
  ctx.drawImage(background,0,0,941,height);
 }
 function dayAvatar(x:number,y:number,size:number,tilt:number){
  const height=size*image.height()/image.width();
  ctx.save();ctx.translate(x,y);ctx.rotate(tilt);
  ctx.drawImage(image,-size/2,-height/2,size,height);ctx.restore();
 }
 function finePath(path:number,fill:string|null,stroke:string|null='#472817',width=1.7){
  if(fill){ctx.fillStyle=fill;ctx.fill(path);}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke(path);}
 }
 function line(x:number,y:number,x2:number,y2:number,color:string,width:number){
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.stroke();
 }
 function comicLettering(text:string,x:number,y:number,maxWidth:number,scale:number,color:string){
   const letters=[...text.toUpperCase()];
   const width=letters.reduce((sum,letter)=>sum+(letter===' '?4:8),0);
   scale=Math.min(scale,maxWidth/width);
   ctx.save();
   ctx.translate(x-width*scale/2,y-5*scale);
   ctx.scale(scale,scale);
   ctx.strokeStyle=color;
   ctx.lineWidth=.8;
   ctx.lineCap='round';
   ctx.lineJoin='round';
   letters.forEach((letter,index)=>{
     const glyph=seasonalGlyphs[letter];
     if(glyph!==undefined){
       ctx.save();
       ctx.translate(0,Math.sin(index*2.1)*.33);
       ctx.rotate(Math.sin(index*1.4)*.065);
       ctx.stroke(glyph);
       ctx.restore();
     }
     ctx.translate(letter===' '?4:8,0);
   });
   ctx.restore();
 }

 function drawLoveSketch(x:number,y:number,size:number,angle:number,color:string,outline:boolean|string=false){
   ctx.save();
   ctx.translate(x,y);
   ctx.rotate(angle);
   ctx.scale(size/22,size/22);
   ctx.fillStyle=color;
   ctx.fill(0);
   if(outline){
     ctx.strokeStyle=typeof outline==='string'?outline:'#7d3250';
     ctx.lineWidth=1.05;
     ctx.lineJoin='round';
     ctx.stroke(0);
   }
   ctx.restore();
 }

 const revealEnd = 5.40;
 const bouncePeriod = 1.82;
 const jumps = [[0, .43, 12], [.46, .39, 9]];
 const hearts = [[.16, -29, -27, .61], [.28, 29, 26, .47],
  [.62, 32, 32, .72], [.74, -25, -29, .48]];
 const mix = (a:number,b:number,p:number) => a+(b-a)*p;
 function ease(a:number,b:number,t:number) {
  const p = Math.max(0,Math.min(1,(t-a)/(b-a)));
  return p*p*(3-2*p);
 }
 function trace(pen:SurpriseLoveContext,points:readonly (readonly [number,number])[],closed=false) {
  pen.beginPath();
  points.forEach(([x,y],i)=>i ? pen.lineTo(x,y) : pen.moveTo(x,y));
  if(closed) pen.closePath();
 }
 function drawLeaf(pen:SurpriseLoveContext,x:number,y:number,size:number,angle:number,color:number,flip=1) {
  pen.save();
  pen.translate(x,y);
  pen.rotate(-angle*Math.PI/180);
  pen.scale(size*flip,size);
  trace(pen,maple,true);
  pen.fillStyle=colors[color];pen.fill();
  pen.strokeStyle="#6b392b";pen.lineWidth=1.5;pen.stroke();
  trace(pen,[[-.5,12],[0,5],[0,-8]]);
  pen.strokeStyle="#814331";pen.lineWidth=1;pen.stroke();
  trace(pen,[[-8,-3],[0,3],[8,-4]]);
  pen.strokeStyle="#9c5335";pen.stroke();
  pen.restore();
 }

 function fallingForYou() {
   const elapsed=detailTime();
   const t = Math.min(elapsed,revealEnd);
   const beat = elapsed < revealEnd ? -1 : (elapsed-revealEnd)%bouncePeriod;
   let lift=0, squash=0;
   for(const [start,length,height] of jumps){
    const flight=(beat-start-.08)/length;
    if(flight>0 && flight<1) lift=height*4*flight*(1-flight);
    const prep=ease(start,start+.052,beat)*(1-ease(start+.052,start+.10,beat));
    const land=start+.08+length;
    const settle=ease(land-.03,land+.015,beat)*(1-ease(land+.015,land+.14,beat));
    const stretch=ease(start+.072,start+.12,beat)*(1-ease(start+.12,start+.23,beat));
    squash+=.105*prep+.115*settle-.10*stretch;
   }
   ctx.save();
   ctx.translate(0,(STAGE_HEIGHT-500)/2);
   ctx.scale(400/360,400/360);
   ctx.fillStyle='#a96146';
   trace(ctx,[...terrain,[365,451],[-4,451]],true);ctx.fill();
   trace(ctx,terrain);ctx.strokeStyle='#623927';ctx.lineWidth=1.7;ctx.stroke();
   ctx.save();
   ctx.translate(52,72);
   ctx.scale(.5,.5);
   finePath(FALLING_LETTERING,'#42261d',null);
   ctx.restore();
   ground.forEach(([x,y,s,a,k])=>drawLeaf(ctx,x,y,s,a,k));

   const gust=ease(3.65,4.45,t);
   const bob=(1.2*Math.sin(t*5)+1.2*Math.sin(t*8)*ease(.7,2,t)*(1-ease(3.05,3.6,t)))*(1-ease(5, revealEnd,t));
   ctx.save();
   const faceHeight=127.5,faceWidth=faceHeight*image.width()/image.height();
   ctx.translate(180,268+faceHeight/2+bob-lift);
   ctx.scale(1+squash*.68,1-squash);
   ctx.translate(0,-faceHeight/2);
   ctx.rotate((1-1.9*Math.sin(t*3.9)-6*Math.sin(gust*Math.PI))*Math.PI/180);
   ctx.drawImage(image,-faceWidth/2,-faceHeight/2,faceWidth,faceHeight);
   ctx.restore();
   falling.forEach(([x,y,start,span,s,a,k,sway,q],j)=>{
    if(t<start) return;
    const p=Math.min(1,(t-start)/span);
    const blow=ease(3.62+q*.35+(330-y)*.0013,4.77+q*.55,t);
    if(blow>=1) return;
    const xx=x+Math.sin(p*9+j)*19*sway*(1-p)+44*sway*(1-p)+(298+205*q)*blow;
    const yy=mix(-23,y,Math.sin(p*Math.PI/2))+5*Math.sin(j+blow*13)*Math.sin(blow*Math.PI)-(85+48*sway)*blow;
    drawLeaf(ctx,xx,yy,s,a+(1-p)*210*sway+440*blow,k,.44+.56*Math.abs(Math.cos(p*6+a+blow*13)));
   });
   for(let j=0;j<4;j++){
    const p=(t-3.59-j*.105)/.76;
    if(p<=0||p>=1) continue;
    const x=-62+395*p,y=245+j*26-44*p,len=56*Math.sin(Math.PI*p);
    ctx.beginPath();
    ctx.moveTo(x-len,y);
    ctx.quadraticCurveTo(x-len*.48,y+9,x,y+3);
    ctx.strokeStyle="#ffe1ae";ctx.lineWidth=1.7;ctx.stroke();
   }
   for(const [start,offset,drift,size] of hearts){
    const age=beat-start;
    if(age<=0 || age>=.86) continue;
    const travel=ease(0,.86,age);
    const pop=ease(0,.11,age);
    const scale=size*pop*(1+.14*Math.sin(age*21)*(1-travel));
    ctx.save();
    ctx.globalAlpha=1-ease(.46,.86,age);
    ctx.translate(180+offset+drift*travel,226-66*travel);
    ctx.rotate(drift*.008*travel);
    ctx.scale(scale,scale);
    trace(ctx,heart,true);ctx.fillStyle="#cb4d3d";ctx.fill();
    ctx.strokeStyle="#6c3529";ctx.lineWidth=1.25;ctx.stroke();ctx.restore();
   }
   ctx.restore();
 }

 function christmasLights(items:readonly (readonly [number,number,number])[],time:number,large:boolean){
   items.forEach(([x,y,r],i)=>{
     const wave=(1+Math.cos(time*TAU*2/CHRISTMAS_PERIOD+(i%2)*Math.PI))/2;
     const intensity=E((wave-.18)/.74);
     if(intensity===0)return;
     const radius=r*(large?2.15:2.48);
     const glow=ctx.createRadialGradient(x,y,0,x,y,radius);
     glow.addColorStop(0,'#fff8cc');
     glow.addColorStop(.43,'#ffe18586');
     glow.addColorStop(1,'#ffdc7300');
     ctx.save();
     ctx.globalAlpha=intensity*(large?.78:.9);
     ctx.screenBlend=true;
     ctx.beginPath();ctx.arc(x,y,radius,0,TAU);ctx.fillStyle=glow;ctx.fill();
     ctx.restore();
   });
 }
 function thanksTickets(x:number,time:number){
   const colors=['#ffdd72','#f4594f','#8bd18b'];
   for(let i=0;i<18;i++){
     const age=time-(.36+i*.057);
     const lifetime=1.18+(i%4)*.09;
     if(age<=0||age>=lifetime)continue;
     const p=age/lifetime, direction=i%2===0?-1:1;
     const travel=direction*(95+(i*67)%276);
     const lift=345+(i*43)%235;
     ctx.save();
     ctx.globalAlpha=1-E((p-.75)/.25);
     ctx.translate(x+travel*p,1250-lift*Math.sin(Math.PI*p*.86)+p*154);
     ctx.rotate(direction*(.14+p*1.15)+.19*Math.sin(i));
     ctx.scale(1,.83+.17*Math.cos(i+age*9));
     finePath(15,colors[i%3],'#211916',4);
     ctx.font='700 29px "Comic Sans MS","Trebuchet MS",sans-serif';
     ctx.textAlign='center';
     ctx.textBaseline='middle';
     ctx.fillStyle='#211916';
     ctx.fillText('Thanks',0,1,112);
     ctx.restore();
   }
 }
 function christmasScene(scene: (typeof holidayScenes)[number]){
   const {w,h,x,y,face,hop,lights,stars,front,thanks}=scene;
   const background=art[0];
   const scale=400/w;
   const padding=Math.max(0,(STAGE_HEIGHT-h*scale)/2);
   ctx.save();
   ctx.translate(0,padding);
   ctx.scale(scale,scale);
   const insetX=viewport.insetX/scale;
   const insetY=(viewport.insetY+padding)/scale;
   extendArtwork(background,w,h,insetX,insetY);
   ctx.drawImage(background,0,0,w,h);
   christmasLights(lights,t,false);
   christmasLights(stars,t+CHRISTMAS_PERIOD/4,true);
   let lift=0,compress=0,tilt=0;
   if(thanks){
     const time=detailTime();
     lift=462*P(.10,.49)-76*P(.49,.87)+4*Math.sin((time-.87)*3.3)*P(.72,.98);
     tilt=-.085*Math.sin(Math.PI*P(.10,.49))+.055*Math.sin((time-.68)*3.3)*P(.59,.92);
     compress=.1*P(.01,.10)*(1-P(.10,.20))-.09*P(.10,.23)*(1-P(.23,.48));
   }else for(const [start,length,power] of [[.06,.46,1],[.62,.41,.78]]){
     const launch=start+.10, land=launch+length;
     const p=clamp((t-launch)/length);
     lift+=hop*power*Math.sin(p*Math.PI);
     tilt+=(power===1?-.08:.075)*Math.sin(p*Math.PI);
     compress+=.12*P(start,launch)*(1-P(launch,launch+.06))
       +.15*P(land-.025,land+.02)*(1-P(land+.02,land+.15))
       -.085*P(launch,launch+.07)*(1-P(launch+.07,launch+.20));
   }
   {
     const width=face*image.width()/image.height();
     ctx.save();
     if(thanks){
       ctx.beginPath();
       ctx.rect(0,0,w,1327);
       ctx.clip();
     }
     ctx.translate(x,y-lift);
     ctx.rotate(tilt);
     ctx.scale(1+compress*.7,1-compress);
     ctx.drawImage(image,-width/2,-face,width,face);
     ctx.restore();
   }
   if(front!==null){
     ctx.save();
     ctx.clip(ctx.svgPath(front) ?? undefined);
     ctx.drawImage(background,0,0,w,h);
     ctx.restore();
   }
   for(const [start,offset,drift,size] of [[.22,-.25,-.61,.85],[.32,.28,.58,.72],[.76,.18,.68,1],[.87,-.21,-.64,.75]]){
     const age=thanks?(detailTime()+1.82-start)%1.82:t-start;
     if(thanks&&detailTime()<start)continue;
     if(age<=0||age>=.85)continue;
     const travel=E(age/.85);
     ctx.save();
     ctx.globalAlpha=1-E((age-.44)/.41);
     drawLoveSketch(x+face*(offset+drift*travel),(thanks?1308-face*.83:y-face*.91)-face*.68*travel,
       face*.24*size*E(age/.11),drift*.66*travel,'#f75073',true);
     ctx.restore();
   }
   if(thanks)thanksTickets(x,t);
   ctx.restore();
 }


 function drawLoveCover(x:number,y:number,angle:number){
   ctx.save();
   ctx.translate(x,y);
   ctx.rotate(angle);
   finePath(16,'#4c3970','#483257',3);
   finePath(17,'#8acdb4','#483257',3.5);
   finePath(18,null,'#c5e9c9',5);
   finePath(19,'#59a38e','#483257',2.6);
   drawLoveSketch(0,-29,26,0,'#ffb6ce');
   finePath(20,'#ffc968','#483257',3);
   ctx.restore();
 }
 function findMyLove(){
   const ink='#483257';
   const floor=461;
   const slots=[86,200,314];
   const covers=[...slots];
   const depths=[0,0,0];
   const swap=(start:number,end:number,a:number,b:number,front:number)=>{
     const p=P(start,end);
     covers[a]=L(slots[a],slots[b],p);
     covers[b]=L(slots[b],slots[a],p);
     const arc=Math.sin(Math.PI*p);
     depths[a]=front*26*arc;
     depths[b]=-front*26*arc;
     if(t>=end)[slots[a],slots[b]]=[slots[b],slots[a]];
   };
   if(t>=1.68)swap(1.68,2.05,0,1,1);
   if(t>=2.10)swap(2.10,2.45,0,2,-1);
   if(t>=2.50)swap(2.50,2.86,0,1,1);
   if(t>=2.92)swap(2.92,3.28,0,2,-1);
   if(t>=3.29)swap(3.29,3.60,1,2,1);
   const center=covers.indexOf(200);
   ctx.fillStyle='#facdbb';
   ctx.fillRect(-viewport.insetX,426,400+2*viewport.insetX,STAGE_HEIGHT+viewport.insetY-426);
   line(-viewport.insetX,426,400+viewport.insetX,426,'#bd92bd',2.5);
   comicLettering('Find my love!',200,555,312,3.5,ink);
   if(t<1.46){
     const x=L(-38,86,P(0,.66));
     const hop=28*Math.sin(Math.PI*P(0,.41))+19*Math.sin(Math.PI*P(.41,.76));
     dayAvatar(x,floor-45-hop,63,.06*Math.sin(t*7));
   }else if(t>=6.63){
     const beat=(detailTime()-6.63)%1.12;
     const flight=clamp((beat-.10)/.52);
     const hop=116*flight*(1-flight);
     dayAvatar(200,floor-45-hop,63,.06*Math.sin(flight*TAU));
   }
   covers.map((x,i)=>{
     const flyAway=i===center?P(6.57,6.98):P(7.30,7.74);
     return {x,y:floor+depths[i]-490*(1-P(.78,1.51))-505*flyAway,angle:depths[i]*.009};
   }).sort((a,b)=>a.y-b.y).forEach(({x,y,angle})=>drawLoveCover(x,y,angle));
   const clue=P(3.88,4.10)*(1-P(6.12,6.39));
   if(clue>0){
     ctx.save();
     ctx.globalAlpha=clue;
     [[-25,-27,25],[14,-35,20],[-9,-58,30],[27,-12,21]].forEach(([dx,dy,size],i)=>{
       drawLoveSketch(200+dx+3*Math.sin(t*5+i),floor-112+dy+5*Math.sin(t*6+i),
         size*(.92+.08*Math.sin(t*8+i)),dx*.012,i%2?'#e988be':'#cd648f',true);
     });
     ctx.restore();
   }
   if(t>=6.63){
     const beat=(detailTime()-6.63)%1.12;
     for(const [delay,side,size] of [[.16,-1,22],[.24,1,27],[.35,-1,16]]){
       const age=beat-delay;
       if(age<=0||age>=.71)continue;
       const p=age/.71;
       ctx.save();
       ctx.globalAlpha=1-E((p-.58)/.42);
       drawLoveSketch(200+side*(21+57*E(p)),388-76*E(p),
         size*E(age/.11),side*.30,'#e988be',true);
       ctx.restore();
     }
   }
 }


 function insideAndOut(){
   const pop=.58;
   ctx.save();
   ctx.scale(400/941,400/941);
   if(t<pop){
     fullArtwork(art[0]);
   }else{
     fullArtwork(art[1]);
     finePath(21,'#acc094',null);
     finePath(22,'#687f61','#211b21',7);
     const leap=P(pop,1.53);
     const x=L(404,765,leap);
     const y=L(1270,1333,leap)-407*Math.sin(Math.PI*leap);
     if(leap<.58){
       ctx.save();
       ctx.beginPath();ctx.rect(0,0,941,1201);ctx.clip();
       dayAvatar(x,y,244,-.19*Math.sin(Math.PI*leap));
       ctx.restore();
     }else{
       dayAvatar(x,y,244,-.19*Math.sin(Math.PI*leap));
     }
     const lidFlight=clamp((t-pop)/.76);
     if(lidFlight<1){
       ctx.save();
       ctx.translate(404-690*lidFlight,1135-490*lidFlight-230*Math.sin(Math.PI*lidFlight));
       ctx.rotate(-3.3*lidFlight);
       ctx.drawImage(art[2],-259,-83,518,166);
       ctx.restore();
     }
     const heartTime=detailTime()-1.78;
     if(heartTime>=0){
       const beat=heartTime%1.2;
       const swell=E(beat/.52)*(1-E((beat-.62)/.53));
       const size=L(50,121,swell);
       if(beat<1.15){
         ctx.save();
         ctx.globalAlpha=E(beat/.15)*(1-E((beat-.90)/.25));
         ctx.translate(765,1152);
         ctx.scale(size/50,size/50);
         ctx.fillStyle='#ff00ff';
         ctx.fill(1);
         ctx.restore();
       }
     }
   }
   ctx.restore();
 }

 function myUniverse(){
   const time=detailTime();
   ctx.save();
   ctx.scale(400/941,400/941);
   universeStars.forEach(([x,y,r,ink],i)=>{
     const scale=1+.15*Math.sin(time*TAU/(1.45+i%4*.27)+i*1.3);
     const size=2*r*scale;
     const outline=UNIVERSE_STAR_FIRST_PATH+i*2;
     ctx.save();
     ctx.translate(x-size/2,y-size/2);
     ctx.scale(scale,scale);
     finePath(outline,'#24202a',null);
     finePath(outline+1,ink,null);
     ctx.restore();
   });
   const rise=P(1.57,2.72);
   if(rise>0)dayAvatar(470,L(1900,931,rise),290,0);
   const reveal=P(2.55,3.15);
   if(t>=2.72){
     ctx.save();
     ctx.translate(470,717);
     const age=time-2.72;
     const breathe=1.47*(1-.15*Math.cos(age*TAU/1.72));
     ctx.globalAlpha=E(age/.22);
     ctx.scale(breathe,breathe);
     ctx.fillStyle='#ff9cce';
     ctx.strokeStyle='#47313d';
     ctx.lineWidth=2.1;
     ctx.lineJoin='round';
     ctx.fill(2);
     ctx.stroke(2);
     ctx.restore();
   }
   const captions = [
     [195,315,UNIVERSE_FIRST_CAPTION,P(.43,1.40)],
     [190,1149,UNIVERSE_SECOND_CAPTION,reveal],
   ] as const;
   captions.forEach(([x,y,path,opacity])=>{
     if(opacity<=0)return;
     ctx.save();
     ctx.globalAlpha=opacity;
     ctx.translate(x,y+18*(1-opacity));
     finePath(path,'#fff2c9',null);
     ctx.restore();
   });
   ctx.restore();
 }

 function sorryFloorEdge(left:number,right:number){
   ctx.beginPath();
   ctx.moveTo(left,1495-left*.76);
   ctx.lineTo(276,1293);
   ctx.bezierCurveTo(332,1290,367,1297,408,1294);
   ctx.bezierCurveTo(472,1287,484,1302,585,1297);
   ctx.bezierCurveTo(641,1296,691,1287,730,1293);
   ctx.bezierCurveTo(789,1300,823,1291,854,1294);
   ctx.lineTo(right,1295);
 }

 function sorryHandsUp(){
   const handsUp=t>=.4&&t<2.2;
   const lean=.08*P(.4,.84)*(1-P(1.1,2.2));
   ctx.save();
   ctx.scale(400/941,400/941);
   const marginX=viewport.insetX*941/400+1;
   const marginY=viewport.insetY*941/400;
   const bottom=1672+marginY+1;
   sorryFloorEdge(-marginX,941+marginX);
   ctx.lineTo(941+marginX,bottom);
   ctx.lineTo(-marginX,bottom);
   ctx.closePath();
   ctx.fillStyle='#f7c4c8';ctx.fill();
   sorryFloorEdge(-marginX,941+marginX);
   ctx.strokeStyle='#0a0805';ctx.lineWidth=11;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
   ctx.beginPath();
   ctx.moveTo(277,-marginY-6);
   ctx.lineTo(277,0);
   ctx.bezierCurveTo(277,70,259,95,273,188);
   ctx.bezierCurveTo(282,294,262,369,275,458);
   ctx.bezierCurveTo(283,556,268,653,273,755);
   ctx.bezierCurveTo(276,821,286,888,280,973);
   ctx.bezierCurveTo(272,1063,280,1186,276,1293);
   ctx.stroke();
   if(t>=.8&&t<2.2){
     ctx.save();
     ctx.globalAlpha=1-E((t-2.04)/.16);
     ctx.translate(394,596);
     finePath(SORRY_LETTERING,'#0c0b0a',null);
     ctx.restore();
   }
   const ink='#211a20';
   const aspect=image.width()/image.height();
   const height=Math.min(322,244/aspect),width=height*aspect;
   const limbScaleX=Math.min(1,width/244),limbScaleY=height/244;
   // The endpoint on the left shoe's sole stays planted throughout the bow.
   const footX=-54*limbScaleX,footY=141*limbScaleY;
   ctx.save();
   ctx.translate(276,1302);
   ctx.rotate(-.09);
   ctx.translate(footX,footY);
   ctx.rotate(lean);
   ctx.translate(-footX,-footY);
   // Keep the limb endpoints inside the portrait as both rock together.
   ctx.save();
   ctx.scale(limbScaleX,limbScaleY);
   finePath(23,null,ink,11);
   finePath(handsUp?24:25,null,ink,10);
   ctx.restore();
   ctx.shadowColor='#fff';
   ctx.shadowBlur=7;
   ctx.drawImage(image,-width/2,-height/2,width,height);
   ctx.restore();
   ctx.restore();
 }


 if(scene===0)fallingForYou();
 else if(scene<=5)christmasScene(holidayScenes[scene-1]);
 else if(scene===6)findMyLove();
 else if(scene===7)insideAndOut();
 else if(scene===8)myUniverse();
 else sorryHandsUp();
}
