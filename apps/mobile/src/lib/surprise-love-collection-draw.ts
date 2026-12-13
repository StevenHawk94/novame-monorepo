// @ts-nocheck
// Scene geometry and timing from burrow-animation-collection (3).html.
// Source SHA-256: 48f2a26d7a2f6b1ad0b4116abf6de97bfa8121a8d73fe175c9d7a4a58e723ad3.
import type {SkImage} from '@shopify/react-native-skia';
import type {SurpriseLoveContext} from './surprise-love-context';

const stories=[["Brain Full of You","Brain full. It’s all you.","One more thought won’t hurt."],["Win a Clingy Me","You won a clingy me.","No returns. Only cuddles."],["You on Every Channel","Every channel leads to you.","Guess I have a favorite."],["Default Setting is You","You’re my default setting.","Saved. Forever."]];
const durations=[7,7,10.5,7,6.72,8.38,4,9.8,3.3,10.55,6.4,8.3,4.8,4.5,5,7.6,6,4.5,8.8,7.28,0.3];
const loops=[false,false,false,false,true,true,true,true,true,false,true,false,false,false,false,false,false,false,true,true,true];
const comicLetters={
  "1":0,"0":1,"%":2,
 A:3,B:4,C:5,D:6,E:7,F:8,G:9,H:10,I:11,J:12,K:13,L:14,M:15,N:16,O:1,P:17,Q:18,R:19,S:20,T:21,U:22,V:23,W:24,X:25,Y:26,Z:27,'?':28,',':29,'…':30,':':31,'.':32,'!':33,'’':34
};
const clawPrizeHeart=35;
const rainbowSpeechOutline=36;
const dayColors=['#f5c394','#c1dbca','#aaa5d4'];
const dayGroundColors=['#b57b7b','#849b8c','#e2a28e'];
const heartChaseFrames=[[[239,0],[]],[[240,2],[]],[[240,2],[[48,283,56,21,"#ff42f7"]]],[[240,2],[[49,262,56,43,"#ff42f7"],[144,289,50,11,"#ff10f7"]]],[[240,2],[[144,261,50,35,"#ff10f7"],[50,281,52,40,"#ff42f7"]]],[[240,2],[[137,288,50,37,"#ff10f7"],[52,294,55,41,"#ff42f7"]]],[[242,-3],[[139,303,48,33,"#ff10f7"],[60,306,55,42,"#ff42f7"]]],[[242,-3],[[348,290,49,11,"#ff42f7"],[154,321,52,35,"#ff10f7"],[60,328,60,48,"#ff42f7"]]],[[242,-3],[[344,255,49,34,"#ff42f7"],[429,290,54,10,"#ff00ff"],[166,324,67,49,"#ff10f7"],[66,344,59,48,"#ff42f7"]]],[[242,-3],[[422,258,56,43,"#ff00ff"],[344,272,50,37,"#ff42f7"],[178,337,63,55,"#ff10f7"],[72,358,95,73,"#ff42f7"]]],[[242,-3],[[418,282,52,41,"#ff00ff"],[342,289,51,37,"#ff42f7"],[184,347,105,75,"#ff10f7"],[78,373,95,74,"#ff42f7"]]],[[239,-1],[[432,305,67,49,"#ff00ff"],[328,306,49,33,"#ff42f7"],[200,359,101,87,"#ff10f7"],[78,397,121,104,"#ff42f7"]]],[[239,-1],[[417,323,64,54,"#ff00ff"],[350,323,52,35,"#ff42f7"],[216,382,121,104,"#ff10f7"],[90,431,121,104,"#ff42f7"]]],[[239,-1],[[48,283,56,21,"#ff42f7"],[348,290,49,11,"#ff42f7"],[332,343,61,48,"#ff42f7"],[421,349,96,74,"#ff00ff"],[220,411,121,104,"#ff10f7"],[48,439,62,53,"#ff42f7"],[112,440,57,49,"#ff42f7"]]],[[239,-1],[[344,255,49,34,"#ff42f7"],[49,262,56,43,"#ff42f7"],[342,354,44,47,"#ff42f7"],[409,367,104,73,"#ff00ff"],[226,441,122,105,"#ff10f7"]]],[[239,-1],[[344,272,50,37,"#ff42f7"],[50,281,52,40,"#ff42f7"],[383,431,194,167,"#ff00ff"],[240,458,121,104,"#ff10f7"]]],[[240,5],[[342,289,51,37,"#ff42f7"],[144,289,50,11,"#ff10f7"],[429,290,54,10,"#ff00ff"],[52,294,55,41,"#ff42f7"],[397,446,166,143,"#ff00ff"]]],[[240,5],[[422,258,56,43,"#ff00ff"],[144,261,50,35,"#ff10f7"],[60,306,55,42,"#ff42f7"],[328,306,49,33,"#ff42f7"],[380,493,199,171,"#ff42f7"]]],[[240,5],[[418,282,52,41,"#ff00ff"],[137,288,50,37,"#ff10f7"],[350,323,52,35,"#ff42f7"],[60,328,60,48,"#ff42f7"]]],[[239,0],[[139,303,48,33,"#ff10f7"],[432,305,67,49,"#ff00ff"],[332,343,61,48,"#ff42f7"],[66,344,59,48,"#ff42f7"]]],[[239,0],[[48,283,56,21,"#ff42f7"],[144,289,50,11,"#ff10f7"],[348,290,49,11,"#ff42f7"],[420,317,71,65,"#ff00ff"],[154,321,52,35,"#ff10f7"],[350,354,60,47,"#ff42f7"],[72,358,95,73,"#ff42f7"]]],[[239,0],[[344,255,49,34,"#ff42f7"],[422,258,56,43,"#ff00ff"],[144,261,50,35,"#ff10f7"],[49,262,56,43,"#ff42f7"],[166,324,67,49,"#ff10f7"],[421,349,96,74,"#ff00ff"],[78,373,96,74,"#ff42f7"],[338,383,103,73,"#ff42f7"]]],[[239,2],[[344,272,50,37,"#ff42f7"],[50,281,52,40,"#ff42f7"],[418,282,52,41,"#ff00ff"],[137,288,50,37,"#ff10f7"],[178,337,63,55,"#ff10f7"],[388,394,147,126,"#ff00ff"],[78,397,121,104,"#ff42f7"]]],[[239,2],[[342,289,51,37,"#ff42f7"],[52,294,55,41,"#ff42f7"],[432,305,67,49,"#ff00ff"],[176,335,121,97,"#ff10f7"],[427,403,106,91,"#ff00ff"],[90,431,121,104,"#ff42f7"],[342,460,123,106,"#ff42f7"]]],[[240,5],[[60,306,55,42,"#ff42f7"],[328,306,49,33,"#ff42f7"],[417,323,64,54,"#ff00ff"],[190,353,123,99,"#ff10f7"],[48,439,62,53,"#ff42f7"],[112,440,57,49,"#ff42f7"],[417,442,126,108,"#ff00ff"]]],[[240,5],[[350,323,52,35,"#ff42f7"],[60,328,60,48,"#ff42f7"],[421,349,96,74,"#ff00ff"],[204,366,145,133,"#ff10f7"],[432,451,95,82,"#ff00ff"]]],[[240,5],[[178,337,63,55,"#ff10f7"],[332,343,61,48,"#ff42f7"],[66,344,59,48,"#ff42f7"],[410,367,103,73,"#ff00ff"],[220,411,121,104,"#ff10f7"]]],[[239,-1],[[184,347,105,75,"#ff10f7"],[350,354,60,47,"#ff42f7"],[72,358,95,73,"#ff42f7"],[427,403,106,91,"#ff00ff"],[226,441,122,105,"#ff10f7"]]],[[239,-1],[[200,359,101,87,"#ff10f7"],[78,373,96,74,"#ff42f7"],[383,431,194,167,"#ff42f7"],[240,458,121,104,"#ff10f7"]]],[[239,-1],[[216,382,121,104,"#ff10f7"],[78,397,121,104,"#ff42f7"],[397,446,166,143,"#ff42f7"]]],[[240,5],[[220,411,121,104,"#ff10f7"],[90,431,121,104,"#ff42f7"],[344,461,127,109,"#ff42f7"]]],[[239,0],[[48,439,62,53,"#ff42f7"],[112,440,57,49,"#ff42f7"],[226,441,122,105,"#ff10f7"]]],[[239,0],[[240,458,121,104,"#ff10f7"]]]];
const burrowHeartColors={'#ff42f7':'#ffc2a3','#ff10f7':'#e787a5','#ff00ff':'#c591d4'};
const arrestFrames=[[0.5,null,-1],[1.0,null,0],[1.2,339,0],[1.4,338,0],[1.6,338,0],[1.8,338,0],[2.0,339,0],[2.2,338,0],[2.4,338,0],[2.6,292,0],[2.8,292,0],[3.0,255,0],[3.2,255,0],[3.4,213,0],[3.6,212,0],[3.8,212,0],[4.0,212,0],[4.2,213,0],[4.4,212,0],[4.6,212,0],[4.8,212,0],[5.0,213,0],[5.2,212,0],[5.4,181,0],[5.6,181,0],[5.8,182,0],[6.0,182,0],[6.2,181,0],[6.4,182,-1],[6.6,182,-1],[6.8,181,-1],[7.0,181,-1],[7.2,182,-1],[7.4,182,1],[7.6,181,1],[7.8,181,1],[8.0,182,1],[8.2,182,1],[8.4,181,1],[8.6,182,1],[8.8,182,1],[9.0,181,1],[9.2,181,1],[9.4,182,1],[9.6,182,1],[9.8,181,1],[10.0,181,1],[10.2,182,1],[10.4,182,1],[10.6,181,1],[10.8,181,1],[11.0,213,1],[11.2,212,-1],[11.4,255,-1],[11.6,292,-1],[11.8,338,-1],[12.0,null,-1]];
const pinkHearts=[["","",""],["","",""],["","",""],["","",""],["","",""],["","",""],[37,38,39],[40,41,42],[43,44,45],[46,47,48],[49,50,51],[52,53,54],[55,56,57],[58,59,60],[61,62,63],[64,65,66],[67,68,69],[52,53,54],[55,56,57],[58,59,60],[61,62,63],[64,65,66],[58,70,71],[72,73,74],[75,76,77],[78,79,80],[81,82,83],[84,85,86],[58,70,71],[72,73,74],[87,88,89],[90,91,92],[93,94,95],["",96,97],["","",""],["","",""],[98,38,99],[100,101,102],[103,104,105],[46,47,48],[49,50,51],[52,53,54],[55,56,57],[58,59,60],[61,62,63],[64,65,66],[67,68,69],[52,53,54],[55,56,57],[58,59,60],[61,62,63],[106,107,108],[58,70,71],[72,73,74],[75,76,77],[78,79,80],[81,82,83],[84,85,86],[58,70,71],[72,73,74],[87,88,89],[90,91,92],[93,94,95],["",96,97]].map(row=>row.map(path=>path?path:null));
const spotlightFrames=[[1.0,0,0,0,0,["",""]],[1.1,-156,233,182,0,["",""]],[1.2,-109,233,182,0,["",""]],[1.3,-69,234,182,0,["",""]],[1.4,-42,233,182,0,["",""]],[1.5,-2,234,182,0,["",""]],[1.6,40,232,182,0,["",""]],[1.7,79,234,182,0,["",""]],[1.8,121,234,182,0,["",""]],[1.9,169,232,182,0,["",""]],[2.0,207,232,182,0,["",""]],[2.1,242,234,182,0,["",""]],[2.2,242,234,182,0,["",""]],[2.3,242,234,182,-1,["",""]],[2.4,242,234,182,-1,["",""]],[2.5,242,234,182,-1,["",""]],[2.6,242,234,182,1,["",""]],[2.7,242,234,182,1,["",""]],[2.8,242,234,182,1,["",""]],[2.9,242,234,182,1,["",""]],[3.0,242,234,182,1,["",""]],[3.1,242,234,182,1,["",""]],[3.2,242,234,182,1,["",""]],[3.3,242,234,182,1,["",""]],[3.4,242,234,182,1,["",""]],[3.5,242,234,182,1,["",""]],[3.6,242,234,182,1,["",""]],[3.7,242,234,182,1,["",""]],[3.8,242,234,182,1,["",""]],[3.9,242,234,182,1,["",""]],[4.0,242,234,182,1,["",""]],[4.1,242,234,182,1,["",""]],[4.2,242,234,182,1,["",""]],[4.3,242,234,182,1,["",""]],[4.4,242,234,182,1,["",""]],[4.5,242,234,182,1,["",""]],[4.6,242,234,182,1,["",""]],[4.7,242,234,182,1,["",""]],[4.8,242,234,182,1,["",""]],[4.9,242,234,182,1,["",""]],[5.0,242,234,182,1,["",""]],[5.1,242,234,182,-1,["",""]],[5.2,242,234,182,-1,["",""]],[5.3,242,234,182,-1,["",109]],[5.4,242,234,182,-1,[110,111]],[5.5,242,234,182,-1,[110,112]],[5.6,242,234,182,-1,[113,114]],[5.7,242,234,182,-1,[115,116]],[5.8,242,234,182,-1,[117,118]],[5.9,242,234,182,-1,[119,120]],[6.0,242,234,182,-1,[121,122]],[6.1,242,234,182,-1,[123,124]],[6.2,242,234,182,-1,[110,111]],[6.3,242,234,182,-1,[110,112]],[6.4,242,234,182,-1,[113,114]],[6.5,242,234,182,-1,[115,116]],[6.6,242,234,182,-1,[117,118]],[6.7,242,234,182,-1,[119,120]],[6.8,242,234,182,-1,[121,122]],[6.9,242,234,182,-1,[123,124]],[7.0,242,234,182,-1,[110,111]],[7.1,242,234,182,-1,[110,112]],[7.2,242,234,182,-1,[113,114]],[7.3,242,234,182,-1,[115,116]],[7.4,242,234,182,-1,[117,118]],[7.5,242,234,182,-1,[119,120]],[7.6,242,234,182,-1,[121,122]],[7.7,242,234,182,-1,[123,124]],[7.8,242,234,182,-1,[110,111]],[7.9,242,234,182,-1,[110,112]],[8.0,242,234,182,-1,[113,114]],[8.1,242,234,182,-1,[115,116]],[8.2,242,234,182,-1,[117,118]],[8.3,242,234,182,-1,[119,120]],[8.4,242,234,182,-1,[121,122]],[8.5,242,234,182,-1,[123,124]],[8.6,242,234,182,-1,["",""]],[8.7,242,234,182,-1,["",""]],[8.8,242,234,182,-1,["",""]],[8.9,242,234,182,-1,["",""]],[9.0,275,234,182,-1,["",""]],[9.1,315,232,182,-1,["",""]],[9.2,359,232,182,0,["",""]],[9.3,399,234,182,0,["",""]],[9.4,430,234,182,0,["",""]],[9.5,467,234,182,0,["",""]],[9.6,495,233,182,0,["",""]],[9.7,533,232,182,0,["",""]],[9.8,575,232,182,0,["",""]],[9.9,617,234,182,0,["",""]],[10.0,650,232,182,0,["",""]],[12.0,0,0,0,0,["",""]]].map(([end,x,y,r,words,paths])=>[end,x,y,r,words,paths.map(path=>path?path:null)]);
const spotlightHeartStart=spotlightFrames.findIndex(([end])=>end===7.8);
const deliveryFrames=[[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[-14,["",""]],[65,["",""]],[149,["",""]],[231,["",""]],[231,["",""]],[231,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,[125,126]],[228,[127,128]],[228,[129,130]],[228,[131,132]],[228,[125,126]],[228,[127,128]],[228,[129,130]],[228,[131,132]],[228,[125,126]],[228,[127,128]],[228,[129,130]],[228,[131,132]],[228,[125,126]],[228,[127,128]],[228,[129,130]],[228,[131,132]],[228,[125,126]],[228,[133,128]],[228,[129,130]],[228,[131,134]],[228,[125,126]],[228,[133,128]],[228,[129,130]],[228,[131,134]],[228,[125,126]],[228,[133,128]],[228,[129,130]],[228,[131,134]],[228,[125,126]],[228,[133,128]],[228,[129,130]],[228,[131,134]],[228,[125,126]],[228,[133,128]],[228,[129,130]],[228,[131,134]],[228,[125,126]],[228,[133,128]],[228,[129,130]],[228,[131,134]],[228,[125,126]],[228,[133,128]],[228,[129,130]],[228,[131,134]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[228,["",""]],[312,["",""]],[397,["",""]],[477,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]],[null,["",""]]].map(([x,hearts])=>[x,hearts.map(d=>d?d:null)]);
const goodnightLetters=[
  ['M',49,225,-.36,40,30,74],
  ['M',94,200,-.42,44,33,75],
  ['M',138,179,-.29,45,35,76],
  ['M',181,164,-.20,44,42,76],
  ['U',227,155,-.08,60,48,77],
  ['A',283,153,-.04,65,50,78],
  ['H',348,153,.035,70,51,80],
  ['!',408,155,.32,70,52,81]
];
const goodnightPillow=[
  [135,'#9f506c',null],
  [136,'#eee3e8','#563546'],
  [137,'#fffdfb','#563546'],
  [138,'#f1e8ed',null]
].map(([path,fill,stroke])=>[path,fill,stroke]);
const loveSketchHeart=139;
const pouringHearts=[
  [[306,188,19],[262,208,23],[290,212,23],[238,220,21],[299,237,29],[256,244,31],[222,253,25],[288,264,21],[246,274,23],[271,285,20],[214,288,23],[245,306,26],[196,315,27],[284,315,27],[204,355,23],[261,362,22],[185,376,19]],
  [[286,198,28],[236,210,26],[268,224,22],[298,228,24],[251,244,19],[214,246,21],[280,248,20],[264,270,24],[292,274,23],[242,278,19],[210,290,25],[272,302,25],[236,318,31],[201,325,26],[264,338,23],[246,364,26],[178,373,22],[272,394,21]],
  [[281,198,26],[248,212,31],[308,210,17],[278,232,23],[228,242,24],[294,252,26],[258,251,20],[206,260,27],[239,264,14],[286,280,23],[222,283,21],[259,284,24],[194,302,19],[232,308,27],[284,306,23],[258,312,21],[194,340,28],[261,344,22],[270,377,24]]
];
const pooledHearts=[[92,426,16],[110,440,20],[149,430,27],[157,413,16],[166,444,13],[178,414,22],[192,436,18],[210,454,17],[217,438,16],[243,440,22],[260,456,22],[274,432,17],[276,452,24],[294,409,16],[300,436,22],[320,416,24],[328,440,22],[367,433,16]];
const pouringCup=[
  [140,'#dfeef6'],
  [141,'#fbfeff'],
  [142,'#c5dae8'],
  [143,'#ff4569']
].map(([d,color])=>[d,color]);

const sceneEdgeColors=[
  ['#7759cc','#41316a'], ['#7759cc','#41316a'], ['#7759cc','#41316a'], ['#7759cc','#41316a'],
  ['#003366'], ['#003366'], ['#a87949','#b67d4e'], null, ['#a4b6d7','#65799c'],
  ['#233f40','#456b63'], ['#e3d6f5'], ['#252138'], ['#c5ddf2'], ['#dde4c6'],
  ['#ead5ed'], ['#e7d9f3','#cdb8dd'], ['#8fcbe8','#b9927f'], ['#7389a4'], ['#f5b8d3'], ['#e991b3'], ['#fff'],
];

export function surpriseLoveSceneOpeningColor(mode:number) {
 return sceneEdgeColors[mode]?.[0]??dayColors[0];
}

function sceneWidthFor(mode:number) {
 'worklet';
 return mode===4?252:mode===5?540:400;
}

export function fitSurpriseLoveScene(width:number,height:number,mode:number) {
 'worklet';
 const sceneWidth=sceneWidthFor(mode);
 const sceneHeight=sceneWidth*16/9;
 const scale=Math.min(width/sceneWidth,height/sceneHeight);
 const insetX=Math.max(0,(width/scale-sceneWidth)/2);
 const insetY=Math.max(0,(height/scale-sceneHeight)/2);
 return {sceneWidth,sceneHeight,scale,insetX,insetY};
}

export function drawSurpriseLoveCollection(ctx:SurpriseLoveContext,img:SkImage,seconds:number,mode:number,still:boolean,viewport=fitSurpriseLoveScene(400,400*16/9,mode)){
 'worklet';
 const duration=durations[mode];
 const storyDuration=()=>duration;
 const elapsed=still?(mode===5?2:loops[mode]?duration*.54:duration):seconds;
 const t=mode===5?elapsed:loops[mode]?elapsed%duration:Math.min(elapsed,duration);
 const dayScene=Math.floor(t*10+1e-6);
 const dayPalette=dayScene<30||dayScene>=95?0:dayScene<61?1:2;
 const {sceneWidth,sceneHeight,insetX,insetY}=viewport;
 const ambient=t;
 const endingTime=loops[mode]?0:Math.max(0,elapsed-duration);
 const detailTime=()=>t+endingTime;
 const clamp=v=>Math.max(0,Math.min(1,v));
 const E=v=>{v=clamp(v);return v*v*(3-2*v);};
 const P=(a,b)=>E((t-a)/(b-a)),L=(a,b,p)=>a+(b-a)*p,TAU=Math.PI*2;
function box(x,y,w,h,r,fill,stroke){if(mode<stories.length){comicBox(x,y,w,h,r,fill,stroke);return;}ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke()}}
function line(x,y,x2,y2,color,w=2){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.lineCap='round';ctx.stroke()}
function txt(s,x,y,size=16,color='#403348',weight=700,align='center'){ctx.fillStyle=color;ctx.font=`${weight} ${size}px Arial,sans-serif`;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(s,x,y)}
function disk(x,y,r,col){ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=col;ctx.fill()}
function face(x,y,w=140,rot=0,sx=1,sy=1){ctx.save();ctx.translate(x,y);ctx.rotate(rot);ctx.scale(sx,sy);ctx.shadowColor='#ffffff';ctx.shadowBlur=3;const fit=w/Math.max(img.width(),img.height());const width=img.width()*fit,height=img.height()*fit;ctx.drawImage(img,-width/2,-height/2,width,height);ctx.restore()}
function clip(x,y,w,h,fn,r=0){ctx.save();ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.clip();fn();ctx.restore()}
function heart(x,y,s=20,rot=0,col='#ed628c'){ctx.save();ctx.translate(x,y);ctx.rotate(rot);ctx.scale(s/100,s/100);ctx.beginPath();ctx.moveTo(0,40);ctx.bezierCurveTo(-95,-18,-35,-70,0,-25);ctx.bezierCurveTo(35,-70,95,-18,0,40);ctx.fillStyle=col;ctx.fill();line(-28,-24,-15,-30,'#fff8e9',7);ctx.restore()}
function star(x,y,s=12,r=0,col='#fff3ba'){ctx.save();ctx.translate(x,y);ctx.rotate(r);ctx.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4,rad=i%2?s*.23:s;ctx.lineTo(Math.cos(a)*rad,Math.sin(a)*rad)}ctx.closePath();ctx.fillStyle=col;ctx.fill();ctx.restore()}
function cursor(x,y,press=false){ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(1,25);ctx.lineTo(8,18);ctx.lineTo(14,29);ctx.lineTo(20,25);ctx.lineTo(14,15);ctx.lineTo(24,14);ctx.closePath();ctx.fillStyle='white';ctx.fill();ctx.strokeStyle='#281b3c';ctx.lineWidth=2;ctx.stroke();if(press){ctx.beginPath();ctx.arc(0,0,17,0,TAU);ctx.strokeStyle='#fff3eb';ctx.stroke()}ctx.restore()}
function windowBox(x,y,w,h,title='you.exe'){box(x+4,y+5,w,h,3,'#0002');box(x,y,w,h,3,'#fff3eb','#41316a');box(x+3,y+3,w-6,22,1,'#7759cc');txt(title,x+9,y+14,10,'white',700,'left');box(x+w-23,y+6,16,15,0,'#fff3eb','#41316a');txt('×',x+w-15,y+13,14,'#41316a');}

