// Generated from user-supplied burrow-surprise-collection (2).html.
// Source SHA256: 69d45e2ee29ff0632ed24c0bab39fa72250129b4892af67b1a0813e323eb1971. Fixed geometry/time; only the head texture changes.
// Side Quest / Heart Catch use the explicitly approved automatic demonstration.
import type {SkImage} from '@shopify/react-native-skia';
import type {surpriseCanvasContext} from './surprise-canvas-context';
export function drawSurpriseCollection(ctx:ReturnType<typeof surpriseCanvasContext>,sprite:SkImage,elapsed:number,mode:number){
 'worklet';
 const end=[Infinity,Infinity,Infinity,Infinity,Infinity,2.4,Infinity,2.5,4,4.14,5.15,4.48,5.15,3,3,3,2.9,3.1,3.45,4,5.26,3.85][mode];
 const t=Math.min(elapsed,end),idleElapsed=Number.isFinite(end)?Math.max(0,elapsed-end):0,finished=Number.isFinite(end)&&elapsed>=end;
  const tau = Math.PI * 2;
  const fract = (n:number) => n - Math.floor(n);
  const seed = (i:number) => fract(Math.sin(i * 117.3 + 5.2) * 7313.53);
  const clamp = (n:number) => Math.max(0, Math.min(1, n));
  const ease = (n:number) => {const p = clamp(n); return p*p*(3-2*p)};
  const colors = ['#f6a5dc','#bcb7ff','#8bf1e2','#ffe59b','#ffb8ac'];



 const questRunner={x:112,y:434,jumpDuration:.58};
 const catches=[2.1,3.34,4.58];
 const collected=catches.filter(at=>t>=at).length;
 const questHearts=()=>catches.map((at,i)=>({id:i,x:112+(at-t)*176,y:373,color:colors[i%5]})).filter(item=>t<catches[item.id]&&item.x<430);
 const fallingHearts=()=>catches.map((at,i)=>({id:i,x:79+i*116,y:150+clamp((t-(at-1.8))/1.8)*390,color:colors[i%5]})).filter(item=>t<catches[item.id]);
 const drawHeartFlights=(tx:number,ty:number)=>{for(let i=0;i<3;i++){const age=(t-catches[i])/.54;if(age<0||age>1)continue;const p=ease(age),x=mode===10?112:79+i*116,y=mode===10?373:540;heart(x+(tx-x)*p,y+(ty-y)*p,58-26*p,.24*p,colors[i%5]);}};
 const text=(s:string,x:number,y:number,size:number,color='#fff3e9',weight=800)=>ctx.label(s,x,y,size,color,weight);
  function disk(x:any,y:any,r:any,color:any) {
    ctx.fillStyle=color; ctx.beginPath(); ctx.arc(x,y,r,0,tau); ctx.fill();
  }
  function panel(x:any,y:any,w:any,h:any,r:any,color:any) {
    ctx.fillStyle=color; ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fill();
  }
  function poly(points:any,color:any) {
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);
    for(const [x,y] of points.slice(1)) ctx.lineTo(x,y);
    ctx.closePath();ctx.fill();
  }

  function translateAvatar(x:any,y:any) {
    const sway = ease(idleElapsed / .6);
    const phase = idleElapsed * tau / 3.4;
    ctx.translate(x + 2.2 * sway * Math.sin(phase), y + 1.3 * sway * Math.sin(phase * 2));
  }
  function face(x:any,y:any,w:any,a=0,sy=1,alpha=1,outline=false) {
    if(!sprite || alpha<=0) return;
    const scale = Math.min(w / sprite.width(), (w * 432 / 470) / sprite.height());
    const width = sprite.width() * scale;
    const height = sprite.height() * scale;
    ctx.save();ctx.globalAlpha=alpha;translateAvatar(x,y);ctx.rotate(a);ctx.scale(1,sy);
    if(outline){ctx.shadowColor='#fff6e9';ctx.shadowBlur=7;}
    ctx.drawImage(sprite, -width / 2, -height / 2, width, height);ctx.restore();
  }
  function sparkle(x:any,y:any,r:any,color:any,angle=0,alpha=1) {
    if(r<=0 || alpha<=0) return;
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=alpha;
    poly([[0,-r],[r*.23,-r*.22],[r*.72,0],[r*.22,r*.22],[0,r],[-r*.22,r*.22],[-r*.72,0],[-r*.23,-r*.22]],color);
    ctx.restore();
  }
  function gem(x:any,y:any,r:any,a:any,color:any) {
    ctx.save();ctx.translate(x,y);ctx.rotate(a);
    poly([[0,-r],[r*.76,-r*.2],[r*.55,r*.54],[0,r*.82],[-r*.55,r*.54],[-r*.76,-r*.2]],color);
    poly([[0,-r],[r*.76,-r*.2],[0,0],[-r*.76,-r*.2]],'#fff4ff');
    poly([[0,0],[r*.76,-r*.2],[r*.55,r*.54],[0,r*.82]],'#9389de');
    ctx.restore();
  }
  function heart(x:any,y:any,w:any,a:any,color:any) {
    ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.scale(w/100,w/100);
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,45);
    ctx.bezierCurveTo(-28,27,-53,7,-48,-14);ctx.bezierCurveTo(-42,-41,-11,-43,0,-20);
    ctx.bezierCurveTo(11,-43,42,-41,48,-14);ctx.bezierCurveTo(53,7,28,27,0,45);ctx.fill();ctx.clip();
    poly([[-53,-14],[43,-48],[49,-17],[-50,21]],'#ffffff65');
    poly([[-49,27],[56,-8],[56,3],[-49,39]],'#ffffff7a');ctx.restore();
  }
  // Story time holds at the payoff. Ambient motion keeps its own clock.
  function ambientTime() {
    return t + idleElapsed;
  }
  function twinkle(x:any,y:any,size:any,color:any,offset = 0,strength = 1) {
    const phase = ambientTime() * 2.4 + offset;
    const glow = .5 + .5 * Math.sin(phase);
    sparkle(x, y, size * (.65 + .35 * glow), color, .15 * Math.sin(phase), strength * (.3 + .7 * glow));
  }
  function dust(count:any,y1:any,y2:any) {
    for(let i=0;i<count;i++){
      const phase=fract(ambientTime()*.46+seed(i+75));
      const glow=Math.pow(Math.sin(Math.PI*phase),5);
      sparkle(18+354*seed(i),y1+(y2-y1)*seed(i+40),2+11*glow,colors[i%5],i*.21, .14+.72*glow);
    }
  }

  function bedazzled() {
    dust(29,85,655);
    ctx.strokeStyle='#a591c449';ctx.lineWidth=2;
    for(const r of [131,155]){ctx.beginPath();ctx.ellipse(195,345,r,r*.81,0,0,tau);ctx.stroke();}
    const rings=Array.from({length:12},(_,i)=>{const a=t*.9+i*tau/12;return {i,a,x:195+147*Math.cos(a),y:345+99*Math.sin(a)}});
    const drawGem=(g:any)=>{gem(g.x,g.y,14+4*Math.sin(g.a),g.a*.5,colors[g.i%5]);sparkle(g.x-7,g.y-9,11*Math.pow(Math.max(0,Math.sin(t*2-g.i)),4),'#fff8fe')};
    rings.filter(g=>g.y<345).forEach(drawGem);
    face(195,340+6*Math.sin(t*2),206+6*Math.sin(t*2),.1*Math.sin(t*1.5),1,1,true);
    rings.filter(g=>g.y>=345).forEach(drawGem);
    for(let i=0;i<4;i++){const a=t*1.35+i*tau/4;sparkle(195+104*Math.cos(a),342+88*Math.sin(a),14+9*Math.sin(a)**2,'#fff5d9',a);}
  }
  function holoCrush() {
    dust(17,95,620);
    for(let i=0;i<13;i++){
      const p=fract(t*.27+i/13);
      const x=195+Math.cos(i*2.4)*150*(.32+.68*p);
      const y=660-p*560;
      ctx.save();ctx.globalAlpha=Math.sin(p*Math.PI)*.85;
      heart(x,y,34+seed(i+1)*43,Math.sin(t+i)*.23,colors[i%5]);ctx.restore();
    }
    const wobble=Math.sin(t*2.7);
    heart(195,355,282+9*wobble,.08*Math.sin(t),'#ed87c8');
    heart(195,347,258+9*wobble,.08*Math.sin(t),'#b7a8fa');
    face(195,346,172+6*wobble,.08*Math.sin(t),1,1,true);
    sparkle(97,290,27+5*wobble,'#fff3fa',-.1);
    sparkle(290,395,22-6*wobble,'#fff3fa',.15);
  }
  function discoBae() {
    const cx=195, cy=168, radius=68;
    for(let i=0;i<6;i++){
      const a=t*.38+i*tau/6;
      poly([[cx,cy],[cx+680*Math.cos(a-.1),cy+680*Math.sin(a-.1)],[cx+680*Math.cos(a+.1),cy+680*Math.sin(a+.1)]],['#eea5e320','#91ddf621','#eccc9c18'][i%3]);
    }
    dust(24,115,630);panel(192,42,6,61,3,'#a79bbd');disk(cx,cy,radius,'#a098c3');
    ctx.save();ctx.beginPath();ctx.arc(cx,cy,radius,0,tau);ctx.clip();
    const scroll=fract(t*.9)*15;
    for(let row=0;row<10;row++)for(let col=0;col<11;col++){
      const x=110+col*15+scroll,y=95+row*15;
      const index=((row*3+col-Math.floor(t*.9))%5+5)%5;
      ctx.fillStyle=colors[index];ctx.fillRect(x,y,13,13);
    }
    ctx.restore();sparkle(236,130,25,'#fff7ed');
    const beat=Math.sin(t*tau*1.25);
    for(let i=0;i<3;i++){const x=77+i*118;face(x+11*Math.sin(t*2+i),431+(i===1?0:72)-22*Math.abs(Math.sin(t*3+i)),i===1?164:107, .16*beat*(i%2?1:-1),1+.06*beat,1,true);}
    for(let i=0;i<8;i++)sparkle(39+i*45,608+18*Math.sin(t*3+i),8+7*Math.sin(t*4+i)**2,colors[i%5]);
  }
  function charmDrop() {
    dust(15,94,653);
    ctx.save();ctx.translate(195,72);ctx.rotate(.21*Math.sin(t*1.9));
    panel(-3,0,6,401,3,'#c99eb5');
    for(let i=0;i<13;i++) {const y=15+i*23;disk(0,y,9,colors[i%5]);disk(-2,y-3,2.5,'#fff2ed');}
    const pend=.16*Math.sin(t*1.9-.8);
    ctx.save();ctx.translate(0,292);ctx.rotate(pend);
    heart(0,105,237,.06,'#f5a7c9');face(0,98,164,0,1,1,true);
    gem(-84,134,23,-.2,'#ffb0dd');gem(84,134,23,.2,'#abeadd');
    panel(-3,185,6,48,3,'#d6adc5');heart(0,231,56,-.12,'#f7b3d6');
    sparkle(100,88,18,'#ffe7a4');sparkle(-98,62,20,'#fff5fa');ctx.restore();ctx.restore();
  }
  function pov() {
    const p=fract(t/4.4);
    const pop=ease((p-.16)/.08)-ease((p-.69)/.2);
    const settle=pop*.025*Math.sin((p-.24)*34);
    const width=126+pop*205;
    ctx.save();ctx.translate(195,355);
    for(let i=0;i<13;i++){
      const a=i*tau/13+ambientTime()*.14;ctx.save();ctx.rotate(a);ctx.globalAlpha=pop*(.21+.04*Math.sin(ambientTime()*2+i*.5));
      poly([[0,0],[610,-27],[610,26]],i%2?'#f7b7d5':'#d1b6ff');ctx.restore();
    }
    ctx.restore();
    panel(73,119,244,53,22,'#f3d2ef');text('POV: you miss me',195,146,22,'#442749');
    face(195,360+9*Math.sin(p*tau),width, .13*(1-pop)+settle,1,1,true);
    ctx.save();ctx.globalAlpha=ease((p-.28)/.08)*(1-ease((p-.70)/.12));
    panel(116,544,158,45,15,'#fff0b5');text('be honest.',195,567,23,'#3b2842');ctx.restore();
  }
  function reactionStack() {
    const p=fract(t/5.6), labels=['me when you text','me again','still me','very normal about you'];
    for(let i=0;i<4;i++){
      const enter=ease((p-i*.14)/.12), exit=ease((p-.79-i*.035)/.09);
      const opacity=enter*(1-exit);
      if(opacity<=0)continue;
      ctx.save();ctx.globalAlpha=opacity;ctx.translate(187+(i%2?38:-18)+exit*190,240+i*97+(1-enter)*85);ctx.rotate((i%2?1:-1)*(.10-.04*enter));
      panel(-120,-53,240,106,20,['#f6c3dc','#e4d4ff','#c7eee1','#ffe7b1'][i]);
      face(-68,0,82,.10);text(labels[i],35,3,i===3?13:17,'#44334a',700);
      ctx.restore();
    }
    for(let i=0;i<6;i++)twinkle(42+57*i,117+Math.sin(ambientTime()*2+i)*10,12,colors[i%5],i);
  }
  function overload() {
    const p = fract(t / 5.5);
    const progress = clamp((p - .08) / .48);
    const burst = ease((p - .57) / .14);
    const fade = 1 - ease((p - .83) / .16);
    // Four equally spaced stations per edge, with each corner counted once.
    for (let i = 0; i < 16; i++) {
      const edge = Math.floor(i / 4);
      const offset = (i % 4) * 85;
      const x = [25 + offset, 365, 365 - offset, 25][edge];
      const y = [185, 185 + offset, 525, 525 - offset][edge];
      face(195 + (x - 195) * burst, 355 + (y - 355) * burst, 49, 0, 1, burst * fade, true);
    }
    const shake = ambientTime() * 16;
    const intensity = burst * fade;
    ctx.save();
    ctx.translate(195 + 4.5 * intensity * Math.sin(shake), 355 + 1.6 * intensity * Math.sin(shake * 2));
    ctx.rotate(.016 * intensity * Math.sin(shake + .6));
    panel(-152,-111,304,222,17,'#f6eafa');panel(-152,-111,304,45,16,'#c7a9ec');
    text('Cuteness check',0,-89,19,'#3f3150');
    for(let i=0;i<3;i++)disk(-130+i*12,-89,3.5,'#6b527c');
    face(0,-13,92+27*burst*fade,0,1,1);
    panel(-116,50,232,16,8,'#dfcfe9');if(progress>0)panel(-116,50,232*progress,16,8,'#9875cb');
    text(p<.57?`${Math.round(progress*100)}%`:'Too cute. System error.',0,89,18,'#51365d');ctx.restore();
    twinkle(320,224,15,'#ffedb6',0,burst*fade);twinkle(66,482,15,'#f9b5df',2,burst*fade);
  }
  function starfall() {
    disk(195, 348, 140, '#414375');
    disk(195, 348, 116, '#4f5083');
    dust(18, 95, 640);
    for (let i = 0; i < 11; i++) {
      const phase = fract(t * (.30 + .13 * seed(i)) + seed(i + 90));
      const x = -100 + phase * 600;
      const y = 110 + seed(i + 47) * 400 + phase * 155;
      ctx.save();
      ctx.globalAlpha = Math.sin(Math.PI * phase) * .95;
      poly([[x, y], [x - 95, y - 37], [x - 14, y - 12]], colors[i % 5]);
      sparkle(x, y, 12 + 15 * seed(i + 1), '#fff7d6', .35);
      ctx.restore();
    }
    face(195, 348 + Math.sin(t * 2) * 8, 218, .06 * Math.sin(t * 2), 1, 1, true);
    sparkle(132, 275, 16 + 6 * Math.sin(t * 2) ** 2, '#fcf0ff', -.2);
    sparkle(255, 427, 17 + 7 * Math.cos(t * 2) ** 2, '#bdf4e9', .3);
  }

  function gemReveal() {
    const phase = fract(t / 4.8);
    const open = ease((phase - .12) / .24) * (1 - ease((phase - .73) / .25));
    dust(19, 80, 655);
    disk(195, 350, 106 + 24 * open, '#494677');
    face(195, 354, 132 + 66 * open, 0, 1, open, true);
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(195, 350);
      ctx.rotate(i * tau / 4);
      ctx.translate(0, -open * 87);
      ctx.scale(1 - .26 * open, 1 - .32 * open);
      poly([[0, 0], [-96, -88], [-55, -132], [55, -132], [96, -88]], colors[i]);
      poly([[-96, -88], [-55, -132], [55, -132], [96, -88], [0, -67]], '#fff4fb94');
      poly([[0, 0], [0, -67], [96, -88]], '#8479c7');
      twinkle(39, -116, 10 + open * 11, '#fff4ef', i, .45 + open * .55);
      ctx.restore();
    }
  }

  function glossPass() {
    dust(14, 96, 638);
    const tilt = .10 * Math.sin(t * 1.6);
    ctx.save();
    ctx.translate(195, 355 + 8 * Math.sin(t * 1.7));
    ctx.rotate(tilt);
    panel(-119, -172, 238, 344, 29, '#f7deff');
    panel(-111, -164, 222, 328, 23, '#a69ddf');
    panel(-103, -155, 206, 309, 20, '#e3c6f1');
    ctx.save();
    ctx.beginPath();ctx.roundRect(-103, -155, 206, 309, 20);ctx.clip();
    poly([[-104, 109], [103, -113], [103, 13], [-104, 205]], '#b5e9e0');
    poly([[-104, -21], [66, -156], [102, -156], [-104, 49]], '#f8b8df');
    const sweep = -410 + 720 * fract(t * .43);
    poly([[sweep - 93, 176], [sweep + 58, -176], [sweep + 96, -176], [sweep - 55, 176]], '#fff9ff9e');
    poly([[sweep - 45, 176], [sweep + 106, -176], [sweep + 117, -176], [sweep - 34, 176]], '#fffdfeca');
    ctx.restore();
    face(0, -6, 207, -.04 * Math.sin(t * 1.6), 1, 1, true);
    text('1 OF 1', 0, 126, 17, '#563c71');
    sparkle(-98, -137, 19 + 7 * Math.sin(t * 2) ** 2, '#fff9ee', .18);
    sparkle(103, 118, 22, '#fff5fc', -.2);
    ctx.restore();
  }















  function sideQuest() {
    disk(301, 190, 49, '#f8d696');
    poly([[0, 435], [101, 307], [194, 423], [273, 334], [390, 441], [390, 600], [0, 600]], '#57665a');
    panel(0, 492, 390, 115, 0, '#71826a');
    panel(0, 492, 390, 16, 0, '#a3a883');
    for (let i = 0; i < 9; i++) {
      const x = ((i * 55 - t * 176) % 495 + 495) % 495 - 55;
      panel(x, 542 + i % 2 * 23, 24, 5, 2, '#8c9b7a');
    }
    if (collected < 3) {
      for (const item of questHearts()) heart(item.x, item.y, 52, 0, item.color);
    }
    drawHeartFlights(195, 139);
    // Collecting the heart at the apex must leave the same jump active until landing.
    let lift = 0;
    for (const catchTime of catches) {
      const fromPeak = Math.abs(t - catchTime);
      if (fromPeak < questRunner.jumpDuration / 2) {
        lift = 88 * Math.cos(Math.PI * fromPeak / questRunner.jumpDuration);
        break;
      }
    }
    panel(103, 111, 184, 56, 16, '#f8e9c8');
    text(`HEARTS  ${collected} / 3`, 195, 139, 22, '#405245');
    face(questRunner.x, questRunner.y - lift, 123, -.13 * lift / 88, 1, 1, true);
    if (finished) {
      text('QUEST COMPLETE', 195, 610, 20, '#ffe9ad');
      twinkle(70, 610, 12, '#ffe9ad');
      twinkle(320, 610, 12, '#ffe9ad', 2);
    }
  }

  function photoBooth() {
    const phase = fract(t / 6.0);
    const feed = ease((phase - .10) / .19) * 103 + ease((phase - .32) / .19) * 103 + ease((phase - .54) / .18) * 135;
    const fade = 1 - ease((phase - .85) / .14);
    panel(63, 105, 264, 163, 27, '#a38ac1');
    panel(79, 121, 232, 131, 19, '#bea5d6');
    disk(195, 174, 32, '#514264');disk(195, 174, 23, '#6c5e8c');disk(185, 165, 8, '#e5caf6');
    twinkle(185, 165, 12, '#f7dfff', 0, .75);
    panel(102, 226, 186, 20, 10, '#3a2c48');
    ctx.save();
    ctx.beginPath();ctx.rect(0, 236, 390, 444);ctx.clip();
    ctx.globalAlpha = fade;
    ctx.translate(195, 236 + feed - 334);
    panel(-82, 0, 164, 334, 8, '#fff0dd');
    for (let i = 0; i < 3; i++) {
      const y = 12 + 102 * i;
      panel(-70, y, 140, 91, 6, ['#d2b6e5', '#efc1d7', '#b8dcde'][i]);
      ctx.save();ctx.beginPath();ctx.roundRect(-70, y, 140, 91, 6);ctx.clip();
      face([0, 28, -12][i], y + [46, 58, 62][i], [83, 132, 179][i], [0, -.19, .29][i]);
      ctx.restore();
    }
    text('perfect. no notes.', 0, 322, 14, '#594166');ctx.restore();
  }
  function pillowPeek() {
    const phase = fract(t / 6.2);
    const peek = ease((phase - .08) / .23) * (1 - ease((phase - .66) / .25));
    disk(300, 167, 48, '#f6d99b');
    disk(320, 150, 43, '#37314b');
    for (let i = 0; i < 13; i++) {
      sparkle(35 + seed(i) * 318, 101 + seed(i + 20) * 223, 4 + 6 * Math.sin(ambientTime() + i) ** 2, '#ecd7bd', 0, .55);
    }
    panel(36, 338, 318, 235, 41, '#827196');
    panel(53, 354, 284, 201, 35, '#a997b3');
    ctx.save();ctx.beginPath();ctx.rect(0, 240, 390, 263);ctx.clip();
    face(195, 554 - 150 * peek, 192, -.10 * peek + .03 * Math.sin(t * 2), 1, 1);
    ctx.restore();
    panel(33, 471, 324, 132, 30, '#c796b0');
    panel(33, 471, 324, 25, 12, '#edbbd0');
    for (let i = 0; i < 6; i++) panel(58 + i * 50, 511, 17, 54, 8, '#d5a5be');
    const bubble = ease((phase - .26) / .12) * (1 - ease((phase - .65) / .15));
    ctx.save();ctx.globalAlpha = bubble;
    caption('okay, one more goodnight.', 248, 273, '#f9e4d7', '#614563');
    ctx.restore();
  }



  function heartCatch() {
    for (let i = 0; i < 11; i++) twinkle(29 + seed(i) * 332, 130 + seed(i + 10) * 430, 3 + seed(i + 20) * 5, '#c8afdb', i, .65);
    face(195, 314 + 9 * Math.sin(t * 1.7), 182, .09 * Math.sin(t), 1, 1);
    if (collected < 3) {
      for (const item of fallingHearts()) heart(item.x, item.y, 57, 0, item.color);
    }
    drawHeartFlights(195, 579);
    panel(112, 563, 166, 60, 23, '#c98cad');
    panel(112, 561, 166, 13, 6, '#ffd2e1');
    text(`${collected} / 3`, 195, 593, 24, '#fff0ed');
    if (collected === 3) {
      caption('love secured.', 168, 167, '#ffd4e4', '#62394f');
      twinkle(99, 178, 15, '#ffe9a4');twinkle(289, 178, 15, '#ffe9a4', 2);
    }
  }





  function caption(label:any,y:any,width:any,fill:any,ink:any) {
    panel((390 - width) / 2, y - 23, width, 46, 16, fill);
    text(label, 195, y, 18, ink);
  }

  function reveal(start:any,up:any,end:any,down:any,phase:any) {
    return ease((phase - start) / up) * (1 - ease((phase - end) / down));
  }

  function snow() {
    const time = ambientTime();
    for (let i = 0; i < 30; i++) {
      const x = seed(i + 10) * 390 + 12 * Math.sin(time + i);
      const y = 42 + fract(time * (.08 + seed(i) * .09) + seed(i + 50)) * 612;
      disk(x, y, 1.5 + seed(i + 36) * 2.6, i % 3 ? '#ffefe0a8' : '#ffefe0');
    }
  }

  function gift(x:any,y:any,width:any,height:any,ribbon:any,paper:any) {
    panel(x - width / 2, y, width, height, 13, paper);
    panel(x - 15, y, 30, height, 3, ribbon);
    panel(x - width / 2 - 6, y - 13, width + 12, 23, 7, paper);
    panel(x - 15, y - 13, 30, 23, 3, ribbon);
  }

  function santaHat(x:any,y:any,width:any,tilt = 0) {
    ctx.save();
    translateAvatar(x, y);
    ctx.rotate(tilt);
    ctx.scale(width / 116, width / 116);
    ctx.fillStyle = '#dc6570';
    ctx.beginPath();
    ctx.moveTo(-53, 1);
    ctx.bezierCurveTo(-50, -27, -40, -62, -12, -69);
    ctx.bezierCurveTo(22, -78, 53, -52, 63, -28);
    ctx.bezierCurveTo(69, -14, 56, -14, 50, -22);
    ctx.bezierCurveTo(44, -30, 37, -36, 28, -40);
    ctx.bezierCurveTo(36, -27, 45, -12, 51, 1);
    ctx.closePath();
    ctx.fill();
    panel(-58, -8, 116, 19, 9, '#fff0db');
    disk(60, -22, 12, '#fff0db');
    ctx.restore();
  }

  function santaSideQuest() {
    const phase = fract(t / 6.2);
    const peek = reveal(.09, .27, .68, .22, phase);
    disk(302, 159, 45, '#f8e1a7');
    snow();
    poly([[0, 519], [195, 394], [390, 519], [390, 637], [0, 637]], '#57354b');
    poly([[0, 510], [195, 383], [390, 510], [390, 528], [195, 405], [0, 530]], '#e7d5d7');
    const y = 469 - 141 * peek;
    ctx.save();ctx.beginPath();ctx.rect(0, 174, 390, 253);ctx.clip();
    face(195, y, 164, 0, 1, 1, true);
    santaHat(192, y - 52, 93.6, -.035);
    ctx.restore();
    panel(117, 410, 156, 160, 11, '#aa6866');
    for (let row = 0; row < 4; row++) for (let col = 0; col < 3; col++) {
      panel(126 + col * 46, 431 + row * 32, 38, 24, 5, (row + col) % 2 ? '#bd7973' : '#c6857c');
    }
    panel(106, 401, 178, 22, 9, '#f7e7e2');
    gift(288, 521, 56, 45, '#f8d691', '#8dad92');
    ctx.save();ctx.globalAlpha = reveal(.29,.11,.68,.12,phase);
    caption('Santa sent me.', 159, 181, '#fff0df', '#713b49');ctx.restore();
  }

  function peaceOffering() {
    const phase = fract(t / 6.3);
    const offer = reveal(.08, .29, .75, .21, phase);
    disk(195, 339, 135, '#695367');
    face(195, 342 - 13 * offer, 182, -.09 * offer, 1, 1, true);
    const cardY = 630 - 164 * offer;
    ctx.save();ctx.translate(195, cardY);ctx.rotate(-.09 * (1 - offer));ctx.globalAlpha = offer;
    panel(-133, -50, 266, 104, 21, '#fce7d5');
    text('I’m sorry.', 0, -13, 28, '#634457');
    text('Can we talk when you’re ready?', 0, 21, 14, '#634457', 600);
    ctx.restore();
    panel(279, 253, 4, 77, 2, '#dac0af');
    poly([[282, 253], [334, 248 + 5 * Math.sin(ambientTime() * 2)], [334, 280], [282, 286]], '#fff4e5');
    heart(305, 269, 19, 0, '#d3959c');
  }

  function goodMorning() {
    const phase = fract(t / 5.8);
    const rise = reveal(.03, .34, .73, .23, phase);
    const y = 508 - 191 * rise;
    ctx.save();ctx.beginPath();ctx.rect(0, 104, 390, 403);ctx.clip();
    for (let i = 0; i < 12; i++) {
      const a = i * tau / 12 + ambientTime() * .12;
      poly([[195 + Math.cos(a) * 99, y + Math.sin(a) * 99],
        [195 + Math.cos(a - .10) * 147, y + Math.sin(a - .10) * 147],
        [195 + Math.cos(a + .10) * 147, y + Math.sin(a + .10) * 147]], '#ffc984');
    }
    disk(195, y, 95, '#ffd897');
    face(195, y, 157, .08 * Math.sin(t * 2), 1, 1);
    ctx.restore();
    poly([[0, 490], [93, 444], [178, 485], [277, 431], [390, 481], [390, 640], [0, 640]], '#a97b7f');
    poly([[0, 546], [114, 487], [216, 520], [318, 477], [390, 518], [390, 654], [0, 654]], '#946a78');
    ctx.save();ctx.globalAlpha = reveal(.25,.14,.74,.15,phase);
    caption('morning, cutie.', 550, 196, '#fff0d4', '#704a59');ctx.restore();
  }

  function ellipse(x:any,y:any,width:any,height:any,color:any,angle = 0) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, width, height, angle, 0, tau);
    ctx.fill();
  }

  function badgeStar(x:any,y:any,radius:any,color:any,angle = 0) {
    const points = Array.from({length: 10}, (_, i) => {
      const r = i % 2 ? radius * .49 : radius;
      const a = angle - Math.PI / 2 + i * tau / 10;
      return [x + r * Math.cos(a), y + r * Math.sin(a)];
    });
    poly(points, color);
  }

  function treeTopper() {
    const phase = fract(t / 6.4);
    const rise = ease((phase - .05) / .32);
    const drop = ease((phase - .77) / .22);
    const climb = rise * (1 - drop);
    snow();
    ellipse(195, 588, 141, 20, '#477168');
    panel(177, 492, 36, 84, 7, '#a07861');
    poly([[195, 252], [355, 551], [35, 551]], '#5c9f81');
    poly([[195, 248], [322, 484], [68, 484]], '#70b091');
    poly([[195, 238], [286, 409], [104, 409]], '#8abe9c');
    const ornaments = [[195,330],[161,369],[230,369],[131,428],[195,424],[259,428],[104,506],[158,495],[230,496],[286,506]];
    ornaments.forEach(([x,y], i) => {
      const glow = .5 + .5 * Math.sin(ambientTime() * 3 + i * .8);
      disk(x, y, 7, ['#f7b4b7', '#ffe0a0', '#d5d0f6'][i % 3]);
      sparkle(x + 5, y - 6, 4 + 8 * glow, '#fff6d4', .1, glow * climb);
    });
    const y = 612 - 375 * climb;
    const alpha = ease(phase / .07) * (1 - ease((phase - .92) / .08));
    ctx.save();ctx.globalAlpha = alpha;
    badgeStar(195, y, 67, '#f5c66f', .12 * Math.sin(t * 2) * (1 - climb));
    badgeStar(195, y, 58, '#ffe8a3');
    face(195, y + 2, 89, .10 * Math.sin(t * 2) * (1 - climb), 1, alpha);
    ctx.restore();
    ctx.save();ctx.globalAlpha = reveal(.32, .13, .74, .14, phase);
    caption('I’m the tree topper now.', 139, 259, '#fff0cd', '#3b5f54');ctx.restore();
  }

  function sleighMode() {
    const phase = fract(t / 6);
    const travel = ease(phase / .32) - ease((phase - .61) / .34);
    const leaveRight = ease((phase - .61) / .34);
    const x = -156 + 351 * travel + 752 * leaveRight;
    const y = 416 - 12 * Math.sin(t * 3.7);
    disk(292, 158, 48, '#f2d8a5');
    snow();
    poly([[0, 528], [88, 457], [184, 513], [277, 466], [390, 529], [390, 647], [0, 647]], '#4c6681');
    poly([[0, 572], [106, 508], [228, 564], [308, 518], [390, 563], [390, 646], [0, 646]], '#7895a7');
    const delivered = ease((phase - .37) / .18);
    const giftFade = 1 - ease((phase - .82) / .17);
    if (delivered > 0) {
      ctx.save();ctx.globalAlpha = giftFade;
      gift(254 + 42 * delivered, 434 + 96 * delivered - 78 * Math.sin(delivered * Math.PI), 56, 52, '#eecd8d', '#9abd9b');
      twinkle(323, 503, 19, '#fff1c8', 0, delivered);
      ctx.restore();
    }
    ctx.save();ctx.translate(x, y);ctx.rotate(.055 * Math.sin(t * 3.7));
    for (let i = 0; i < 3; i++) panel(-160 - i * 13, 20 + i * 22, 34 + i * 5, 5, 3, '#e9e9ee85');
    face(-19, -47, 118, -.09);
    santaHat(-20, -86, 68, -.09);
    ctx.save();ctx.globalAlpha = 1 - delivered;gift(53, -37, 55, 51, '#eecd8d', '#9abd9b');ctx.restore();
    poly([[-104, -1], [91, -1], [112, -26], [123, -16], [102, 55], [-83, 55]], '#cf747b');
    panel(-94, 3, 189, 11, 5, '#f1a295');
    panel(-64, 52, 7, 22, 3, '#f5d594');panel(56, 52, 7, 22, 3, '#f5d594');
    ctx.strokeStyle = '#f5d594';ctx.lineWidth = 8;ctx.lineCap = 'round';
    ctx.beginPath();ctx.moveTo(-104,74);ctx.lineTo(83,74);ctx.quadraticCurveTo(111,74,116,53);ctx.stroke();ctx.restore();
    ctx.save();ctx.globalAlpha = reveal(.19, .10, .77, .16, phase);
    caption(delivered > .86 ? 'Delivered. Barely.' : 'Sleigh delivery incoming.', 153, 263, '#eef0ef', '#3b526d');ctx.restore();
  }

  function dinnerRoll(x:any,y:any,width:any,tilt:any) {
    ctx.save();ctx.translate(x, y);ctx.rotate(tilt);ctx.scale(width / 76, width / 76);
    ellipse(0, 5, 38, 26, '#c58148');
    ellipse(0, 0, 36, 23, '#e8ac68');
    ctx.strokeStyle = '#ffe0a5';ctx.lineWidth = 4;ctx.lineCap = 'round';
    for (const offset of [-14, 0, 14]) {
      ctx.beginPath();ctx.moveTo(offset - 3, -10);ctx.quadraticCurveTo(offset + 5, -5, offset + 3, 3);ctx.stroke();
    }
    ctx.restore();
  }

  function rollModel() {
    const phase = fract(t / 6.2);
    const pop = reveal(.14, .24, .73, .23, phase);
    const lift = Math.sin(ease((phase - .14) / .24) * Math.PI) * 28;
    ellipse(195, 386, 152, 154, '#8c5546');
    panel(0, 542, 390, 99, 0, '#68483f');
    panel(0, 542, 390, 9, 0, '#b57c59');
    ellipse(195, 553, 145, 19, '#563c36');
    ellipse(195, 438, 132, 39, '#d59c67');
    ellipse(195, 440, 119, 28, '#8c593c');
    for (const [i, x] of [97, 147, 243, 293].entries()) {
      const bounce = reveal(.20 + i * .025, .12, .40 + i * .03, .15, phase);
      dinnerRoll(x, 435 - 72 * bounce, 76, (i - 1.5) * .16 + bounce * .5 * (i % 2 ? 1 : -1));
    }
    ctx.save();ctx.beginPath();ctx.rect(45, 188, 300, 259);ctx.clip();
    face(195, 512 - 166 * pop - lift, 156, .065 * Math.sin(t * 3) * pop, 1, 1, true);
    ctx.restore();
    poly([[63, 446], [327, 446], [302, 528], [88, 528]], '#b77c55');
    panel(64, 439, 262, 19, 9, '#f0ba83');
    for (let i = 0; i < 7; i++) {
      const x = 98 + i * 32;
      panel(x, 464, 12, 55, 6, '#cf9569');
    }
    panel(88, 489, 214, 8, 4, '#dda575');
    panel(88, 519, 214, 12, 6, '#a96e4a');
    for (let i = 0; i < 4; i++) {
      const x = [89, 132, 257, 300][i];
      twinkle(x, 300 + 16 * Math.sin(ambientTime() * 1.8 + i), 16, '#ffe0a3', i, pop);
    }
    ctx.save();ctx.globalAlpha = reveal(.34, .10, .75, .13, phase);
    caption('I came for the rolls.', 153, 217, '#ffe9cb', '#70463a');ctx.restore();
  }

  function gratitudeReceipt() {
    const phase = fract(t / 7.2);
    const feed = ease((phase - .10) / .15) * 85 + ease((phase - .28) / .18) * 86 + ease((phase - .49) / .20) * 154;
    const retract = ease((phase - .83) / .16);
    const visible = feed * (1 - retract);
    ellipse(195, 393, 158, 172, '#706064');
    ctx.save();ctx.beginPath();ctx.rect(61, 263, 268, 344);ctx.clip();
    ctx.translate(195, 263 + visible - 325);
    panel(-110, 0, 220, 318, 5, '#fff0d5');
    for (let i = 0; i < 10; i++) poly([[-110 + i * 22, 316], [-88 + i * 22, 316], [-99 + i * 22, 325]], '#fff0d5');
    text('GRATEFUL FOR', 0, 35, 21, '#65444c');
    panel(-86, 58, 172, 2, 1, '#cbac95');
    text('Second helpings', 0, 81, 17, '#684852', 600);
    text('Our dumb jokes', 0, 110, 17, '#684852', 600);
    text('You, obviously.', 0, 145, 21, '#a55366');
    disk(0, 222, 57, '#f2c7ba');
    face(0, 223, 114, .04 * Math.sin(t * 2));
    panel(-86, 281, 172, 2, 1, '#cbac95');
    text('TOTAL: 10/10', 0, 299, 16, '#65444c');
    ctx.restore();
    panel(54, 162, 282, 106, 23, '#b47e79');
    panel(65, 173, 260, 69, 16, '#d69e8a');
    panel(80, 244, 230, 22, 9, '#69464c');
    disk(292, 201, 8, visible > 280 ? '#def1aa' : '#ffe5ad');
    heart(195, 204, 42, 0, '#ffe4ce');
    const done = reveal(.65, .08, .84, .14, phase);
    twinkle(57, 422, 17, '#fff1c1', 0, done);
    twinkle(333, 501, 18, '#fbc1d4', 2, done);
  }

  function cakeJumpScare() {
    const phase = fract(t / 5.5);
    const pop = reveal(.27, .10, .73, .22, phase);
    const overshoot = Math.sin(ease((phase - .27) / .18) * Math.PI) * 23;
    ellipse(195, 574, 142, 21, '#9a719f');
    const center = 550 - 240 * pop - overshoot;
    ctx.save();ctx.beginPath();ctx.rect(0, 135, 390, 331);ctx.clip();
    face(195, center, 173, -.12 * overshoot / 23, 1, 1, true);ctx.restore();
    panel(82, 450, 226, 112, 23, '#d19baf');
    panel(82, 445, 226, 35, 16, '#ffdfdc');
    panel(89, 514, 212, 12, 6, '#efb9bb');
    for (let i = 0; i < 5; i++) {
      const x = [99, 147, 195, 243, 291][i];
      panel(x - 4, 405, 8, 42, 4, colors[i]);
      const flame = 1 - reveal(.27,.06,.78,.18,phase);
      ctx.save();ctx.globalAlpha = flame;
      ellipse(x, 397, 5 + Math.sin(t * 14 + i), 9, '#ffe0a0');ctx.restore();
    }
    for (let i = 0; i < 20; i++) {
      const age = (phase - .27 - seed(i) * .035) / .38;
      if (age <= 0 || age >= 1) continue;
      const angle = -Math.PI + seed(i + 20) * Math.PI;
      const speed = 134 + seed(i + 40) * 136;
      const x = 195 + Math.cos(angle) * speed * age;
      const y = 396 + Math.sin(angle) * speed * age + 120 * age ** 2;
      sparkle(x, y, 6 + 8 * seed(i + 60), colors[i % 5], age * 3, Math.sin(Math.PI * age));
    }
    ctx.save();ctx.globalAlpha = reveal(.33, .08, .73, .18, phase);
    caption('Plot twist: I’m the gift.', 153, 259, '#fce8f2', '#6d4e77');ctx.restore();
    // Keep the frosting highlights separate from the one-shot star burst.
    ctx.save();
    ctx.globalAlpha = .25 + .65 * (.5 + .5 * Math.sin(ambientTime() * 2.2));
    ellipse(116, 460, 12, 3, '#fff5e7', -.1);
    ctx.globalAlpha = .25 + .65 * (.5 + .5 * Math.sin(ambientTime() * 2.2 + 2));
    ellipse(267, 460, 9, 3, '#fff5e7', .1);
    ctx.restore();
  }


 switch(mode){case 0:bedazzled();break;case 1:holoCrush();break;case 2:discoBae();break;case 3:charmDrop();break;case 4:starfall();break;case 5:gemReveal();break;case 6:glossPass();break;case 7:pov();break;case 8:reactionStack();break;case 9:overload();break;case 10:sideQuest();break;case 11:photoBooth();break;case 12:heartCatch();break;case 13:pillowPeek();break;case 14:peaceOffering();break;case 15:goodMorning();break;case 16:santaSideQuest();break;case 17:treeTopper();break;case 18:sleighMode();break;case 19:rollModel();break;case 20:gratitudeReceipt();break;case 21:cakeJumpScare();break;}
}
