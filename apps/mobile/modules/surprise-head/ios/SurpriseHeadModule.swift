import ExpoModulesCore
import MediaPipeTasksVision
import UIKit

public class SurpriseHeadModule: Module {
  private let worker = DispatchQueue(label: "burrow.surprise.head", qos: .userInitiated)
  private let gate = NSLock()
  private var current = ""
  private func valid(_ token: String) -> Bool { gate.lock(); defer { gate.unlock() }; return current == token }
  public func definition() -> ModuleDefinition {
    Name("SurpriseHead")
    Function("cancel") { self.gate.lock(); self.current = ""; self.gate.unlock() }
    AsyncFunction("cutout") { (uri: String, destination: String, token: String, promise: Promise) in
      self.gate.lock(); self.current = token; self.gate.unlock()
      self.worker.async {
        do {
          let result = try autoreleasepool { try self.makeCutout(uri, destination, token) }
          if self.valid(token) { promise.resolve(result) } else { try? FileManager.default.removeItem(atPath: result["path"] as? String ?? ""); promise.reject("cancelled", "Photo preparation was cancelled") }
        } catch { promise.reject("head_cutout_failed", error.localizedDescription) }
      }
    }
    OnDestroy { self.gate.lock(); self.current = ""; self.gate.unlock() }
  }
  private func makeCutout(_ uri: String, _ destination: String, _ token: String) throws -> [String: Any] {
    func fail(_ reason: String) -> NSError { NSError(domain: "SurpriseHead", code: 1, userInfo: [NSLocalizedDescriptionKey: reason]) }
    guard let input=URL(string:uri), let output=URL(string:destination), input.isFileURL, output.isFileURL,
      input.standardizedFileURL.path.hasPrefix(NSHomeDirectory()+"/"), output.standardizedFileURL.path.hasPrefix(NSHomeDirectory()+"/Documents/burrow-surprise-drafts/"), valid(token),
      let source=UIImage(contentsOfFile:input.path) else { throw fail("invalid_photo") }
    let ratio=min(1,1024/max(source.size.width,source.size.height)), size=CGSize(width:floor(source.size.width*ratio),height:floor(source.size.height*ratio))
    let format=UIGraphicsImageRendererFormat(); format.scale=1; format.opaque=true
    let image=UIGraphicsImageRenderer(size:size,format:format).image { _ in source.draw(in:CGRect(origin:.zero,size:size)) }
    let owner=Bundle(for:SurpriseHeadModule.self)
    guard let bundleURL=owner.url(forResource:"SurpriseHeadModels",withExtension:"bundle"), let bundle=Bundle(url:bundleURL),
      let faceModel=bundle.path(forResource:"face_landmarker",ofType:"task"), let segmentModel=bundle.path(forResource:"selfie_multiclass",ofType:"tflite") else { throw fail("model_unavailable") }
    let faceOptions=FaceLandmarkerOptions(); faceOptions.baseOptions.modelAssetPath=faceModel; faceOptions.runningMode = .image; faceOptions.numFaces=2
    let detector=try FaceLandmarker(options:faceOptions), mp=try MPImage(uiImage:image)
    let detected=try detector.detect(image:mp)
    guard detected.faceLandmarks.count==1 else { throw fail(detected.faceLandmarks.isEmpty ? "no_face" : "multiple_faces") }
    guard valid(token) else { throw fail("cancelled") }
    let points = detected.faceLandmarks[0].map { HeadPoint(x: $0.x * Float(image.size.width), y: $0.y * Float(image.size.height)) }
    guard var shape = SurpriseHeadShape(points: points, width: Int(image.size.width), height: Int(image.size.height)) else {
      throw fail("move_closer_or_center")
    }
    guard var head = image.cgImage?.cropping(to: CGRect(x: shape.left, y: shape.top, width: shape.width, height: shape.height)) else {
      throw fail("cutout_unavailable")
    }
    let options = ImageSegmenterOptions()
    options.baseOptions.modelAssetPath = segmentModel
    options.runningMode = .image
    options.shouldOutputCategoryMask = false
    options.shouldOutputConfidenceMasks = true
    let segmenter = try ImageSegmenter(options: options)
    var result = try segmenter.segment(image: MPImage(uiImage: UIImage(cgImage: head)))
    guard valid(token) else { throw fail("cancelled") }
    guard var masks = result.confidenceMasks, masks.count >= 6 else { throw fail("cutout_unavailable") }
    // Only when confident hair meets our artificial ROI boundary, retry once
    // with the whole captured frame. Normal crops keep their existing detail.
    if shape.clipsHair(maskWidth:masks[1].width,maskHeight:masks[1].height,hair:masks[1].float32Data,
                       imageWidth:Int(image.size.width),imageHeight:Int(image.size.height)),
       let expanded = SurpriseHeadShape(points:points,width:Int(image.size.width),height:Int(image.size.height),allHair:true),
       let expandedHead = image.cgImage {
      guard valid(token) else { throw fail("cancelled") }
      shape = expanded; head = expandedHead
      result = try segmenter.segment(image:MPImage(uiImage:UIImage(cgImage:head)))
      guard let expandedMasks=result.confidenceMasks,expandedMasks.count>=6 else { throw fail("cutout_unavailable") }
      masks=expandedMasks
    }
    let w = shape.width, h = shape.height
    let matte = shape.matte(maskWidth: masks[0].width, maskHeight: masks[0].height,
                            hair: masks[1].float32Data, body: masks[2].float32Data,
                            skin: masks[3].float32Data, accessories: masks[5].float32Data)
    guard valid(token) else { throw fail("cancelled") }
    guard let bounds = matte.bounds else { throw fail("cutout_unclear") }
    let rgba = UnsafeMutablePointer<UInt8>.allocate(capacity: w * h * 4)
    rgba.initialize(repeating: 0, count: w * h * 4)
    defer { rgba.deallocate() }
    guard let context = CGContext(data: rgba, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
      throw fail("memory_unavailable")
    }
    context.draw(head, in: CGRect(x: 0, y: 0, width: w, height: h))
    for (index, opacity) in matte.alpha.enumerated() where opacity < 255 {
      let offset = index * 4
      for channel in 0..<3 { rgba[offset + channel] = UInt8((Int(rgba[offset + channel]) * Int(opacity) + 127) / 255) }
      rgba[offset + 3] = opacity
    }
    guard let full = context.makeImage(), let cut = full.cropping(to: bounds),
          let bytes = UIImage(cgImage: cut).pngData() else { throw fail("cutout_unavailable") }
    guard valid(token) else { throw fail("cancelled") }
    try bytes.write(to:output,options:.atomic)
    return ["uri":output.absoluteString,"path":output.path,"width":cut.width,"height":cut.height]
  }
}