function comicLettering(text,x,y,maxWidth,scale,color){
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
    const glyph=comicLetters[letter];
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
function comicBox(x,y,w,h,r,fill,stroke){
  if(w<=0||h<=0)return;
  if(!stroke&&(w<78||h<24)){
    ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));ctx.fillStyle=fill;ctx.fill();return;
  }
  const c=Math.min(Math.max(2,r*.61),w/2,h/2);
  const wobble=Math.min(w*.016,h*.04,3);
  ctx.beginPath();
  ctx.moveTo(x+c,y);
  ctx.quadraticCurveTo(x+w*.53,y-wobble,x+w-c,y+1);
  ctx.quadraticCurveTo(x+w,y,x+w,y+c);
  ctx.quadraticCurveTo(x+w+wobble,y+h*.54,x+w,y+h-c);
  ctx.quadraticCurveTo(x+w,y+h,x+w-c,y+h);
  ctx.quadraticCurveTo(x+w*.45,y+h+wobble,x+c,y+h);
  ctx.quadraticCurveTo(x,y+h,x,y+h-c);
  ctx.quadraticCurveTo(x-wobble,y+h*.48,x,y+c);
  ctx.quadraticCurveTo(x,y,x+c,y);
  ctx.closePath();
  ctx.fillStyle=fill;ctx.fill();
  const outline=stroke||(w>=230&&h>=100?'#281b3c':null);
  if(outline){ctx.strokeStyle=outline;ctx.lineWidth=2.45;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke();}
}
function payoff(){
  const progress=P(storyDuration()-1.2,storyDuration()-.5);
  if(!progress)return;
  const story=stories[mode];
  ctx.save();
  ctx.globalAlpha=progress;
  ctx.translate(0,9*(1-progress));
  comicLettering(story[1],200,558,342,2.0,'#fff3eb');
  txt(story[2],200,590,14,'#fff3eb',500);
  ctx.restore();
}
function base(){
  ctx.fillStyle='#7759cc';
  ctx.fillRect(0,0,400,640);
  finePath(144,'#41316a','#281b3c',2.7);
  comicLettering(stories[mode][0],200,61,347,3.4,'#281b3c');
}
function computer(){box(26,114,348,390,10,'#7759cc','#41316a');box(26,477,348,27,0,'#bda6f2');box(32,482,65,17,2,'#fff3eb','#b3a0e6');txt('♥ start',64,490,10,'#41316a');
if(t<1.4){box(48,180,304,240,3,'#281b3c');txt('Love OS 2000',200,245,21,'#d7c6ff');txt('loading your favorite human...',200,280,11,'#d7c6ff');box(78,320,244,12,0,'#41316a');box(78,320,244*P(.2,1.3),12,0,'#bda6f2');return}
let n=t<2.6?1:Math.min(34,1+Math.floor((t-2.6)*9.1));for(let i=0;i<n;i++){let x=n===1?100:39+(i*47)%183,y=n===1?205:127+(i*67)%215,w=n===1?200:143,h=n===1?194:131;ctx.save();if(n===1){ctx.translate(x+w/2,y+h/2);ctx.rotate(Math.sin((t-1.4)*3)*.09);ctx.scale(.6+.4*Math.abs(Math.cos((t-1.4)*2)),1);ctx.translate(-x-w/2,-y-h/2)}windowBox(x,y,w,h,i%3?'miss_you.exe':'you.exe');face(x+w/2,y+h*.6,w*.72,Math.sin(i)*.05);ctx.restore()}
if(t<5.4){let i=Math.max(0,n-1),x=n===1?277:39+(i*47)%183+120,y=n===1?211:127+(i*67)%215+8;cursor(x,y,t>2.7&&t% .34>.17)}if(t>=5.1){windowBox(52,251,296,132,'System message');txt('BRAIN CAPACITY: FULL',200,309,17,'#41316a');box(88,332,224,34,4,'#bda6f2','#41316a');ctx.save();ctx.globalAlpha=P(5.1,5.1+.4/.7);txt('Think about you again',200,349,13,'#41316a');ctx.restore()}}

