package com.burrow.surprisehead

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.Rect
import android.net.Uri
import android.os.Handler
import android.os.HandlerThread
import androidx.exifinterface.media.ExifInterface
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.framework.image.ByteBufferExtractor
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker
import com.google.mediapipe.tasks.vision.imagesegmenter.ImageSegmenter
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.*

class SurpriseHeadModule : Module() {
  @Volatile private var token = ""
  // Serial worker owns models; capture joins in-flight warmup without recreating them.
  private var detector: FaceLandmarker? = null
  private var segmenter: ImageSegmenter? = null
  private var primed=false
  private fun prepareModels() {
    val context=requireNotNull(appContext.reactContext)
    if(detector==null) detector=FaceLandmarker.createFromOptions(context,FaceLandmarker.FaceLandmarkerOptions.builder()
      .setBaseOptions(BaseOptions.builder().setModelAssetPath("face_landmarker.task").build()).setRunningMode(RunningMode.IMAGE).setNumFaces(2).build())
    if(segmenter==null) segmenter=ImageSegmenter.createFromOptions(context,ImageSegmenter.ImageSegmenterOptions.builder()
      .setBaseOptions(BaseOptions.builder().setModelAssetPath("selfie_multiclass.tflite").build())
      .setRunningMode(RunningMode.IMAGE).setOutputCategoryMask(false).setOutputConfidenceMasks(true).build())
  }
  private fun primeModels(){
    prepareModels();if(primed)return
    val bitmap=Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888).apply{eraseColor(0xff808080.toInt())}
    val image=BitmapImageBuilder(bitmap).build()
    try{
      requireNotNull(detector).detect(image)
      val masks=requireNotNull(segmenter).segment(image).confidenceMasks().get()
      masks.forEach{it.close()};primed=true
    }finally{image.close();bitmap.recycle()}
  }
  private fun releaseModels(){ detector?.close();detector=null;segmenter?.close();segmenter=null;primed=false }
  private val thread = lazy { HandlerThread("BurrowSurpriseHead").apply { start() } }
  private val worker = lazy { Handler(thread.value.looper) }
  override fun definition() = ModuleDefinition {
    Name("SurpriseHead")
    AsyncFunction("prepare") { promise:Promise -> worker.value.post {
      try {primeModels();promise.resolve(true)}catch(e:Exception){promise.reject("head_prepare_failed",e.message,e)}
    } }
    Function("release") { if(worker.isInitialized())worker.value.post { releaseModels() } }
    Function("cancel") { token = "" }
    AsyncFunction("cutout") { uri: String, destination: String, request: String, promise: Promise ->
      token=request
      worker.value.post {
        try {
          val result=cutout(uri,destination,request)
          if(token==request) promise.resolve(result) else { File(Uri.parse(destination).path!!).delete();promise.reject("cancelled","Photo preparation was cancelled",null) }
        } catch(e:Exception) { promise.reject("head_cutout_failed",e.message,e) }
      }
    }
    OnDestroy { token="";if(worker.isInitialized())worker.value.post { releaseModels();thread.value.quitSafely() } }
  }
  private fun cutout(uri:String,destination:String,request:String):Map<String,Any> {
    val context=requireNotNull(appContext.reactContext)
    val input=Uri.parse(uri);val output=Uri.parse(destination)
    require(input.scheme=="file" && output.scheme=="file") {"invalid_photo"}
    val source=File(input.path!!).canonicalFile;val target=File(output.path!!).canonicalFile
    require((source.path.startsWith(context.cacheDir.canonicalPath+"/")||source.path.startsWith(context.filesDir.canonicalPath+"/"))&&target.path.startsWith(File(context.filesDir,"burrow-surprise-drafts").canonicalPath+"/")) {"invalid_photo"}
    check(token==request){"cancelled"}
    val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeFile(source.path,bounds)
    require(bounds.outWidth>0&&bounds.outHeight>0){"invalid_photo"}
    val options=BitmapFactory.Options().apply {inSampleSize=1;while(max(bounds.outWidth,bounds.outHeight)/inSampleSize>2048)inSampleSize*=2}
    val decoded=requireNotNull(BitmapFactory.decodeFile(source.path,options)) {"invalid_photo"}
    val matrix=Matrix();when(ExifInterface(source.path).getAttributeInt(ExifInterface.TAG_ORIENTATION,ExifInterface.ORIENTATION_NORMAL)){
      ExifInterface.ORIENTATION_ROTATE_90->matrix.postRotate(90f)
      ExifInterface.ORIENTATION_ROTATE_180->matrix.postRotate(180f)
      ExifInterface.ORIENTATION_ROTATE_270->matrix.postRotate(270f)
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL->matrix.postScale(-1f,1f)
    }
    val oriented=Bitmap.createBitmap(decoded,0,0,decoded.width,decoded.height,matrix,true)
    val scale=min(1f,1024f/max(oriented.width,oriented.height));val bitmap=Bitmap.createScaledBitmap(oriented,max(1,(oriented.width*scale).toInt()),max(1,(oriented.height*scale).toInt()),true)
    if(decoded!==oriented&&decoded!==bitmap)decoded.recycle();if(oriented!==bitmap)oriented.recycle()
    val image=BitmapImageBuilder(bitmap).build()
    try {
      prepareModels()
      val faces=requireNotNull(detector).detect(image).faceLandmarks()
      require(faces.size==1){if(faces.isEmpty())"no_face" else "multiple_faces"}
      check(token==request){"cancelled"}
      val points = faces[0].map { HeadPoint(it.x() * bitmap.width, it.y() * bitmap.height) }
      var shape = requireNotNull(SurpriseHeadShape.create(points, bitmap.width, bitmap.height)) {"move_closer_or_center"}
      val segmenter=requireNotNull(segmenter)
      var pixels=IntArray(0)
      var matte:HeadMatte?=null
      try {
        // At most two passes. Keep ordinary face crops at their old resolution;
        // only clipped confident hair needs the full captured image context.
        for(pass in 0..1){
          check(token==request){"cancelled"}
          val head=Bitmap.createBitmap(bitmap,shape.left,shape.top,shape.width,shape.height)
          val headImage=if(head===bitmap)image else BitmapImageBuilder(head).build()
          try {
            val masks=segmenter.segment(headImage).confidenceMasks().get()
            try {
              check(masks.size>=6){"cutout_unavailable"};check(token==request){"cancelled"}
              val (hair,body,skin,accessories)=listOf(1,2,3,5).map {
                ByteBufferExtractor.extract(masks[it]).order(ByteOrder.nativeOrder()).asFloatBuffer()
              }
              if(pass==0&&shape.clipsHair(masks[1].width,masks[1].height,hair,bitmap.width,bitmap.height)){
                shape=requireNotNull(SurpriseHeadShape.create(points,bitmap.width,bitmap.height,true))
              }else{
                pixels=IntArray(shape.width*shape.height)
                head.getPixels(pixels,0,shape.width,0,0,shape.width,shape.height)
                matte=shape.matte(masks[0].width,masks[0].height,hair,body,skin,accessories)
                break
              }
            }finally{masks.forEach{it.close()}}
          }finally{if(headImage!==image)headImage.close()}
        }
      }finally{ /* Models remain warm for a retake; release on leaving camera. */ }
      val completed=requireNotNull(matte){"cutout_unavailable"}
      run {
        check(token == request) {"cancelled"}
        val crop = requireNotNull(completed.bounds) {"cutout_unclear"}
        for (i in pixels.indices) {
          pixels[i] = (pixels[i] and 0xffffff) or ((completed.alpha[i].toInt() and 255) shl 24)
        }
        val rgba = Bitmap.createBitmap(pixels, shape.width, shape.height, Bitmap.Config.ARGB_8888)
        try {
          val result = Bitmap.createBitmap(rgba, crop.left, crop.top, crop.width(), crop.height())
          try {
            check(token == request) {"cancelled"}
            target.outputStream().use { check(result.compress(Bitmap.CompressFormat.PNG, 100, it)) {"save_failed"} }
            return mapOf("uri" to output.toString(), "width" to result.width, "height" to result.height)
          } finally {
            if (result !== rgba) result.recycle()
          }
        } finally {
          rgba.recycle()
        }
      }
    }finally{image.close();bitmap.recycle()}
  }
}