// MediaPipe Face Mesh oval, ordered around the face. Keep the same policy in SurpriseHeadModule.kt.
private struct HeadPoint { let x: Float; let y: Float }

private struct SurpriseHeadShape {
  private static let oval = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
                             397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
                             172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
  let left: Int, top: Int, width: Int, height: Int
  private let oval: [HeadPoint]
  private let chin: HeadPoint, leftEar: HeadPoint, rightEar: HeadPoint, nose: HeadPoint
  private let faceWidth: Float, faceHeight: Float
  private let profileStrength: Float

  init?(points: [HeadPoint], width: Int, height: Int, allHair: Bool = false) {
    guard points.count > 454, points[1].x.isFinite, points[1].y.isFinite else { return nil }
    let contour = Self.oval.map { points[$0] }
    let xs = contour.map(\.x), ys = contour.map(\.y)
    guard let minX = xs.min(), let maxX = xs.max(), let minY = ys.min(), let maxY = ys.max(),
          [minX, maxX, minY, maxY].allSatisfy(\.isFinite) else { return nil }
    let fw = maxX - minX, fh = maxY - minY
    guard fw > Float(width) * 0.14, fh > Float(height) * 0.16,
          minX > Float(width) * 0.015, maxX < Float(width) * 0.985 else { return nil }
    // A roll-invariant yaw proxy: the nose's offset along the cheek baseline.
    // Frontal faces retain the exact existing matte; only turned faces gain skin support.
    let a = points[234], b = points[454]
    let dx = b.x - a.x, dy = b.y - a.y
    let sideOffset = ((points[1].x - (a.x + b.x) * 0.5) * dx +
      (points[1].y - (a.y + b.y) * 0.5) * dy) / max(1, dx * dx + dy * dy)
    profileStrength = min(1, max(0, (abs(sideOffset) - 0.18) / 0.08))
    // A turned face is narrower than its hair/back of head. Add only rear padding.
    let rearPadding = fw * 0.40 * min(1, max(0, (abs(sideOffset) - 0.30) / 0.25))
    let left = allHair ? 0 : max(0, Int(floor(minX - fw * 0.46 - (sideOffset > 0 ? rearPadding : 0))))
    let top = allHair ? 0 : max(0, Int(floor(minY - fh * 0.74)))
    let right = allHair ? width : min(width, Int(ceil(maxX + fw * 0.46 + (sideOffset < 0 ? rearPadding : 0))))
    let bottom = allHair ? height : min(height, Int(ceil(maxY + fh * 0.33)))
    let relative = { (p: HeadPoint) in HeadPoint(x: p.x - Float(left), y: p.y - Float(top)) }
    self.left = left
    self.top = top
    self.width = right - left
    self.height = bottom - top
    self.oval = contour.map(relative)
    chin = relative(points[152])
    nose = relative(points[1])
    let sides = [relative(points[234]), relative(points[454])].sorted { $0.x < $1.x }
    leftEar = sides[0]
    rightEar = sides[1]
    faceWidth = fw
    faceHeight = fh
  }