function claw(){
  box(38,123,324,370,18,'#bda6f2','#41316a');
  box(54,159,292,277,8,'#fff3eb');
  txt('WIN A CLINGY ME',200,143,13,'#281b3c');
  for(let i=0;i<7;i++){
    ctx.save();
    ctx.translate(80+i*39,400+i%2*9);
    ctx.rotate((i%2-.5)*.3);
    ctx.fillStyle=i%2?'#ff00ff':'#ff0000';
    ctx.fill(clawPrizeHeart);
    ctx.restore();
  }

  // The claw stays at the bottom while the avatar approaches and the jaws close.
  const descend=P(.55,1.52), run=P(1.64,2.53), grip=P(2.63,2.96);
  const lift=P(3.10,3.98), travel=P(4.06,4.86), open=P(5.02,5.29);
  const x=L(137,240,travel), y=190+113*descend-113*lift;
  const gripWidth=L(35,18,grip*(1-open));
  line(x,160,x,y,'#7759cc',5);

  if(t<5.72){
    const fall=Math.pow(clamp((t-5.29)/.43),2);
    const bounce=t<2.53?Math.abs(Math.sin(run*Math.PI*3))*9:0;
    const headX=t<2.53?L(262,137,run):x;
    const headY=t<3.1?L(380,345,run)-bounce:L(y+42,458,fall);
    face(headX,headY,108,-.10*Math.sin(run*Math.PI)*(1-lift));
  }

  disk(x,y,10,'#bda6f2');
  line(x,y,x-gripWidth,y+34,'#7759cc',6);
  line(x,y,x+gripWidth,y+34,'#7759cc',6);
  line(x-gripWidth,y+34,x-gripWidth+9,y+46,'#7759cc',5);
  line(x+gripWidth,y+34,x+gripWidth-9,y+46,'#7759cc',5);

  box(57,435,286,51,8,'#7759cc');
  box(163,442,153,43,7,'#41316a');
  if(t>=5.69){
    txt('PRIZE →',113,461,11,'#fff3eb');
    const emerge=P(5.72,6.14);
    if(t<5.84)clip(164,442,151,43,()=>face(240,465,104));
    else face(240,L(465,437,emerge),L(104,148,emerge),0);
  }
}

