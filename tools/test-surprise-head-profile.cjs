const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const base='apps/mobile/modules/surprise-head/';
const swift=fs.readFileSync(base+'ios/SurpriseHeadModule.swift','utf8');
const kotlin=fs.readFileSync(base+'android/src/main/java/com/burrow/surprisehead/SurpriseHeadModule.kt','utf8');
const kotlinCompiler=process.env.BURROW_KOTLINC||'/Applications/Android Studio.app/Contents/plugins/Kotlin/kotlinc/bin/kotlinc';
function run(bin,args,env){const r=spawnSync(bin,args,{encoding:'utf8',timeout:90000,maxBuffer:1024*1024,env:{...process.env,...env}});assert.equal(r.status,0,r.stderr||r.stdout);return r.stdout;}
const oval='10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109';
const swiftTests=String.raw`
private let indices=[${oval}]
private func points(_ noseX:Float=100,_ angle:Float=0)->[HeadPoint] {
 var p=[HeadPoint](repeating:HeadPoint(x:100,y:100),count:468)
 for (i,k) in indices.enumerated() { let a=Float(i)*Float.pi/18; p[k]=HeadPoint(x:100+35*sin(a),y:100-47*cos(a)) }
 p[1]=HeadPoint(x:noseX,y:100)
 return p.map{let x=$0.x-100,y=$0.y-100;return HeadPoint(x:100+x*cos(angle)-y*sin(angle),y:100+x*sin(angle)+y*cos(angle))}
}
private func check(_ p:[HeadPoint],_ mode:Int)->([UInt8],SurpriseHeadShape) {
 let s=SurpriseHeadShape(points:p,width:220,height:220)!
 var hair=[Float](repeating:0,count:s.width*s.height),body=hair,skin=hair,acc=hair
 func index(_ x:Int,_ y:Int)->Int {(y-s.top)*s.width+x-s.left}
 for y in 140..<157 {for x in 86..<115 {body[index(x,y)]=1}}
 if mode==1 {
  // A visible nose / mouth projection joined to the opaque cheek, not body skin.
  for y in 97..<127 {for x in 120..<153 {skin[index(x,y)]=1}}
  for y in 80..<86 {for x in 166..<171 {skin[index(x,y)]=1}}
 }
 if mode == -1 {
  for y in 97..<127 {for x in 48..<81 {skin[index(x,y)]=1}}
  for y in 80..<86 {for x in 30..<35 {skin[index(x,y)]=1}}
 }
 let m=s.matte(maskWidth:s.width,maskHeight:s.height,hair:hair,body:body,skin:skin,accessories:acc)
 precondition(m.bounds != nil,"valid face must not fail because its turned nose is outside the oval")
 precondition(m.alpha[index(100,110)]==255,"original face pixels stay opaque without skin confidence")
 precondition(m.alpha[index(100,155)]==0,"neck body skin cannot become face skin")
 if mode==1 {precondition(m.alpha[index(148,110)]==255);precondition(m.alpha[index(168,82)]==0)}
 if mode == -1 {precondition(m.alpha[index(52,110)]==255);precondition(m.alpha[index(32,82)]==0)}
 return (m.alpha,s)
}
// Full-size photo cleanup runs on a bounded grid, then restores opaque face pixels.
private let largePoints=points().map{HeadPoint(x:$0.x*4,y:$0.y*4)}
private let large=SurpriseHeadShape(points:largePoints,width:880,height:880,allHair:true)!
private let zero=[Float](repeating:0,count:256*256)
private let largeMask=large.matte(maskWidth:256,maskHeight:256,hair:zero,body:zero,skin:zero,accessories:zero)
precondition(largeMask.bounds != nil && largeMask.alpha.count==880*880)
for y in 300..<480 {for x in 340..<460 {precondition(largeMask.alpha[y*880+x]==255)}}
precondition(largeMask.alpha[800*880+400]==0)
try! Data(largeMask.alpha).write(to:URL(fileURLWithPath:CommandLine.arguments[1]+".large"))
private let front=check(points(),0),right=check(points(150),1),left=check(points(50),-1)
precondition(right.1.left < front.1.left && left.1.width > front.1.width,"rear hair needs crop space")
private let tilt=SurpriseHeadShape(points:points(100,0.55),width:220,height:220)!
// Roll alone must not be mistaken for side pose: its geometric crop uses original .46 padding.
private let pp=points(100,0.55),xs=indices.map{pp[$0].x},fw=xs.max()!-xs.min()!
precondition(tilt.left==max(0,Int(floor(xs.min()!-fw*0.46))))
// Unsupported background remains transparent even for a turned face.
private let unsupported=check(points(150),0)
precondition(unsupported.0[(110-unsupported.1.top)*unsupported.1.width+148-unsupported.1.left]==0)
private let full = SurpriseHeadShape(points:points(),width:220,height:220,allHair:true)!
private var hair = [Float](repeating:0,count:220*220), empty=hair
for y in 80..<210 {for x in 61..<78 {hair[y*220+x]=1}}
private let longHair=full.matte(maskWidth:220,maskHeight:220,hair:hair,body:empty,skin:empty,accessories:empty)
precondition(longHair.alpha[200*220+68]==0,"approved compact policy trims long tails below jaw")
precondition(longHair.alpha[125*220+68]>200,"substantial hair beside jaw survives")
precondition(longHair.alpha[200*220+100]==0,"nearby neck/background is not restored")
// Preserve opaque face and normal beard; cut only excess beyond the 30% cap.
private var beard=empty
for y in 130..<210 {for x in 78..<123 {beard[y*220+x]=1}}
private let bearded=full.matte(maskWidth:220,maskHeight:220,hair:empty,body:empty,skin:beard,accessories:empty)
precondition(bearded.alpha[160*220+100]==255,"normal beard remains intact")
precondition(bearded.alpha[182*220+100]==0,"long beard cannot extend beyond 30% of face height")
for y in 80..<125 {for x in 85..<115 {precondition(bearded.alpha[y*220+x]==255,"face cannot be erased by edge cleanup")}}
try! Data(bearded.alpha).write(to:URL(fileURLWithPath:CommandLine.arguments[1]+".beard"))
try! Data(right.0).write(to:URL(fileURLWithPath:CommandLine.arguments[1]+".profile"))
private var edge=[Float](repeating:0,count:100)
edge[40]=1;edge[50]=1;edge[60]=1
precondition(front.1.clipsHair(maskWidth:10,maskHeight:10,hair:edge,imageWidth:220,imageHeight:220))
precondition(!full.clipsHair(maskWidth:10,maskHeight:10,hair:edge,imageWidth:220,imageHeight:220),"actual photo edge never requests another retry")
try! Data(front.0).write(to:URL(fileURLWithPath:CommandLine.arguments[1]))
print("front opacity, both profile directions, rear crop, neck exclusion, disconnected fragment, roll and unsupported background passed")
`;
const kotlinTests=String.raw`
fun points(noseX:Float=100f,angle:Float=0f):List<HeadPoint> {
 val p=MutableList(468){HeadPoint(100f,100f)}
 val indices=intArrayOf(${oval})
 for((i,k) in indices.withIndex()){val a=i*PI.toFloat()/18;p[k]=HeadPoint(100+35*sin(a),100-47*cos(a))}
 p[1]=HeadPoint(noseX,100f)
 return p.map{val x=it.x-100;val y=it.y-100;HeadPoint(100+x*cos(angle)-y*sin(angle),100+x*sin(angle)+y*cos(angle))}
}
fun checkMask(p:List<HeadPoint>,mode:Int):Pair<ByteArray,SurpriseHeadShape> {
 val s=SurpriseHeadShape.create(p,220,220)!!
 val hair=FloatArray(s.width*s.height);val body=hair.copyOf();val skin=hair.copyOf();val acc=hair.copyOf()
 fun index(x:Int,y:Int)=(y-s.top)*s.width+x-s.left
 for(y in 140 until 157)for(x in 86 until 115)body[index(x,y)]=1f
 if(mode==1){for(y in 97 until 127)for(x in 120 until 153)skin[index(x,y)]=1f;for(y in 80 until 86)for(x in 166 until 171)skin[index(x,y)]=1f}
 if(mode == -1){for(y in 97 until 127)for(x in 48 until 81)skin[index(x,y)]=1f;for(y in 80 until 86)for(x in 30 until 35)skin[index(x,y)]=1f}
 val m=s.matte(s.width,s.height,FloatBuffer.wrap(hair),FloatBuffer.wrap(body),FloatBuffer.wrap(skin),FloatBuffer.wrap(acc))
 fun alpha(x:Int,y:Int)=m.alpha[index(x,y)].toInt() and 255
 check(m.bounds!=null){"profile nose cannot invalidate face"};check(alpha(100,110)==255);check(alpha(100,155)==0)
 if(mode==1){check(alpha(148,110)==255);check(alpha(168,82)==0)}
 if(mode == -1){check(alpha(52,110)==255);check(alpha(32,82)==0)}
 return Pair(m.alpha,s)
}
fun main(args:Array<String>){
 val large=SurpriseHeadShape.create(points().map{HeadPoint(it.x*4,it.y*4)},880,880,true)!!
 val zero=FloatArray(256*256)
 val largeMask=large.matte(256,256,FloatBuffer.wrap(zero),FloatBuffer.wrap(zero),FloatBuffer.wrap(zero),FloatBuffer.wrap(zero))
 check(largeMask.bounds!=null&&largeMask.alpha.size==880*880)
 for(y in 300 until 480)for(x in 340 until 460)check((largeMask.alpha[y*880+x].toInt()and 255)==255)
 check(largeMask.alpha[800*880+400]==0.toByte())
 File(args[0]+".large").writeBytes(largeMask.alpha)
 val front=checkMask(points(),0);val right=checkMask(points(150f),1);val left=checkMask(points(50f),-1)
 check(right.second.left<front.second.left && left.second.width>front.second.width)
 val pp=points(100f,.55f);val indices=intArrayOf(${oval});val xs=indices.map{pp[it].x};val fw=xs.max()-xs.min()
 val tilt=SurpriseHeadShape.create(pp,220,220)!!;check(tilt.left==max(0,floor(xs.min()-fw*.46f).toInt()))
 val unsupported=checkMask(points(150f),0)
 check(unsupported.first[(110-unsupported.second.top)*unsupported.second.width+148-unsupported.second.left]==0.toByte())
 val full=SurpriseHeadShape.create(points(),220,220,true)!!
 val hair=FloatArray(220*220);val empty=FloatArray(220*220)
 for(y in 80 until 210)for(x in 61 until 78)hair[y*220+x]=1f
 val longHair=full.matte(220,220,FloatBuffer.wrap(hair),FloatBuffer.wrap(empty),FloatBuffer.wrap(empty),FloatBuffer.wrap(empty))
 check(longHair.alpha[200*220+68]==0.toByte());check((longHair.alpha[125*220+68].toInt() and 255)>200);check(longHair.alpha[200*220+100]==0.toByte())
 val beard=empty.copyOf()
 for(y in 130 until 210)for(x in 78 until 123)beard[y*220+x]=1f
 val bearded=full.matte(220,220,FloatBuffer.wrap(empty),FloatBuffer.wrap(empty),FloatBuffer.wrap(beard),FloatBuffer.wrap(empty))
 check((bearded.alpha[160*220+100].toInt() and 255)==255){"normal beard must survive"}
 check(bearded.alpha[182*220+100]==0.toByte()){"excess beard exceeds 30% cap"}
 for(y in 80 until 125)for(x in 85 until 115)check((bearded.alpha[y*220+x].toInt() and 255)==255){"face must stay opaque"}
 File(args[0]+".beard").writeBytes(bearded.alpha)
 File(args[0]+".profile").writeBytes(right.first)
 val edge=FloatArray(100);edge[40]=1f;edge[50]=1f;edge[60]=1f
 check(front.second.clipsHair(10,10,FloatBuffer.wrap(edge),220,220))
 check(!full.clipsHair(10,10,FloatBuffer.wrap(edge),220,220))
 File(args[0]).writeBytes(front.first)
 println("front opacity, both profile directions, rear crop, neck exclusion, disconnected fragment, roll and unsupported background passed")
}
`;
const swiftMasks={};
test('Swift actual native matte protects both side faces and retains frontal / neck / background policy',{skip:process.platform!=='darwin'},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'burrow-head-profile-swift-'));
 try{
  fs.writeFileSync(path.join(dir,'main.swift'),'import Foundation\nimport CoreGraphics\n'+swift.slice(swift.indexOf('// MediaPipe Face Mesh'))+swiftTests);
  run('swiftc',['-O','-module-cache-path',path.join(dir,'cache'),path.join(dir,'main.swift'),'-o',path.join(dir,'test')]);
  assert.match(run(path.join(dir,'test'),[path.join(dir,'front.alpha')]),/passed/);
  for(const suffix of ['', '.beard', '.profile', '.large']) swiftMasks[suffix]=fs.readFileSync(path.join(dir,'front.alpha'+suffix));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('Kotlin actual native matte enforces the same side-face and frontal protections',{skip:!fs.existsSync(kotlinCompiler)},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'burrow-head-profile-kotlin-'));
 const env={JAVA_HOME:process.env.JAVA_HOME||'/Applications/Android Studio.app/Contents/jbr/Contents/Home'};
 try{
  const geometry=kotlin.slice(kotlin.indexOf('// MediaPipe Face Mesh')).replace(/private (data class|class)/g,'$1');
  fs.writeFileSync(path.join(dir,'Main.kt'),'import java.io.File\nimport java.nio.FloatBuffer\nimport kotlin.math.*\ndata class Rect(val left:Int,val top:Int,val right:Int,val bottom:Int)\n'+geometry+kotlinTests);
  run(kotlinCompiler,[path.join(dir,'Main.kt'),'-include-runtime','-d',path.join(dir,'test.jar')],env);
  assert.match(run(path.join(env.JAVA_HOME,'bin/java'),['-jar',path.join(dir,'test.jar'),path.join(dir,'front.alpha')],env),/passed/);
  for(const suffix of ['', '.beard', '.profile', '.large']) if(swiftMasks[suffix]) {
   const actual=fs.readFileSync(path.join(dir,'front.alpha'+suffix)),expected=swiftMasks[suffix];
   assert.equal(actual.length,expected.length);
   assert.ok(actual.every((v,i)=>Math.abs(v-expected[i])<=1),'Swift/Kotlin alpha parity '+suffix);
  }
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