  func clipsHair(maskWidth:Int,maskHeight:Int,hair:UnsafePointer<Float>,imageWidth:Int,imageHeight:Int)->Bool {
    guard maskWidth>2,maskHeight>2 else {return false}
    var count=0
    for y in 0..<maskHeight { for x in 0..<maskWidth {
      let edge = (left > 0 && x < 2) || (left + width < imageWidth && x >= maskWidth - 2) ||
        (top > 0 && y < 2) || (top + height < imageHeight && y >= maskHeight - 2)
      if edge && hair[y*maskWidth+x]>0.7 {count+=1;if count>=3{return true}}
    }}
    return false
  }

  func matte(maskWidth: Int, maskHeight: Int, hair: UnsafePointer<Float>, body: UnsafePointer<Float>,
             skin: UnsafePointer<Float>, accessories: UnsafePointer<Float>) -> (alpha: [UInt8], bounds: CGRect?) {
    // Bilinear sampling in the same pixel-center coordinates as the cropped input.
    let columns = (0..<width).map { MaskAxis(pixel: $0, size: width, maskSize: maskWidth) }
    let rows = (0..<height).map { MaskAxis(pixel: $0, size: height, maskSize: maskHeight) }
    var alpha = [UInt8](repeating: 0, count: width * height)
    for y in 0..<height {
      let py = Float(y) + 0.5
      var faceLeft = Float.infinity, faceRight = -Float.infinity
      for i in oval.indices {
        let a = oval[i], b = oval[(i + 1) % oval.count]
        if (a.y > py) != (b.y > py) {
          let crossing = a.x + (py - a.y) * (b.x - a.x) / (b.y - a.y)
          faceLeft = min(faceLeft, crossing)
          faceRight = max(faceRight, crossing)
        }
      }
      let row = rows[y]
      for x in 0..<width {
        let px = Float(x) + 0.5
        let index = y * width + x
        let faceCoverage = clamp(min(px - faceLeft, faceRight - px) + 0.5)
        if faceCoverage == 1 {
          alpha[index] = 255
          continue
        }

        let side = px < nose.x ? leftEar : rightEar
        let outward: Float = px < nose.x ? -1 : 1
        let earX = (px - side.x) * outward / faceWidth
        let earY = (py - side.y) / faceHeight
        let earDX = (earX - 0.07) / 0.21, earDY = (earY - 0.035) / 0.29
        let earDistance = earDX * earDX + earDY * earDY
        let earAllowance = clamp((1 - earDistance) * 4)
        let column = columns[x]
        // Hair semantics are independent of neck/body skin. The former chin/
        // shoulder taper incorrectly erased real side hair and long strands.
        var confidence = sample(hair, column, row, maskWidth)
        // The face mesh starts below the hairline. Let skin in the forehead join the hair mask.
        let forehead = clamp((side.y + faceHeight * 0.06 - py) / (faceHeight * 0.09)) *
          clamp((0.14 - earX) / 0.09)
        // Face-class pixels include the visible nose, lips and beard outside a
        // projected oval. Body-skin is still admitted only at the original ears.
        let profileDepth = clamp((chin.y + faceHeight * 0.20 - py) / (faceHeight * 0.07))
        let skinAllowance = max(max(earAllowance, forehead), profileStrength * profileDepth)
        if skinAllowance > 0 { confidence += sample(skin, column, row, maskWidth) * skinAllowance }
        if earAllowance > 0 { confidence += sample(body, column, row, maskWidth) * earAllowance }
        if py < min(leftEar.y, rightEar.y) {
          confidence += sample(accessories, column, row, maskWidth)
        }
        let opacity = max(faceCoverage, clamp((confidence - 0.18) / 0.59))
        alpha[index] = UInt8((opacity * 255).rounded())
      }
    }

    // Discard disconnected background detections. The opaque face is the seed.
    // A turned nose may lie outside the oval. Seed the guaranteed opaque cheek
    // interior instead; a protruding nose must not invalidate an otherwise clear face.
    let centerY = Int((nose.y + chin.y) * 0.5)
    var centerLeft = Float.infinity, centerRight = -Float.infinity
    for i in oval.indices {
      let a = oval[i], b = oval[(i + 1) % oval.count]
      if (a.y > Float(centerY) + 0.5) != (b.y > Float(centerY) + 0.5) {
        let crossing = a.x + (Float(centerY) + 0.5 - a.y) * (b.x - a.x) / (b.y - a.y)
        centerLeft = min(centerLeft, crossing); centerRight = max(centerRight, crossing)
      }
    }
    guard centerLeft.isFinite, centerRight.isFinite else { return (alpha, nil) }
    let seedX = Int((centerLeft + centerRight) * 0.5), seedY = centerY
    guard (0..<width).contains(seedX), (0..<height).contains(seedY) else { return (alpha, nil) }
    let seed = seedY * width + seedX
    guard alpha[seed] == 255 else { return (alpha, nil) }
    var connected = [Bool](repeating: false, count: alpha.count)
    connected[seed] = true
    var queue = [seed], next = 0
    var minX = width, minY = height, maxX = 0, maxY = 0, area = 0
    func visit(_ index: Int) {
      if !connected[index] && alpha[index] > 0 {
        connected[index] = true
        queue.append(index)
      }
    }
    while next < queue.count {
      let index = queue[next]
      next += 1
      let x = index % width, y = index / width
      if alpha[index] > 32 {
        minX = min(minX, x); maxX = max(maxX, x)
        minY = min(minY, y); maxY = max(maxY, y)
        area += 1
      }
      if x > 0 { visit(index - 1) }
      if x + 1 < width { visit(index + 1) }
      if y > 0 { visit(index - width) }
      if y + 1 < height { visit(index + width) }
    }
    guard area >= Int(faceWidth * faceHeight * 0.34), maxX > minX, maxY > minY else { return (alpha, nil) }
    for i in alpha.indices where !connected[i] { alpha[i] = 0 }
    let x = max(0, minX - 4), y = max(0, minY - 4)
    return (alpha, CGRect(x: x, y: y, width: min(width, maxX + 5) - x, height: min(height, maxY + 5) - y))
  }

  private func clamp(_ value: Float) -> Float { min(1, max(0, value)) }

  private struct MaskAxis {
    let low: Int, high: Int, weight: Float
    init(pixel: Int, size: Int, maskSize: Int) {
      let coordinate = min(Float(maskSize - 1), max(0, (Float(pixel) + 0.5) * Float(maskSize) / Float(size) - 0.5))
      low = Int(coordinate)
      high = min(maskSize - 1, low + 1)
      weight = coordinate - Float(low)
    }
  }

  private func sample(_ mask: UnsafePointer<Float>, _ x: MaskAxis, _ y: MaskAxis, _ stride: Int) -> Float {
    let top = mask[y.low * stride + x.low] * (1 - x.weight) + mask[y.low * stride + x.high] * x.weight
    let bottom = mask[y.high * stride + x.low] * (1 - x.weight) + mask[y.high * stride + x.high] * x.weight
    return top * (1 - y.weight) + bottom * y.weight
  }
}