function television(){
  box(39,151,322,305,30,'#ff85db','#41316a');
  box(55,171,258,245,21,'#281b3c');
  disk(336,217,10,'#ffb6ec');
  disk(336,255,10,'#ffb6ec');
  for(let i=0;i<4;i++)line(326,309+i*12,347,309+i*12,'#41316a',3);
  line(160,151,131,112,'#41316a',4);
  line(235,151,266,112,'#41316a',4);

  const channelTime=t/1.5;
  const channel=channelTime<1.7?0:channelTime<3?1:channelTime<4.3?2:3;
  const colors=['#bda6f2','#ffb6ec','#e16bec','#bda6f2'];
  const inks=['#281b3c','#41316a','#281b3c','#41316a'];
  const captions=['WEATHER: MISSING YOU','TODAY’S SPECIAL: ME','MVP: FAVORITE HUMAN','ONLY YOU TV'];
  clip(60,176,248,235,()=>{
    box(60,176,248,235,0,colors[channel]);
    clip(60,176,248,198,()=>{
      if(channel===0){
        for(let i=0;i<12;i++){
          const angle=i*TAU/12+channelTime*.15;
          line(184+Math.cos(angle)*61,265+Math.sin(angle)*61,
               184+Math.cos(angle)*77,265+Math.sin(angle)*77,'#ffcf62',6);
        }
        disk(184,265,53,'#ffcf62');
        face(184,265,101,-.08);
        for(let i=0;i<3;i++)disk(128+i*43,344+i%2*9,37,'#fff3eb');
      }else if(channel===1){
        ctx.beginPath();
        ctx.ellipse(184,336,87,17,0,0,TAU);
        ctx.fillStyle='#c285c4';ctx.fill();
        ctx.beginPath();
        ctx.ellipse(184,331,85,15,0,0,TAU);
        ctx.fillStyle='#fff3eb';ctx.fill();
        ctx.strokeStyle='#d39fcb';ctx.lineWidth=2;ctx.stroke();
        clip(61,177,246,154,()=>{
          const rise=E((channelTime-1.7)/.65);
          face(184,L(387,272,rise),122,.05*Math.sin(channelTime*4));
        });
      }else if(channel===2){
        box(78,195,212,47,8,'#41316a');
        txt('YOU  1 : 0  EVERYONE',184,219,13,'#d7c6ff');
        clip(62,246,244,127,()=>face(184,306,130,.10*Math.sin(channelTime*5)));
      }else{
        face(184,274,184+6*Math.sin(ambient*2),.04*Math.sin(ambient));
      }
    });
    box(60,374,248,37,0,colors[channel]);
    line(78,375,290,375,inks[channel]+'55',1);
    txt(captions[channel],184,392,11,inks[channel],800);
    if([1.7,3,4.3].some(v=>Math.abs(channelTime-v)<.08)){
      for(let i=0;i<25;i++)line(60,177+i*10,308,177+i*10,'#faf2ef99',2);
    }

  },16);
  box(132,465,136,35,12,'#41316a');
  for(let i=0;i<3;i++)disk(159+i*40,482,6,['#ffb6ec','#bda6f2','#d7c6ff'][i]);
  if(channelTime<4.5)cursor(159+40*Math.min(channel,2),478,[1.7,3,4.3].some(v=>Math.abs(channelTime-v)<.13));
}

function settings(){
  windowBox(36,141,328,344,'preferences.ini');
  txt('What do I want right now?',200,198,17,'#41316a');
  const rows=[254,315,376], selected=t>=4.56;
  ['Coffee','A nap','You'].forEach((label,i)=>{
    const y=rows[i], checked=selected&&i===2;
    box(64,y-22,272,44,8,checked?'#ff85db':'#d7c6ff');
    disk(88,y,9,'#fff3eb');
    if(checked)txt('✓',88,y,15,'#281b3c');
    txt(label,115,y,14,'#281b3c',800,'left');
  });

  const stops=[[0,143,229],[.8,89,254],[1.58,89,315],[2.30,89,376],[3.05,89,254],[3.68,89,315],[4.41,89,376]];
  let x=89,y=376;
  for(let i=1;i<stops.length;i++){
    if(t>stops[i][0])continue;
    const [start,fromX,fromY]=stops[i-1], [end,toX,toY]=stops[i];
    const progress=E((t-start)/(end-start));
    x=L(fromX,toX,progress);y=L(fromY,toY,progress);
    break;
  }
  face(x+167,y-5,101,.045*Math.sin(t*5));
  cursor(x,y,t>=4.47&&t<4.77);
  if(t>4.86){
    box(114,428,172,32,5,'#ffb6ec','#e16bec');
    txt('SAVED FOREVER ✓',200,444,12,'#41316a');
  }

}

function rainbowSpeech(context,text,x,tipY,scale,opacity=1,trailingHeart=false){
  context.save();
  context.globalAlpha=opacity;
  context.translate(x,tipY);
  context.scale(scale,scale);
  context.translate(-137,-88);
  context.fillStyle='#fff8e9';
  context.strokeStyle='#3f281c';
  context.lineWidth=2;
  context.lineJoin='round';
  context.fill(rainbowSpeechOutline);
  context.stroke(rainbowSpeechOutline);
  context.font='600 10px Arial, sans-serif';
  context.textAlign=trailingHeart?'right':'center';
  context.textBaseline='middle';
  context.fillStyle='#362119';
  context.fillText(text,trailingHeart?172:137,53,trailingHeart?84:99);
  if(trailingHeart){
    context.beginPath();
    context.moveTo(179,57);
    context.bezierCurveTo(177,55,175,54,175,51.5);
    context.bezierCurveTo(175,49,178,48.8,179,51);
    context.bezierCurveTo(180,48.8,183,49,183,51.5);
    context.bezierCurveTo(183,54,181,55,179,57);
    context.closePath();
    context.fill();
  }
  context.restore();
}

function nyanScene(time){
  const context=ctx,portrait=img;
const sceneWidth = 252;
const sceneHeight = 448;
const frameMs = 70;
const trackWidth = 288;
const frameCount = 96;
const sky = '#003366';
const rainbow = ['#fd0000','#fd9800','#fdfd00','#33fd00','#0098fd','#6633fd'];
const bob = [0,0,2,4,4,2,0,0,-2,-4,-4,-2];
const stars = [
  [32,10,4],[154,37,1],[192,80,6],[86,54,2],[255,17,8],
  [12,119,7],[150,141,3],[215,167,9],[22,157,0],[96,180,5],
  [270,209,2],[184,280,4],[34,269,1],[226,298,0],[118,321,8],
  [9,366,6],[261,376,3],[201,411,9],[72,399,7],[131,436,5],[31,428,2]
];
const starShapes = [
  [[0,0]],
  [[0,0],[0,-1],[-1,0],[1,0],[0,1]],
  [[0,-2],[-2,0],[2,0],[0,2],[0,0]],
  [[0,-3],[0,-2],[-3,0],[-2,0],[2,0],[3,0],[0,2],[0,3]],
  [[0,-3],[-3,0],[3,0],[0,3]]
];
const sparkle = [0,0,1,1,2,2,3,3,4,4,1,0];
const mod = (n,d) => (n%d+d)%d;

function drawStars(frame) {
  context.fillStyle = '#fff';
  for (const [start,y,offset] of stars) {
    const x = mod(start - frame*3 + 18, trackWidth) - 18;
    const shape = starShapes[sparkle[(frame+offset)%sparkle.length]];
    for (const [dx,dy] of shape) context.fillRect(x+dx*3,y+dy*3,3,3);
  }
}

function drawRainbow(frame) {
  const anchor = 128;
  const bandHeight = 11;
  const stepWidth = 28;
  // The nearest segment uses the same pose as the face. Older segments carry the motion left.
  const travel = mod(-frame*7,stepWidth);
  for (let right=anchor, segment=0;right>0;segment++) {
    const left = segment===0 ? anchor-stepWidth+travel : right-stepWidth;
    const offset = bob[mod(frame-segment*4,bob.length)];
    rainbow.forEach((color,index)=>{
      context.fillStyle = color;
      context.fillRect(Math.max(0,left),192+offset+index*bandHeight,right-Math.max(0,left),bandHeight);
    });
    right = left;
  }
}

function draw(frame) {
  context.fillStyle = sky;
  context.fillRect(0,0,sceneWidth,sceneHeight);
  drawStars(frame);
  drawRainbow(frame);
  const height = 90;
  const width = Math.round(height*portrait.width()/portrait.height());
  const y=179+bob[frame%bob.length];
  context.drawImage(portrait, Math.round(132-width/2), y, width, height);
  rainbowSpeech(context,'omw to annoy you',132,y-7,1.35,1,true);
}

  draw(Math.floor(time*1000/frameMs)%frameCount);
}

