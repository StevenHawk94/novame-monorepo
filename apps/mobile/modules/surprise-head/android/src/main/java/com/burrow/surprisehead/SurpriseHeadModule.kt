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
  private val thread = lazy { HandlerThread("BurrowSurpriseHead").apply { start() } }
  private val worker = lazy { Handler(thread.value.looper) }
  override fun definition() = ModuleDefinition {
    Name("SurpriseHead")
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
    OnDestroy { token="";if(thread.isInitialized())thread.value.quitSafely() }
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
      val faceOptions=FaceLandmarker.FaceLandmarkerOptions.builder().setBaseOptions(BaseOptions.builder().setModelAssetPath("face_landmarker.task").build()).setRunningMode(RunningMode.IMAGE).setNumFaces(2).build()
      val detector=FaceLandmarker.createFromOptions(context,faceOptions)
      val faces=try{detector.detect(image).faceLandmarks()}finally{detector.close()}
      require(faces.size==1){if(faces.isEmpty())"no_face" else "multiple_faces"}
      check(token==request){"cancelled"}
      val points = faces[0].map { HeadPoint(it.x() * bitmap.width, it.y() * bitmap.height) }
      val shape = requireNotNull(SurpriseHeadShape.create(points, bitmap.width, bitmap.height)) {"move_closer_or_center"}
      val head = Bitmap.createBitmap(bitmap, shape.left, shape.top, shape.width, shape.height)
      try {
        // Closing an MPImage also recycles its bitmap, so copy the source pixels first.
        val pixels = IntArray(shape.width * shape.height)
        head.getPixels(pixels, 0, shape.width, 0, 0, shape.width, shape.height)
        val segmentOptions = ImageSegmenter.ImageSegmenterOptions.builder()
          .setBaseOptions(BaseOptions.builder().setModelAssetPath("selfie_multiclass.tflite").build())
          .setRunningMode(RunningMode.IMAGE).setOutputCategoryMask(false).setOutputConfidenceMasks(true).build()
        val segmenter = ImageSegmenter.createFromOptions(context, segmentOptions)
        val matte = try {
          val headImage = if (head === bitmap) image else BitmapImageBuilder(head).build()
          try {
            val masks = segmenter.segment(headImage).confidenceMasks().get()
            try {
              check(masks.size >= 6) {"cutout_unavailable"}
              check(token == request) {"cancelled"}
              val (hair, body, skin, accessories) = listOf(1, 2, 3, 5).map {
                ByteBufferExtractor.extract(masks[it]).order(ByteOrder.nativeOrder()).asFloatBuffer()
              }
              shape.matte(masks[0].width, masks[0].height, hair, body, skin, accessories)
            } finally {
              masks.forEach { it.close() }
            }
          } finally {
            if (headImage !== image) headImage.close()
          }
        } finally {
          segmenter.close()
        }
        check(token == request) {"cancelled"}
        val crop = requireNotNull(matte.bounds) {"cutout_unclear"}
        for (i in pixels.indices) {
          pixels[i] = (pixels[i] and 0xffffff) or ((matte.alpha[i].toInt() and 255) shl 24)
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
      } finally {
        if (head !== bitmap && !head.isRecycled) head.recycle()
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
  private val faceWidth: Float, private val faceHeight: Float,
) {
  companion object {
    private val ovalIndices = intArrayOf(10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
      397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127,
      162, 21, 54, 103, 67, 109)

    fun create(points: List<HeadPoint>, width: Int, height: Int): SurpriseHeadShape? {
      if (points.size <= 454 || !points[1].x.isFinite() || !points[1].y.isFinite()) return null
      val contour = ovalIndices.map { points[it] }
      val minX = contour.minOf { it.x }; val maxX = contour.maxOf { it.x }
      val minY = contour.minOf { it.y }; val maxY = contour.maxOf { it.y }
      if (!listOf(minX, maxX, minY, maxY).all { it.isFinite() }) return null
      val fw = maxX - minX
      val fh = maxY - minY
      if (fw <= width * 0.14f || fh <= height * 0.16f || minX <= width * 0.015f || maxX >= width * 0.985f) return null
      val left = max(0, floor(minX - fw * 0.46f).toInt())
      val top = max(0, floor(minY - fh * 0.74f).toInt())
      val right = min(width, ceil(maxX + fw * 0.46f).toInt())
      val bottom = min(height, ceil(maxY + fh * 0.33f).toInt())
      fun relative(p: HeadPoint) = HeadPoint(p.x - left, p.y - top)
      val sides = listOf(relative(points[234]), relative(points[454])).sortedBy { it.x }
      return SurpriseHeadShape(left, top, right - left, bottom - top, contour.map(::relative),
        relative(points[152]), relative(points[1]), sides[0], sides[1], fw, fh)
    }
  }

  fun matte(maskWidth: Int, maskHeight: Int, hair: FloatBuffer, body: FloatBuffer,
            skin: FloatBuffer, accessories: FloatBuffer): HeadMatte {
    // Bilinear sampling in the same pixel-center coordinates as the cropped input.
    val columns = Array(width) { MaskAxis(it, width, maskWidth) }
    val rows = Array(height) { MaskAxis(it, height, maskHeight) }
    val alpha = ByteArray(width * height)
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
        if (faceCoverage == 1f) {
          alpha[index] = 255.toByte()
          continue
        }

        val side = if (px < nose.x) leftEar else rightEar
        val outward = if (px < nose.x) -1f else 1f
        val earX = (px - side.x) * outward / faceWidth
        val earY = (py - side.y) / faceHeight
        val earDX = (earX - 0.07f) / 0.21f
        val earDY = (earY - 0.035f) / 0.29f
        val earDistance = earDX * earDX + earDY * earDY
        val earAllowance = clamp((1 - earDistance) * 4)
        val column = columns[x]
        val distanceFromChin = clamp(abs(px - chin.x) / (faceWidth * 0.52f))
        // Retain near-face strands and beard past the chin. Taper wider hair above the shoulder.
        val hairLimit = chin.y + faceHeight * (0.15f + 0.06f * distanceFromChin)
        val hairDepth = clamp((hairLimit - py) / (faceHeight * 0.065f))
        val nearCheek = clamp((0.12f - earX) / 0.09f)
        val shoulderTaper = clamp((py - side.y - faceHeight * 0.16f) / (faceHeight * 0.26f))
        val hairAllowance = hairDepth * (1 - shoulderTaper * (1 - nearCheek))
        var confidence = sample(hair, column, row, maskWidth) * hairAllowance
        // The face mesh starts below the hairline. Let skin in the forehead join the hair mask.
        val forehead = clamp((side.y + faceHeight * 0.06f - py) / (faceHeight * 0.09f)) *
          clamp((0.14f - earX) / 0.09f)
        val skinAllowance = max(earAllowance, forehead)
        if (skinAllowance > 0) confidence += sample(skin, column, row, maskWidth) * skinAllowance
        if (earAllowance > 0) confidence += sample(body, column, row, maskWidth) * earAllowance
        if (py < min(leftEar.y, rightEar.y)) {
          confidence += sample(accessories, column, row, maskWidth)
        }
        val opacity = max(faceCoverage, clamp((confidence - 0.18f) / 0.59f))
        alpha[index] = (opacity * 255).roundToInt().toByte()
      }
    }

    // Discard disconnected background detections. The opaque face is the seed.
    val seedX = nose.x.toInt()
    val seedY = nose.y.toInt()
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
    return HeadMatte(alpha, Rect(max(0, minX - 4), max(0, minY - 4), min(width, maxX + 5), min(height, maxY + 5)))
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