// MediaPipe Face Mesh oval, ordered around the face. Keep the same policy in SurpriseHeadModule.swift.
private data class HeadPoint(val x: Float, val y: Float)
private data class HeadMatte(val alpha: ByteArray, val bounds: Rect?)

private class SurpriseHeadShape private constructor(
  val left: Int, val top: Int, val width: Int, val height: Int,
  private val oval: List<HeadPoint>, private val chin: HeadPoint, private val nose: HeadPoint,
  private val leftEar: HeadPoint, private val rightEar: HeadPoint,
  private val faceWidth: Float, private val faceHeight: Float, private val profileStrength: Float,
  private val down: HeadPoint,
) {
  companion object {
    private val ovalIndices = intArrayOf(10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
      397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127,
      162, 21, 54, 103, 67, 109)

    fun create(points: List<HeadPoint>, width: Int, height: Int, allHair: Boolean = false): SurpriseHeadShape? {
      if (points.size <= 454 || !points[1].x.isFinite() || !points[1].y.isFinite()) return null
      val contour = ovalIndices.map { points[it] }
      val minX = contour.minOf { it.x }; val maxX = contour.maxOf { it.x }
      val minY = contour.minOf { it.y }; val maxY = contour.maxOf { it.y }
      if (!listOf(minX, maxX, minY, maxY).all { it.isFinite() }) return null
      val fw = maxX - minX
      val fh = maxY - minY
      if (fw <= width * 0.14f || fh <= height * 0.16f || minX <= width * 0.015f || maxX >= width * 0.985f) return null
      // Roll-invariant nose offset along the cheek baseline, not an Euler angle.
      // Frontal faces retain the exact existing crop and matte.
      val a = points[234]; val b = points[454]
      val dx = b.x - a.x; val dy = b.y - a.y
      val sideOffset = ((points[1].x - (a.x + b.x) * 0.5f) * dx +
        (points[1].y - (a.y + b.y) * 0.5f) * dy) / max(1f, dx * dx + dy * dy)
      val profileStrength = ((abs(sideOffset) - 0.18f) / 0.08f).coerceIn(0f, 1f)
      // Leave extra room behind a strongly turned head without widening frontal crops.
      val rearPadding = fw * 0.40f * ((abs(sideOffset) - 0.30f) / 0.25f).coerceIn(0f, 1f)
      val left = if(allHair) 0 else max(0, floor(minX - fw * 0.46f - if (sideOffset > 0) rearPadding else 0f).toInt())
      val top = if(allHair) 0 else max(0, floor(minY - fh * 0.74f).toInt())
      val right = if(allHair) width else min(width, ceil(maxX + fw * 0.46f + if (sideOffset < 0) rearPadding else 0f).toInt())
      val bottom = if(allHair) height else min(height, ceil(maxY + fh * 0.33f).toInt())
      fun relative(p: HeadPoint) = HeadPoint(p.x - left, p.y - top)
      val ax=points[152].x-points[10].x;val ay=points[152].y-points[10].y
      val length=max(1f,sqrt(ax*ax+ay*ay))
      val sides = listOf(relative(points[234]), relative(points[454])).sortedBy { it.x }
      return SurpriseHeadShape(left, top, right - left, bottom - top, contour.map(::relative),
        relative(points[152]), relative(points[1]), sides[0], sides[1], fw, fh, profileStrength,HeadPoint(ax/length,ay/length))
    }
  }

  fun clipsHair(maskWidth:Int,maskHeight:Int,hair:FloatBuffer,imageWidth:Int,imageHeight:Int):Boolean {
    if(maskWidth<=2||maskHeight<=2)return false
    var count=0
    for(y in 0 until maskHeight)for(x in 0 until maskWidth){
      val edge=(left>0&&x<2)||(left+width<imageWidth&&x>=maskWidth-2)||
        (top>0&&y<2)||(top+height<imageHeight&&y>=maskHeight-2)
      if(edge&&hair.get(y*maskWidth+x)>.7f){count++;if(count>=3)return true}
    }
    return false
  }

  fun matte(maskWidth: Int, maskHeight: Int, hair: FloatBuffer, body: FloatBuffer,
            skin: FloatBuffer, accessories: FloatBuffer): HeadMatte {
    if(max(width,height)>512){
      val scale=512f/max(width,height)
      fun p(v:HeadPoint)=HeadPoint(v.x*scale,v.y*scale)
      val grid=SurpriseHeadShape(0,0,ceil(width*scale).toInt(),ceil(height*scale).toInt(),oval.map(::p),
        p(chin),p(nose),p(leftEar),p(rightEar),faceWidth*scale,faceHeight*scale,profileStrength,down)
      val small=grid.matte(maskWidth,maskHeight,hair,body,skin,accessories)
      if(small.bounds==null)return HeadMatte(ByteArray(0),null)
      return expandedMatte(small.alpha,grid.width,grid.height)
    }
    // Bilinear sampling in the same pixel-center coordinates as the cropped input.
    val columns = Array(width) { MaskAxis(it, width, maskWidth) }
    val rows = Array(height) { MaskAxis(it, height, maskHeight) }
    var alpha = ByteArray(width * height)
    val protectedFace=ByteArray(width*height)
    for (y in 0 until height) {
      val py = y + 0.5f
      var faceLeft = Float.POSITIVE_INFINITY
      var faceRight = Float.NEGATIVE_INFINITY
      for (i in oval.indices) {
        val a = oval[i]
        val b = oval[(i + 1) % oval.size]
        if ((a.y > py) != (b.y > py)) {
          val crossing = a.x + (py - a.y) * (b.x - a.x) / (b.y - a.y)
          faceLeft = min(faceLeft, crossing)
          faceRight = max(faceRight, crossing)
        }
      }
      val row = rows[y]
      for (x in 0 until width) {
        val px = x + 0.5f
        val index = y * width + x
        val faceCoverage = clamp(min(px - faceLeft, faceRight - px) + 0.5f)
        protectedFace[index]=(faceCoverage*255).roundToInt().toByte()
        if (faceCoverage == 1f) {
          alpha[index] = 255.toByte()
          continue
        }

        val side = if (px < nose.x) leftEar else rightEar
        val outward = if (px < nose.x) -1f else 1f
        val earX = (px - side.x) * outward / faceWidth
        val earY = (py - side.y) / faceHeight
        val earDX = (earX - 0.035f) / 0.16f
        val earDY = (earY - 0.015f) / 0.18f
        val earDistance = earDX * earDX + earDY * earDY
        val earAllowance = clamp((1 - earDistance) * 4)
        val column = columns[x]
        // Round lower bundles in the tilted face coordinate system; retain top hair.
        val localX=(px-chin.x)*down.y-(py-chin.y)*down.x
        val localY=(px-chin.x)*down.x+(py-chin.y)*down.y
        val lateral=abs(localX)/faceWidth
        val hairEnd=faceHeight*(.02f-.20f*lateral*lateral-.35f*(lateral*lateral)*(lateral*lateral))
        val feather=max(1.5f,faceHeight*.012f)
        val hairAllowance=clamp((hairEnd-localY)/feather+.5f)
        var confidence = sample(hair, column, row, maskWidth)*hairAllowance
        val forehead = clamp((side.y + faceHeight * 0.06f - py) / (faceHeight * 0.09f)) *
          clamp((0.14f - earX) / 0.09f)
        // Keep visible nose/lips/beard assigned to the face class outside the
        // projected oval. Body-skin has a separate bounded jaw allowance.
        val profileDepth = clamp((faceHeight * 0.20f - localY) / (faceHeight * 0.07f))
        val beardHalfWidth=faceWidth*.65f
        val beardY=(localY/faceHeight+.35f)/.65f
        val beardX=localX/beardHalfWidth
        val beardAllowance=clamp((1-beardX*beardX-beardY*beardY)/.06f)
        val skinAllowance=max(earAllowance,max(forehead,profileStrength*profileDepth))*max(hairAllowance,beardAllowance)+
          beardAllowance*(1-max(earAllowance,max(forehead,profileStrength*profileDepth)))
        if (skinAllowance > 0) confidence += sample(skin, column, row, maskWidth) * skinAllowance
        // Admit a small semantic neck bridge only for turned faces.
        val bridgeX = localX / (faceWidth * .46f)
        val bridgeY = (localY / faceHeight + .18f) / .25f
        val jawBridge = profileStrength * clamp((1 - bridgeX * bridgeX - bridgeY * bridgeY) / .12f)
        confidence += sample(body, column, row, maskWidth) * max(earAllowance, jawBridge)
        if (py < min(leftEar.y, rightEar.y)) {
          confidence += sample(accessories, column, row, maskWidth)
        }
        val opacity = max(faceCoverage, clamp((confidence - 0.30f) / 0.50f))
        alpha[index] = (opacity * 255).roundToInt().toByte()
      }
    }

    val radius=(faceWidth*.025f).roundToInt().coerceIn(1,6)
    alpha=compactEdges(alpha,radius)
    for(i in alpha.indices)alpha[i]=max(alpha[i].toInt()and 255,protectedFace[i].toInt()and 255).toByte()

    // Discard disconnected background detections. The opaque face is the seed.
    // A profile nose can be outside the oval. Seed its guaranteed opaque interior.
    val centerY = ((nose.y + chin.y) * 0.5f).toInt()
    var centerLeft = Float.POSITIVE_INFINITY; var centerRight = Float.NEGATIVE_INFINITY
    for (i in oval.indices) {
      val a = oval[i]; val b = oval[(i + 1) % oval.size]
      if ((a.y > centerY + 0.5f) != (b.y > centerY + 0.5f)) {
        val crossing = a.x + (centerY + 0.5f - a.y) * (b.x - a.x) / (b.y - a.y)
        centerLeft = min(centerLeft, crossing); centerRight = max(centerRight, crossing)
      }
    }
    if (!centerLeft.isFinite() || !centerRight.isFinite()) return HeadMatte(alpha, null)
    val seedX = ((centerLeft + centerRight) * 0.5f).toInt()
    val seedY = centerY
    if (seedX !in 0 until width || seedY !in 0 until height) return HeadMatte(alpha, null)
    val seed = seedY * width + seedX
    if (alpha[seed] != 255.toByte()) return HeadMatte(alpha, null)
    val connected = BooleanArray(alpha.size)
    val queue = IntArray(alpha.size)
    connected[seed] = true
    queue[0] = seed
    var count = 1
    var next = 0
    var minX = width; var minY = height; var maxX = 0; var maxY = 0; var area = 0
    fun visit(index: Int) {
      if (!connected[index] && alpha[index] != 0.toByte()) {
        connected[index] = true
        queue[count++] = index
      }
    }
    while (next < count) {
      val index = queue[next++]
      val x = index % width
      val y = index / width
      if ((alpha[index].toInt() and 255) > 32) {
        minX = min(minX, x); maxX = max(maxX, x)
        minY = min(minY, y); maxY = max(maxY, y)
        area++
      }
      if (x > 0) visit(index - 1)
      if (x + 1 < width) visit(index + 1)
      if (y > 0) visit(index - width)
      if (y + 1 < height) visit(index + width)
    }
    if (area < (faceWidth * faceHeight * 0.34f).toInt() || maxX <= minX || maxY <= minY) return HeadMatte(alpha, null)
    for (i in alpha.indices) if (!connected[i]) alpha[i] = 0
    alpha=solidContour(alpha)
    minX=width;minY=height;maxX=0;maxY=0
    for(i in alpha.indices){
      alpha[i]=max(alpha[i].toInt()and 255,protectedFace[i].toInt()and 255).toByte()
      if((alpha[i].toInt()and 255)>32){val x=i%width;val y=i/width;minX=min(minX,x);maxX=max(maxX,x);minY=min(minY,y);maxY=max(maxY,y)}
    }
    return HeadMatte(alpha, Rect(max(0, minX - 4), max(0, minY - 4), min(width, maxX + 5), min(height, maxY + 5)))
  }

  // Exterior polygon only; holes in the semantic mask cannot punch out a face.
  private fun solidContour(source: ByteArray): ByteArray {
    val stride=width+1
    val edges=java.util.TreeMap<Int,java.util.ArrayDeque<Int>>()
    fun inside(x:Int,y:Int)=x>=0&&x<width&&y>=0&&y<height&&(source[y*width+x].toInt()and 255)>=128
    fun edge(a:Int,b:Int){edges.getOrPut(a){java.util.ArrayDeque()}.add(b)}
    for(y in 0 until height)for(x in 0 until width)if(inside(x,y)){
      val a=y*stride+x;val b=a+1;val c=b+stride;val d=a+stride
      if(!inside(x,y-1))edge(a,b);if(!inside(x+1,y))edge(b,c)
      if(!inside(x,y+1))edge(c,d);if(!inside(x-1,y))edge(d,a)
    }
    var best=listOf<HeadPoint>();var bestArea=0f
    while(edges.isNotEmpty()){
      val start=edges.firstKey();var key=start;val loop=mutableListOf<HeadPoint>();var area=0f
      do{
        loop.add(HeadPoint((key%stride).toFloat(),(key/stride).toFloat()))
        val targets=edges[key]?:break
        val next=targets.removeFirst();if(targets.isEmpty())edges.remove(key)
        area+=((key%stride)*(next/stride)-(next%stride)*(key/stride)).toFloat();key=next
      }while(key!=start)
      if(key==start&&area>bestArea){bestArea=area;best=loop}
    }
    if(best.size<3)return source
    val tolerance=max(.8f,faceWidth*.012f)
    fun simplify(points:List<HeadPoint>):List<HeadPoint>{
      if(points.size<=2)return points
      val a=points.first();val b=points.last();val dx=b.x-a.x;val dy=b.y-a.y
      val length=max(.0001f,dx*dx+dy*dy);var far=0f;var at=0
      for(i in 1 until points.size-1){
        val p=points[i];val t=(((p.x-a.x)*dx+(p.y-a.y)*dy)/length).coerceIn(0f,1f)
        val xx=p.x-a.x-t*dx;val yy=p.y-a.y-t*dy;val distance=xx*xx+yy*yy
        if(distance>far){far=distance;at=i}
      }
      if(far<=tolerance*tolerance)return listOf(a,b)
      return simplify(points.subList(0,at+1)).dropLast(1)+simplify(points.subList(at,points.size))
    }
    val split=best.size/2
    var polygon=simplify(best.subList(0,split+1)).dropLast(1)+simplify(best.subList(split,best.size)+best[0]).dropLast(1)
    repeat(2){
      val smooth=mutableListOf<HeadPoint>()
      for(i in polygon.indices){val a=polygon[i];val b=polygon[(i+1)%polygon.size]
        smooth.add(HeadPoint(a.x*.75f+b.x*.25f,a.y*.75f+b.y*.25f))
        smooth.add(HeadPoint(a.x*.25f+b.x*.75f,a.y*.25f+b.y*.75f))}
      polygon=smooth
    }
    val coverage=FloatArray(source.size)
    for(y in 0 until height)for(sub in 0 until 2){
      val yy=y+(sub+.5f)/2;val crossings=mutableListOf<Float>()
      for(i in polygon.indices){val a=polygon[i];val b=polygon[(i+1)%polygon.size]
        if((a.y>yy)!=(b.y>yy))crossings.add(a.x+(yy-a.y)*(b.x-a.x)/(b.y-a.y))}
      crossings.sort();var i=0
      while(i+1<crossings.size){
        val left=max(0f,crossings[i]);val right=min(width.toFloat(),crossings[i+1])
        if(right>left)for(x in floor(left).toInt() until ceil(right).toInt()){
          coverage[y*width+x]+=max(0f,min(right,(x+1).toFloat())-max(left,x.toFloat()))*.5f}
        i+=2
      }
    }
    return ByteArray(source.size){(min(1f,coverage[it])*255).roundToInt().toByte()}
  }

  // Sliding extrema preserve the old min/max result without radius-sized scans.
  private fun compactEdges(source:ByteArray,radius:Int):ByteArray {
    fun pass(input:ByteArray,horizontal:Boolean,dilate:Boolean):ByteArray {
      val result=ByteArray(input.size)
      val length=if(horizontal)width else height;val lines=if(horizontal)height else width
      val deque=IntArray(length)
      for(line in 0 until lines){
        fun index(at:Int)=if(horizontal)line*width+at else at*width+line
        var first=0;var last=0;var next=0
        for(at in 0 until length){
          val end=min(length-1,at+radius)
          while(next<=end){
            val value=input[index(next)].toInt()and 255
            while(last>first){val old=input[index(deque[last-1])].toInt()and 255
              if(if(dilate)old>value else old<value)break
              last--
            }
            deque[last++]=next++
          }
          while(first<last&&deque[first]<at-radius)first++
          result[index(at)]=input[index(deque[first])]
        }
      }
      return result
    }
    fun morph(input:ByteArray,dilate:Boolean)=pass(pass(input,true,dilate),false,dilate)
    return morph(morph(morph(morph(source,false),true),true),false)
  }

  private fun expandedMatte(small:ByteArray,w:Int,h:Int):HeadMatte {
    val columns=Array(width){MaskAxis(it,width,w)};val rows=Array(height){MaskAxis(it,height,h)}
    val alpha=ByteArray(width*height)
    var minX=width;var minY=height;var maxX=0;var maxY=0
    for(y in 0 until height){
      val py=y+.5f;val row=rows[y]
      var faceLeft=Float.POSITIVE_INFINITY;var faceRight=Float.NEGATIVE_INFINITY
      for(i in oval.indices){val a=oval[i];val b=oval[(i+1)%oval.size]
        if((a.y>py)!=(b.y>py)){val x=a.x+(py-a.y)*(b.x-a.x)/(b.y-a.y);faceLeft=min(faceLeft,x);faceRight=max(faceRight,x)}
      }
      for(x in 0 until width){val c=columns[x]
        val top=(small[row.low*w+c.low].toInt()and 255)*(1-c.weight)+(small[row.low*w+c.high].toInt()and 255)*c.weight
        val bottom=(small[row.high*w+c.low].toInt()and 255)*(1-c.weight)+(small[row.high*w+c.high].toInt()and 255)*c.weight
        val face=clamp(min(x+.5f-faceLeft,faceRight-x-.5f)+.5f)*255
        val value=max(face,top*(1-row.weight)+bottom*row.weight).roundToInt().coerceIn(0,255)
        alpha[y*width+x]=value.toByte()
        if(value>32){minX=min(minX,x);maxX=max(maxX,x);minY=min(minY,y);maxY=max(maxY,y)}
      }
    }
    if(maxX<=minX||maxY<=minY)return HeadMatte(alpha,null)
    return HeadMatte(alpha,Rect(max(0,minX-4),max(0,minY-4),min(width,maxX+5),min(height,maxY+5)))
  }

  private fun clamp(value: Float) = value.coerceIn(0f, 1f)

  private class MaskAxis(pixel: Int, size: Int, maskSize: Int) {
    private val coordinate = ((pixel + 0.5f) * maskSize / size - 0.5f).coerceIn(0f, (maskSize - 1).toFloat())
    val low = coordinate.toInt()
    val high = min(maskSize - 1, low + 1)
    val weight = coordinate - low
  }

  private fun sample(mask: FloatBuffer, x: MaskAxis, y: MaskAxis, stride: Int): Float {
    val top = mask.get(y.low * stride + x.low) * (1 - x.weight) + mask.get(y.low * stride + x.high) * x.weight
    val bottom = mask.get(y.high * stride + x.low) * (1 - x.weight) + mask.get(y.high * stride + x.high) * x.weight
    return top * (1 - y.weight) + bottom * y.weight
  }
}