function popScene(time){
  const context=ctx,portrait=img;
const width = 540;
const height = 960;
const centerX = width/2;
const centerY = height/2;
const liftEnd = 1.18;
const bloomDuration = .52;
const spinDuration = 7.2;
const originalRadius = Math.hypot(centerX, centerY)+4;
const radius = Math.hypot(centerX+insetX, centerY+insetY)+4;
const colors = [
  '#ff20e0','#a323ec','#6648ba','#2fa4ba','#35ddbb','#94ee64',
  '#40d007','#fff36e','#ffbb65','#ff5067','#ff57ac','#6448b7',
  '#2fa4ba','#36dfb7','#91ed62','#ffbf67','#ff55af','#9b28e9',
  '#ff20e0','#fa2f07','#ff9900','#ffeb27','#0741f5','#0737f0'
];
const stars = [
  [64,100,5],[148,160,3],[382,106,4],[482,220,6],[276,70,3],
  [53,374,3],[445,392,5],[106,573,5],[490,604,4],[239,685,3],
  [90,785,4],[341,826,5],[416,744,3],[164,891,4],[476,893,4]
];
const clamp = value => Math.max(0,Math.min(1,value));
const smooth = value => value*value*(3-2*value);

function drawSpace(time) {
  context.fillStyle = '#003366';
  context.fillRect(0,0,width,height);
  context.fillStyle = '#fff';
  stars.forEach(([x,y,size],i)=>{
    context.globalAlpha=.48+.32*Math.sin(i*1.85+time*3.1);
    context.fillRect(x-size,y,size*3,size);
    context.fillRect(x,y-size,size,size*3);
  });
  context.globalAlpha=1;
}

function drawRainbow(time) {
  if(time<=liftEnd) return;
  const age = time-liftEnd;
  const bloom = smooth(clamp(age/bloomDuration));
  const spread = smooth(clamp((age-bloomDuration)/.2));
  const visibleRadius = originalRadius*bloom+(radius-originalRadius)*spread;
  const rotation = (age%spinDuration)/spinDuration*Math.PI*2;
  const slice = Math.PI*2/colors.length;
  context.save();
  context.translate(centerX,centerY);
  if(visibleRadius<radius) {
    context.beginPath();
    context.arc(0,0,visibleRadius,0,Math.PI*2);
    context.clip();
  }
  // A solid layer under the wedges keeps the rays opaque where they meet.
  context.fillStyle=colors[0];
  context.fillRect(-centerX-insetX,-centerY-insetY,width+2*insetX,height+2*insetY);
  colors.forEach((color,index)=>{
    const angle=index*slice+rotation;
    context.beginPath();
    context.moveTo(0,0);
    context.arc(0,0,radius,angle,angle+slice+.004);
    context.closePath();
    context.fillStyle=color;
    context.fill();
  });
  context.restore();
}

function draw(time) {
  drawSpace(time);
  drawRainbow(time);
  // Only the light rays extend. Preserve the original portrait entrance crop.
  context.save();
  context.beginPath();
  context.rect(0,0,width,height);
  context.clip();
  const imageHeight=370;
  const imageWidth=imageHeight*portrait.width()/portrait.height();
  const lift=clamp(time/liftEnd);
  const travel=1-Math.pow(1-lift,3);
  const startY=height+imageHeight/2+12;
  const overshoot=Math.sin(Math.PI*lift)**2*38*lift;
  const bob=time>liftEnd ? Math.sin((time-liftEnd)*Math.PI*2/1.8)*4 : 0;
  const y=startY+(centerY-startY)*travel-overshoot+bob;
  context.drawImage(portrait,centerX-imageWidth/2,y-imageHeight/2,imageWidth,imageHeight);
  const bubbleOpacity=clamp((time-liftEnd-.12)/.30);
  if(bubbleOpacity>0) rainbowSpeech(context,'very subtle of me',centerX,y-imageHeight/2-14,2.75,bubbleOpacity);
  context.restore();
}

  draw(time);
}

function burrowNote(lines,x,y,width,color,scale=3.2){
  lines.forEach((line,i)=>comicLettering(line,x,y+(i-(lines.length-1)/2)*49,width,scale,color));
}
function finePath(path,fill,stroke='#472817',width=1.7){
  const shape=ctx.svgPath(path);
  if(fill){ctx.fillStyle=fill;ctx.fill(shape);}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke(shape);}
}

function fineFlame(x,base,width,height,phase){
  ctx.save();
  ctx.translate(x,base-height);
  ctx.scale(width/100,height/100);
  const flicker=Math.sin(t*TAU*2+phase)*8;
  finePath(`M4 100C-9 76 10 64 8 42C20 48 23 65 24 68C41 51 19 38 ${39+flicker} 10Q43 30 53 44C61 39 73 19 ${82+flicker} 1C75 34 95 41 89 63Q98 58 100 45C104 72 111 91 94 100Z`,'#ffd238','#67331b',1.8);
  finePath(`M10 100Q12 87 19 75Q22 91 34 89Q55 72 47 51Q63 61 63 77Q79 68 ${86+flicker*.4} 47Q91 73 86 83Q95 81 101 69L98 100Z`,'#fff376','#f39a27',1.2);
  ctx.restore();
}

function thisIsFine(){
  ctx.save();
  ctx.scale(400/276,400/276);
  ctx.translate(0,104);
  const shakeX=Math.sin(t*TAU*5)*.8+Math.sin(t*TAU*3)*.35;
  const shakeY=Math.cos(t*TAU*4)*.65;
  ctx.translate(shakeX,shakeY);
  const wallTop=(-insetY)*276/400-106;
  const floorBottom=(sceneHeight+insetY)*276/400-102;
  ctx.fillStyle='#e1ca51';
  ctx.fillRect(-5,wallTop,286,225-wallTop);
  ctx.fillStyle='#b67d4e';
  ctx.beginPath();
  ctx.moveTo(-5,198);ctx.lineTo(281,205);ctx.lineTo(281,floorBottom);ctx.lineTo(-5,floorBottom);
  ctx.closePath();ctx.fill();
  line(-5,198,281,205,'#624126',1.7);
  finePath(147,'#885d35',null);
  [148,149,150,151,152,153,154].forEach(d=>finePath(d,null,'#9d633b',.75));
  finePath(155,'#6b6933','#302619',3);
  finePath(156,'#858044','#4b4124');
  finePath(157,'#78633a','#382619',2.5);
  finePath(158,'#b2a065','#4a3825');
  [159,160,161].forEach(d=>finePath(d,null,'#756544',.85));
  const rearRow=229;
  fineFlame(37,rearRow,75,130,1);
  fineFlame(170,rearRow,59,122,2.2);
  fineFlame(236,rearRow,60,156,.8);
  fineFlame(-24,rearRow,60,165,3.1);
  ctx.fillStyle='#a87949';
  ctx.fillRect(-5,wallTop,286,-wallTop+2);
  clip(-5,0,286,52,()=>finePath(162,'#a87949','#42291b',2.2));
  finePath(163,null,'#503120',1.8);
  // Chair legs sit behind the seat rail.
  finePath(164,'#64391f','#402419',2);
  finePath(165,'#b96c3b','#492819',2);
  // Backrest and seat support the portrait.
  finePath(166,'#d79251','#4b2919',2);
  finePath(167,null,'#784625',1.45);
  finePath(168,'#cf8449','#4b2919',2);
  finePath(169,'#97532e',null);
  face(116,160,103,-.065);
  finePath(170,'#c17a3f');
  finePath(171,'#ca8745','#58351e',2);
  finePath(172,'#e9af60','#673d21',1.4);
  finePath(173,'#e9c765');
  finePath(174,'#efd675');
  finePath(175,'#6a4524');
  finePath(176,null,'#9d633b',1.2);
  // Continue the floorboards below the last authored seam, behind the flames.
  for(let y=393;y<floorBottom;y+=42){
    line(-5,y,281,y+1,'#9d633b',1.2);
  }
  if(floorBottom>394){
    line(113,392,113-(floorBottom-392)*.065,floorBottom,'#9d633b',1.2);
    line(234,394,234+(floorBottom-394)*.36,floorBottom,'#9d633b',1.2);
  }
  const middleRow=276;
  fineFlame(-21,middleRow,98,138,.1);
  fineFlame(215,middleRow,95,91,3.7);
  fineFlame(150,middleRow,51,99,2.7);
  for(let i=0;i<23;i++){
    const drift=(t*83/4+i*11)%83;
    ctx.fillStyle=i%2?'#f39931':'#ffef93';
    ctx.fillRect((i*59+20+Math.sin(i+drift*.07)*6)%276,(i<13?239:383)-drift-(i%4)*11,1.3,2.2);
  }
  // The last row closes on the floor in the authored scene. Any extra
  // screen space below it belongs to the floor, independent of device height.
  const flameBase=374;
  fineFlame(-36,flameBase,116,158,1.1);
  fineFlame(208,flameBase,104,155,3);
  fineFlame(12,flameBase,105,95,1.8);
  fineFlame(169,flameBase,114,99,4.3);
  ctx.restore();
  ctx.save();
  ctx.scale(400/276,400/276);
  ctx.translate(0,104);
  ctx.translate(0,2);
  finePath(177,'#fff8e9','#3f281c',2);
  burrowNote(['This is fine'],137,54,89,'#362119',1.35);
  ctx.restore();
}

function dayShape(d,fill,width=3.5){
  finePath(d,fill,'#25242a',width);
}
function dayAvatar(x,y,size,tilt){
  
  const height=size*img.height()/img.width();
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(tilt);
  ctx.drawImage(img,-size/2,-height/2,size,height);
  ctx.restore();
}
function dayMorning(front){
  if(!front){
    dayShape(178,dayGroundColors[0]);
    dayShape(179,'#ab8d70');
    dayShape(180,'#8f9a8a');
    return;
  }
  dayShape(181,'#e2b8cc');
  dayShape(182,'#e2b8cc');
  dayShape(183,'#a46c83');
  dayShape(184,'#f6e2a1',2.8);
  dayShape(185,'#d9dadb');
  dayShape(186,'#d9dadb');
  dayShape(187,'#a2a5aa');
  dayShape(188,'#a5bfaf');
  dayShape(189,'#eeeeee');
  dayShape(190,'#95989b');
  finePath(191,'#f7f7f5',null);
}
function dayDesk(front){
  if(!front){
    dayShape(192,dayGroundColors[1]);
    dayShape(193,'#526f6a');
    dayShape(194,'#666766');
    return;
  }
  dayShape(195,null,3);
  dayShape(196,'#baad94');
  dayShape(197,'#ddd0b8');
  finePath(198,null,'#403935',1.9);
  dayShape(199,'#c4b2cf');
  dayShape(200,'#757675');
  dayShape(201, '#887694');
  dayShape(202,null,2.2);
  dayShape(203,'#535454',2);
}
function dayBed(){
  dayShape(204,'#80638e');
  dayShape(205,'#80638e');
  dayShape(206,'#80638e');
  dayShape(207,dayGroundColors[2]);
  dayShape(208,'#ddc7a4');
  dayShape(209,'#f6e4c7');
}
function iLoveYouAllDay(){
  const frame=Math.min(97,Math.floor(t*10+1e-6));
  const scene=dayPalette;
  const offsets={27:53,28:137,29:224,30:212,31:164,32:82,58:20,59:101,60:197,61:193,62:104,63:30,92:65,93:143,94:230,95:220,96:128,97:45};
  const offset=offsets[frame]??0;
  const jumping=offset>0;
  const pose=jumping?[scene===0?199:scene===1?192:208,262+Math.sin(frame*1.3)*9,75,Math.sin(frame*1.37)*.14]
    :scene===0?[204,260,76,.06*Math.sin(frame*.53)]
    :scene===1?[184,276,72,.07*Math.sin(frame*.48)]
    :[208,301,79,.07*Math.sin(frame*.5)];
  ctx.save();
  ctx.scale(400/480,400/480);
  ctx.fillStyle=dayColors[scene];
  ctx.fillRect(0,0,480,480*16/9);
  ctx.translate(0,126);
  ctx.save();
  ctx.translate(0,offset);
  if(scene===0) dayMorning(false);
  else if(scene===1) dayDesk(false);
  else dayBed();
  ctx.restore();
  const [x,y,size,tilt]=pose;
  dayAvatar(x,y-size*.25,size*1.5,tilt);
  if(scene!==2){
    ctx.save();
    ctx.translate(0,offset);
    if(scene===0) dayMorning(true);
    else dayDesk(true);
    ctx.restore();
  }
  const dayParts=['in the morning','in the afternoon','in the evening'];
  burrowNote(['I love you',dayParts[scene]],240,100,423,'#362b42',3.6);
  ctx.restore();
}

function runningHeart(x,y,width,height,color,frame,phase){
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(Math.sin(frame*1.2+phase)*.15);
  const stride=(frame+phase)%2===0?1:-1;
  ctx.scale(width/100,height/100);
  finePath(`M-27 10Q-49 14 -57 ${10+stride*8}M29 10Q47 16 54 ${7-stride*8}M-18 33L-26 ${55+stride*8}L-34 ${57+stride*8}M17 34L29 ${54-stride*7}L36 ${56-stride*7}`,null,'#22132f',3.8);
  finePath(210,color,'#22132f',3.6);
  finePath(211,null,'#22132f',3.5);
  ctx.restore();
}

function loveIsGoingToGetYou(){
  const frame=Math.min(32,Math.floor(t*10+1e-6));
  const [avatar,hearts]=heartChaseFrames[frame];
  const horizon=445, bottom=480*16/9;
  const depth=y=>y<=295?horizon+y-295:horizon+(y-295)*(bottom-horizon+insetY*480/400)/(433-295);
  ctx.save();
  ctx.scale(400/480,400/480);
  ctx.fillStyle='#a4b6d7';
  ctx.fillRect(0,0,480,bottom);
  ctx.fillStyle='#65799c';
  ctx.fillRect(0,horizon+4,480,bottom-horizon+insetY*480/400);
  // Keep the original irregular horizon stroke, without its closed path's
  // bottom stroke showing through the extended ground.
  clip(0,horizon-5,480,10,()=>finePath(212,'#65799c','#211534',2.7));
  burrowNote(['Love is going','to get you.'],240,220,400,'#27263d');
  dayAvatar(avatar[0],horizon-56+avatar[1],85,Math.sin(frame*.95)*.085);
  for(const [x,y,width,height,tint] of hearts){
    runningHeart(240+(x-240)*.96,depth(y),width*.94,height,burrowHeartColors[tint]??'#e693aa',frame,Math.round(x/20));
  }
  ctx.restore();
}

function stealingMyHeart(){
  const frame=arrestFrames.findIndex(([end])=>t<end);
  const [,,words]=arrestFrames[frame<0?arrestFrames.length-1:frame];
  ctx.save();
  ctx.scale(400/600,400/600);
  ctx.fillStyle='#233f40';
  ctx.fillRect(0,0,600,600*16/9);
  ctx.translate(0,224);
  const motion=[[.85,382],[1.33,339],[2.3,339],[3.56,212],[5.02,212],[5.52,181],[10.55,181],[11.98,382]];
  let capY=382;
  for(let i=1;i<motion.length;i++){
    const [from,low]=motion[i-1], [until,high]=motion[i];
    if(t<from||t>until) continue;
    capY=L(low,high,E((t-from)/(until-from)));
    break;
  }
  finePath(213,'#456b63','#182c2a',3);
  if(t>motion[0][0]&&t<motion[motion.length-1][0]){
    const reveal=E((t-.85)/.26)*(1-E((t-11.68)/.30));
    const portraitBottom=L(362,384,E((214-capY)/32));
    ctx.save();
    ctx.globalAlpha=reveal;
    ctx.beginPath();
    ctx.rect(0,-224,600,portraitBottom+224);
    ctx.clip();
    dayAvatar(300,capY+126,119,Math.sin(t*3.05)*.075);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.globalAlpha=reveal;
    ctx.rect(0,-224,600,586);
    ctx.clip();
    ctx.translate(300,capY);
    finePath(214,'#d8223f','#191930',4);
    finePath(215,'#cba67e','#17172c',4);
    disk(-29,20,4.6,'#fff3e9');
    disk(-31,34,4.2,'#fff3e9');
    const glowX=Math.sin(detailTime()*9.25)*30;
    const glow=ctx.createRadialGradient(glowX,34,0,glowX,34,44);
    glow.addColorStop(0,'#fff2f3');
    glow.addColorStop(.13,'#ffb6ba');
    glow.addColorStop(.34,'#ff5265');
    glow.addColorStop(.68,'#ed174369');
    glow.addColorStop(1,'#ed174300');
    disk(glowX,34,44,glow);
    ctx.restore();
  }
  if(words>=0) burrowNote(words===0?['You are','under arrest…']:['…for stealing','my heart.'],300,470,430,'#fff0d9',4.15);
  ctx.restore();
}

function iHeartYou(){
  const frame=Math.min(63,Math.floor(t*10+1e-6));
  ctx.save();
  ctx.scale(400/480,400/480);
  ctx.fillStyle='#e3d6f5';
  ctx.fillRect(0,0,480,480*16/9);
  ctx.translate(0,174);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0,0,480,480);
  ctx.clip();
  const colors=['#ff00ce','#ff33ff','#ff63ff'];
  pinkHearts[frame].forEach((path,i)=>{
    if(path!==""&&path!=null){ctx.fillStyle=colors[i];ctx.fill(path);}
  });
  ctx.restore();
  dayAvatar(240,277+Math.sin(frame*.75)*3,108,Math.sin(frame*.63)*.065);
  burrowNote(['I heart you.'],240,406,388,'#392a51',3.6);
  ctx.restore();
}

function timedArt(frames){
  return frames.find(frame=>t<frame[0])??frames[frames.length-1];
}

function lookingForLove(){
  const heartLoop=(Math.floor(endingTime*10+1e-6)+6)%8;
  const [,x,y,r,words,paths]=endingTime>0
    ?spotlightFrames[spotlightHeartStart+heartLoop]
    :timedArt(spotlightFrames);
  ctx.save();
  ctx.scale(400/480,400/480);
  ctx.fillStyle='#252138';
  ctx.fillRect(0,0,480,480*16/9);
  ctx.translate(0,188);
  if(words===0) burrowNote(['Looking for love?'],240,212,344,'#ffe8ca',3.1);
  if(r>0){
    ctx.fillStyle='#f6d86f';
    ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x,y,r,0,TAU);
    ctx.clip();
    if(words===1) burrowNote(['You found it!'],240,148,207,'#493765',2.1);
    ctx.save();
    ctx.translate(1.8*Math.sin(endingTime*2),-3*Math.sin(endingTime*1.9));
    paths.forEach((path,i)=>{if(path!==""&&path!=null){ctx.fillStyle=i===0?'#ff0000':'#ff00ff';ctx.fill(path);}});
    ctx.restore();
    dayAvatar(243,327,133,0);
    ctx.restore();
  }
  ctx.restore();
}

function loveBackdrop(color){
  ctx.fillStyle=color;
  ctx.fillRect(0,0,400,400*16/9);
}
function loveCaption(lines,y,start,ink){
  ctx.save();
  ctx.globalAlpha=P(start,start+.28);
  burrowNote(lines,200,y,346,ink,2.65);
  ctx.restore();
}
function loveForecast(){
  loveBackdrop('#c5ddf2');
  const lift=P(.2,.95), reveal=P(1.15,1.65);
  loveCaption(['today’s forecast'],108,0,'#283e65');
  ctx.save();
  ctx.translate(200,322-24*lift);
  finePath(216,'#fff8e7','#425777',3);
  ctx.save();
  ctx.globalAlpha=lift;
  dayAvatar(0,-5,96,-.10+lift*.13);
  ctx.restore();
  ctx.restore();
  for(let i=0;i<14;i++){
    const age=detailTime()-1.3-i*.14;
    if(age<=0)continue;
    const p=(age%2.05)/2.05;
    ctx.save();
    ctx.globalAlpha=Math.min(1,p*9,(1-p)*7);
    drawLoveSketch(77+(i*43)%247+9*Math.sin(p*TAU+i),336+209*p,
      21+(i%4)*6,Math.sin(i+p*3)*.33,i%2?'#fa708e':'#ed9abb','#425777');
    ctx.restore();
  }
  if(reveal>0) loveCaption(['100% chance of me','missing you'],565,2.05,'#283e65');
}
function heartBattery(){
  loveBackdrop('#dde4c6');
  const fill=P(1.1,2.55), approach=P(.1,.94);
  loveCaption(['battery check'],104,0,'#354744');
  finePath(217,'#fff9e9','#354744',4);
  finePath(218,'#354744');
  ctx.save();
  ctx.beginPath();ctx.roundRect(92,284,198,91,11);ctx.clip();
  ctx.fillStyle='#ee7898';
  ctx.fillRect(92,284,198*fill,91);
  ctx.restore();
  for(let i=0;i<3;i++)heart(133+i*57,331,42,0,fill>(i+.5)/3?'#fff0eb':'#c2bda6');
  dayAvatar(200,L(503,452,approach),102,.06*Math.sin(t*3));
  if(t>2.5){
    const blink=.8+.2*Math.sin(detailTime()*7);
    star(332,283,12*blink,0,'#e77897');
    star(60,362,8*blink,.3,'#e77897');
  }
  floatingLoveHearts(2.55,200,496,119,88);
  loveCaption(['you recharge me'],581,2.65,'#354744');
}
function loveReceipt(){
  loveBackdrop('#ead5ed');
  loveCaption(['proof of purchase'],105,0,'#523b61');
  const drop=P(.75,2.55);
  ctx.save();
  ctx.beginPath();ctx.rect(52,302,296,245);ctx.clip();
  ctx.translate(0,208*drop-208);
  finePath(219,'#fff9e9','#523b61',2.5);
  burrowNote(['one favorite human'],200,359,193,'#523b61',1.7);
  line(106,385,294,385,'#d5bbd4',1.4);
  dayAvatar(200,432,72,0);
  burrowNote(['total: all my love'],200,489,187,'#523b61',1.65);
  ctx.restore();
  finePath(220,'#ad8fc9','#523b61',3.4);
  finePath(221,'#523b61');
  heart(200,253,53+2*Math.sin(endingTime*2.8),-.04,'#ff9cb7');
  disk(305,246,4.5,t>1?'#fbe89e':'#69477e');
  if(t>2.65){
    const stamp=P(2.65,2.96);
    ctx.save();ctx.globalAlpha=stamp;ctx.translate(271,461);ctx.rotate(-.17);
    finePath(222,null,'#b53a73',2.2);
    comicLettering('paid',0,0,60,1.6,'#b53a73');
    ctx.restore();
  }
  floatingLoveHearts(2.55,200,545,151,108);
  loveCaption(['would choose you again'],605,3.15,'#523b61');
}

function thisMuchBalloon(){
  loveBackdrop('#e7d9f3');
  const ink='#4c315d';
  const pumps=[.95,1.9,2.85,3.8,4.75];
  const air=pumps.reduce((sum,beat)=>sum+P(beat,beat+.20),0)/pumps.length;
  const press=pumps.reduce((sum,beat)=>sum+P(beat-.29,beat)*(1-P(beat+.07,beat+.40)),0);
  const lift=P(.12,.66);
  const radius=L(30,117,air);
  const x=176+Math.sin(detailTime()*1.9)*4;
  const y=L(306,259,air)+4*Math.sin(endingTime*1.75);
  const tail=y+radius*.96;
  finePath(223,'#cdb8dd',null);
  loveCaption(['i like you'],100,.14,ink);
  const sparks=[[54,244],[325,208],[50,371],[341,377],[83,151],[309,461]];
  sparks.forEach(([sx,sy],i)=>star(sx,sy,(5+i%3*2)*air,.15*i,'#fff4d3'));
  finePath(`M${x} ${tail}Q${x-59} ${tail+42} 151 460Q185 545 263 551`,null,'#795b86',2.6);
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(radius/100,radius/100);
  finePath(224,'#e97662',ink,3.4);
  finePath(225,null,'#ffd3ae',7);
  comicLettering('this',0,-4,126,3.8,'#fff7df');
  ctx.restore();

  const handleY=466+27*press;
  finePath(226,'#f1b185',ink,2.7);
  finePath(227,'#815b88',ink,2.5);
  line(284,handleY+6,284,503,'#694676',5);
  finePath(`M254 ${handleY}H313Q318 ${handleY} 318 ${handleY+5}Q318 ${handleY+10} 312 ${handleY+10}H254Q249 ${handleY+10} 249 ${handleY+5}Q249 ${handleY} 254 ${handleY}Z`,'#a178a8',ink,2.4);
  dayAvatar(284,handleY-49-28*(1-lift),79,-.07+.12*press);
  if(press>.55){
    ctx.save();ctx.globalAlpha=(press-.55)/.45;
    line(238,handleY-15,244,handleY-8,'#8c6390',2);
    line(330,handleY-15,324,handleY-8,'#8c6390',2);
    ctx.restore();
  }
  for(const beat of pumps){
    const age=detailTime()-beat;
    if(age<=0||age>=.69)continue;
    const p=age/.69;
    ctx.save();
    ctx.globalAlpha=Math.min(1,p*11,(1-p)*4);
    for(const side of [-1,1]){
      drawLoveSketch(284+side*(28+40*p),481-66*p,24+5*p,side*.32,'#ef769e',true);
    }
    ctx.restore();
  }
  floatingLoveHearts(4.95,176,430,139,254);
  loveCaption(['much.'],622,5.12,ink);
}
function deepInLove(){
  loveBackdrop('#174b83');
  const motionTime=detailTime();
  const p=P(.35,2.1);
  const sink=L(231,447,p);
  finePath(228,'#8fcbe8',null);
  finePath(229,'#b2dffa28',null);
  finePath(230,'#b9927f','#172d42',2.5);
  finePath(231,'#7a8193','#3e4b65',2);
  for(const [x,flip] of [[65,1],[348,-1]]){
    ctx.save();
    ctx.translate(x,571);
    ctx.scale(flip,1);
    const drift=Math.sin(motionTime/6*TAU)*6;
    finePath(`M0 0Q-19-25-7-51T${drift-9}-100M6 0Q12-24 8-38Q5-63 23-72M0-21Q-17-30-24-48M8-33Q25-40 28-52`,null,'#df9e94',5.3);
    ctx.restore();
  }
  for(let i=0;i<10;i++){
    const phase=(motionTime/6+i*.15)%1;
    const x=246+(i*37)%71+Math.sin(phase*7+i)*7;
    const y=512-phase*356;
    ctx.save();
    ctx.globalAlpha=.48*Math.sin(Math.PI*phase);
    ctx.beginPath();ctx.arc(x,y,2.6+(i%4)*1.5,0,TAU);
    ctx.strokeStyle='#d2efff';ctx.lineWidth=1.5;ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(190+Math.sin(motionTime/6*TAU)*8,sink+4*Math.sin(motionTime/6*TAU*2));
  ctx.rotate(.045*Math.sin(endingTime*1.8));
  finePath(232,'#e69072','#243950',3);
  const blade=15*Math.cos(motionTime*13);
  line(-119,-blade,-119,blade,'#ffe2ae',6);
  finePath(233,'#dfaa76','#263e59',3);
  finePath(234,'#f2be7b','#253951',4);
  finePath(235,null,'#ca8467',4);
  disk(0,0,39,'#806873');
  disk(0,0,34,'#a8d6ef');
  ctx.save();ctx.beginPath();ctx.arc(0,0,32,0,TAU);ctx.clip();
  dayAvatar(0,1,59,0);
  ctx.restore();
  finePath(236,null,'#edf9ff',3);
  disk(-65,0,10,'#8fb9d7');disk(67,0,10,'#8fb9d7');
  finePath(237,'#ec9e70','#253951',2.5);
  ctx.restore();
  const pop=P(2.05,2.7);
  if(pop>0)heart(274+3*Math.sin(endingTime*1.5),432-71*pop-5*Math.sin(endingTime*2),35+15*pop,.22,'#e98f9c');
  ctx.save();
  ctx.globalAlpha=P(2.85,3.13);
  ctx.font='800 26px "Trebuchet MS", sans-serif';
  ctx.fillStyle='#fff0cd';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText("I'M DEEPLY IN",200,600,348);
  ctx.fillText('LOVE WITH YOU',200,645,348);
  ctx.restore();
}

function kissAirMail(){
  loveBackdrop('#7389a4');
  const ink='#372b36';
  const open=P(1.95,2.46);
  const angle=open*Math.PI;
  const edge=56+358*Math.cos(angle);
  const rise=98*Math.sin(angle);
  ctx.save();
  ctx.translate(0,150);
  ctx.scale(400/470,400/470);
  finePath(238,'#ffc3dc',ink,4);
  comicLettering('I love you',235,132,290,4,ink);
  comicLettering('so much!',235,180,290,4,ink);
  const sway=3*Math.sin(detailTime()*3);
  dayAvatar(236,325+sway,108,-.035+sway*.008);
  if(open>=.99){
    const kissTime=detailTime()-2.46;
    ctx.save();
    ctx.beginPath();
    ctx.rect(63,199,344,233);
    ctx.clip();
    for(let i=0;i<6;i++){
      const age=kissTime-i*.29;
      if(age<=0)continue;
      const flight=(age%1.92)/1.92;
      const spread=(i%2===0?-1:1)*(68+(i%6)*15);
      const x=236+spread*flight;
      const y=338+sway-(36+(i%4)*30)*flight-20*Math.sin(Math.PI*flight);
      const size=38+19*flight+(i%3)*5;
      ctx.save();
      ctx.globalAlpha=Math.min(1,flight*9,(1-flight)*6);
      ctx.translate(x,y);
      ctx.rotate(spread*.003);
      ctx.scale(size/44,size/44);
      finePath(239,'#f61d36',null);
      finePath(240,'#ab102b',null);
      finePath(241,null,'#ff7884',1.1);
      ctx.restore();
    }
    ctx.restore();
  }
  {
    finePath(`M56 42L${edge} ${39-rise}L${edge+2*Math.cos(angle)} ${436-rise}L58 441Z`,open<.5?'#f5e9da':'#f0adc9',ink,3.8);
    if(open<.5){
      ctx.save();
      ctx.translate(56,42);
      ctx.transform(Math.cos(angle),-rise/358,0,1,0,0);
      heart(176,89,62,-.04,'#e48ab0');
      comicLettering('open for',176,173,282,3.6,ink);
      comicLettering('a kiss',176,222,282,3.6,ink);
      ctx.restore();
    }
  }
  line(56,42,58,441,ink,2.5);
  ctx.restore();
}

function loveCart(){
  loveBackdrop('#f5b8d3');
  const ink='#402a44';
  const [,hearts]=deliveryFrames[Math.min(87,Math.floor(t*10+1e-6))];
  const arrive=P(.72,1.58), leave=P(7.72,8.52);
  const x=L(-90,228,arrive)+L(0,340,leave);
  ctx.save();
  ctx.translate(0,152);
  ctx.scale(400/478,400/478);
  comicLettering('Sending you',239,66,402,4,ink);
  comicLettering('some love.',239,124,402,4,ink);
  if(t>=.72&&x-69<478){
    if(x+82<478) line(x+82,401,478,401,ink,2.4);
    const frame=t*10;
    const size=Math.min(129,150*img.width()/img.height());
    const halfHeight=size*img.height()/img.width()/2;
    // Carriage lip is at 402 - 17. Draw the portrait first so it tucks
    // behind the lip, with the same x anchor throughout the ride.
    dayAvatar(x,402-17+24-halfHeight+Math.sin(frame*.78)*4,size,Math.sin(frame*.58)*.075);
    ctx.save();
    ctx.translate(x,402);
    finePath(242,'#da5b81',ink,4);
    finePath(243,'#f2ad82',ink,3);
    for(const wheel of [-42,40]){
      disk(wheel,18,16,ink);
      disk(wheel,18,11,'#f6dfcb');
      disk(wheel,18,2.4,ink);
    }
    ctx.restore();
  }
  hearts.forEach((path,i)=>{
    if(path===""||path==null)return;
    ctx.fillStyle=i===0?'#d82a84':'#fff1f8';
    ctx.fill(path);
  });
  ctx.restore();
}

function goodnightKiss(){
  const frame=Math.min(90,Math.floor(t/.08+1e-6));
  const phase=frame*.115;
  const kiss=Math.min(E((frame-43)/9),1-E((frame-75)/8));

  loveBackdrop('#e991b3');
  ctx.save();
  ctx.translate(0,(400*16/9-400)/2);
  ctx.scale(400/450,400/450);
  ctx.font='400 44px "Quicksand", "Trebuchet MS", sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillStyle='#fff9f6';
  ctx.fillText('Goodnight kiss.',225,83,357);

  for(const [path,fill,stroke] of goodnightPillow){
    ctx.fillStyle=fill;
    ctx.fill(path);
    if(stroke){
      ctx.strokeStyle=stroke;
      ctx.lineWidth=2.6;
      ctx.lineJoin='round';
      ctx.stroke(path);
    }
  }
  ctx.beginPath();
  ctx.ellipse(219,344,48,9,0,0,TAU);
  ctx.fillStyle='#e4d5de';
  ctx.fill();

  const sway=Math.sin(phase)*3.5;
  const headY=291+Math.sin(phase*1.4)*3-kiss*20;
  const headSize=98+kiss*34;
  dayAvatar(220+sway+kiss*5,headY,headSize,Math.sin(phase*1.2)*.075-kiss*.12);

  goodnightLetters.forEach(([letter,x,y,angle,size,start,end],index)=>{
    if(frame<start||frame>=end)return;
    ctx.save();
    ctx.translate(x+Math.sin(phase*3+index)*1.6,y+Math.cos(phase*3+index)*1.5);
    ctx.rotate(angle);
    ctx.font=`900 ${size}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.lineJoin='round';
    ctx.lineWidth=3.4;
    ctx.strokeStyle='#563546';
    ctx.fillStyle='#ffe35d';
    ctx.strokeText(letter,0,0);
    ctx.fillText(letter,0,0);
    ctx.restore();
  });
  const kissBurst=[
    [-115,-42,33,-.32,0], [104,-56,40,.25,1], [-83,6,21,-.45,2],
    [120,-10,24,.38,2], [-128,-94,20,-.22,3], [85,-100,25,.16,4]
  ];
  kissBurst.forEach(([dx,dy,size,angle,delay],i)=>{
    const age=(frame-49-delay+91)%91;
    if(age>=46)return;
    const spread=E(age/11);
    const pop=E(age/4)*(1+.25*Math.sin(Math.min(1,age/9)*Math.PI));
    ctx.save();
    ctx.globalAlpha=1-E((age-17)/29);
    drawLoveSketch(225+L(dx*.34,dx,spread),headY+L(dy*.24,dy-12,spread),size*pop,angle,i%2?'#f86e91':'#ffb0c6',true);
    ctx.restore();
  });

  ctx.restore();
}

function drawLoveSketch(x,y,size,angle,color,outline=false){
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.scale(size/22,size/22);
  ctx.fillStyle=color;
  ctx.fill(loveSketchHeart);
  if(outline){
    ctx.strokeStyle=typeof outline==='string'?outline:'#7d3250';
    ctx.lineWidth=1.05;
    ctx.lineJoin='round';
    ctx.stroke(loveSketchHeart);
  }
  ctx.restore();
}

function floatingLoveHearts(start,x,y,spread,rise){
  const elapsed=detailTime()-start;
  for(let i=0;i<8;i++){
    const age=elapsed-i*.18;
    if(age<=0)continue;
    const p=(age%2.6)/2.6;
    const side=i%2?-1:1;
    const lane=spread*(.58+Math.floor(i/2)*.13);
    ctx.save();
    ctx.globalAlpha=Math.min(1,p*7,(1-p)*5);
    drawLoveSketch(x+side*lane+9*Math.sin(p*TAU+i),y-p*rise,
      17+i%4*4,side*.28,i%2?'#f77499':'#f6a5bd',true);
    ctx.restore();
  }
}

function allMyLove(){
  const frame=Math.floor(t/.1+1e-6)%3;
  loveBackdrop('#fff');
  ctx.save();
  ctx.translate(0,(400*16/9-400)/2);
  ctx.scale(400/480,400/480);
  for(const [path,color] of pouringCup){
    ctx.fillStyle=color;
    ctx.fill(path);
    ctx.lineWidth=3.5;
    ctx.lineJoin='round';
    ctx.strokeStyle='#17181a';
    ctx.stroke(path);
  }
  ctx.font='700 30px "Comic Sans MS", "Trebuchet MS", sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillStyle='#141414';
  ctx.fillText('all my love',120,170,169);
  ctx.fillText('for you',120,207,132);
  ctx.fillText('you',79,346,69);
  for(const [x,y] of [[190,198],[125,344]]){
    line(x,y,x+34,y,'#141414',4.1);
    line(x+27,y-7,x+35,y,'#141414',4.1);
    line(x+27,y+7,x+35,y,'#141414',4.1);
  }
  dayAvatar(233,369+[-1,0,1][frame],105,[.015,-.018,0][frame]);
  pouringHearts[frame].forEach(([x,y,size],i)=>{
    const angle=Math.sin(i*2.13+frame)*.85;
    drawLoveSketch(x+6,y+9,size*.95,angle+.22,'#ffc0ce');
    drawLoveSketch(x,y,size,angle,'#ff4569');
  });
  pooledHearts.forEach(([x,y,size],i)=>{
    drawLoveSketch(x,y,size,Math.sin(i*2.7)*1.1,i%5===1?'#ffc0ce':'#ff4569');
  });
  ctx.restore();
}

 if(insetX>0||insetY>0){
  const [top,bottom=top]=sceneEdgeColors[mode]??[dayColors[dayPalette],dayGroundColors[dayPalette]];
  const split=mode<4?460:mode===6?444:mode===7?(dayPalette===2?530:452)*400/480:mode===8?445*400/480:mode===9?587*400/600:mode===15?565:mode===16?575:sceneHeight/2;
  ctx.fillStyle=top;
  ctx.fillRect(-insetX,-insetY,sceneWidth+2*insetX,sceneHeight+2*insetY);
  if(bottom!==top){
   ctx.fillStyle=bottom;
   ctx.fillRect(-insetX,split,sceneWidth+2*insetX,sceneHeight+insetY-split);
  }
 }
 // Fire and the chase can paint vertically beyond the authored area. The
 // rainbow uses the whole viewport for its rays and clips its own foreground.
 const verticalBleed=mode===5||mode===6||mode===8?insetY:0;
 const horizontalBleed=mode===5?insetX:0;
 ctx.save();
 ctx.beginPath();
 ctx.rect(-horizontalBleed,-verticalBleed,sceneWidth+2*horizontalBleed,sceneHeight+2*verticalBleed);
 ctx.clip();
 const draw=[computer,claw,television,settings,nyanScene,popScene,thisIsFine,iLoveYouAllDay,loveIsGoingToGetYou,stealingMyHeart,iHeartYou,lookingForLove,loveForecast,heartBattery,loveReceipt,thisMuchBalloon,deepInLove,kissAirMail,loveCart,goodnightKiss,allMyLove];
 if(mode>=4){draw[mode](t);ctx.restore();return;}
 // The HTML extends the first and last artwork rows into the tall viewport.
 const padding=72/(810/400);
 ctx.fillStyle='#7759cc';ctx.fillRect(0,0,400,padding);
 ctx.fillStyle='#41316a';ctx.fillRect(0,640+padding,400,padding);
 ctx.save();
 ctx.translate(0,padding);
 ctx.beginPath();
 ctx.rect(0,0,400,640);
 ctx.clip();
 base();
 draw[mode]();
 payoff();
 if(t>=duration-.5){
  star(36,515,5+2*Math.sin(detailTime()*2),0,'#fff7d1');
  star(364,515,5+2*Math.cos(detailTime()*2),0,'#fff7d1');
 }
 ctx.restore();
 ctx.restore();
}
