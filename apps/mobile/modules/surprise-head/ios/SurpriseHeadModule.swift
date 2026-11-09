import ExpoModulesCore
import MediaPipeTasksVision
import UIKit

public class SurpriseHeadModule: Module {
  private let worker = DispatchQueue(label: "burrow.surprise.head", qos: .userInitiated)
  private let gate = NSLock()
  private var current = ""
  // Accessed only on worker: warmup and capture cannot race model creation.
  private var detector: FaceLandmarker?
  private var segmenter: ImageSegmenter?
  private var primed=false
  private func prepareModels() throws {
    if detector != nil && segmenter != nil { return }
    let owner=Bundle(for:SurpriseHeadModule.self)
    guard let url=owner.url(forResource:"SurpriseHeadModels",withExtension:"bundle"), let bundle=Bundle(url:url),
      let face=bundle.path(forResource:"face_landmarker",ofType:"task"), let segment=bundle.path(forResource:"selfie_multiclass",ofType:"tflite") else {
      throw NSError(domain:"SurpriseHead",code:1,userInfo:[NSLocalizedDescriptionKey:"model_unavailable"])
    }
    let f=FaceLandmarkerOptions(); f.baseOptions.modelAssetPath=face; f.runningMode = .image; f.numFaces=2
    let m=ImageSegmenterOptions(); m.baseOptions.modelAssetPath=segment; m.runningMode = .image
    m.shouldOutputCategoryMask=false; m.shouldOutputConfidenceMasks=true
    if detector == nil { detector=try FaceLandmarker(options:f) }
    if segmenter == nil { segmenter=try ImageSegmenter(options:m) }
  }
  private func primeModels() throws {
    try prepareModels()
    guard !primed else{return}
    // Prime native inference on a tiny neutral image during camera idle time,
    // not on the shutter path. No camera frames or user photos are consumed.
    let format=UIGraphicsImageRendererFormat();format.scale=1;format.opaque=true
    let image=UIGraphicsImageRenderer(size:CGSize(width:128,height:128),format:format).image{ctx in
      UIColor.gray.setFill();ctx.fill(CGRect(x:0,y:0,width:128,height:128))
    }
    let mp=try MPImage(uiImage:image)
    _ = try detector?.detect(image:mp)
    _ = try segmenter?.segment(image:mp)
    primed=true
  }
  private func valid(_ token: String) -> Bool { gate.lock(); defer { gate.unlock() }; return current == token }
  public func definition() -> ModuleDefinition {
    Name("SurpriseHead")
    AsyncFunction("prepare") { (promise: Promise) in
      self.worker.async { do { try autoreleasepool {try self.primeModels()}; promise.resolve(true) }
        catch { promise.reject("head_prepare_failed",error.localizedDescription) } }
    }
    Function("release") { self.worker.async { self.detector=nil; self.segmenter=nil; self.primed=false } }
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
    OnDestroy { self.gate.lock(); self.current = ""; self.gate.unlock(); self.worker.async { self.detector=nil; self.segmenter=nil; self.primed=false } }
  }
  private func makeCutout(_ uri: String, _ destination: String, _ token: String) throws -> [String: Any] {
    func fail(_ reason: String) -> NSError { NSError(domain: "SurpriseHead", code: 1, userInfo: [NSLocalizedDescriptionKey: reason]) }
    guard let input=URL(string:uri), let output=URL(string:destination), input.isFileURL, output.isFileURL,
      input.standardizedFileURL.path.hasPrefix(NSHomeDirectory()+"/"), output.standardizedFileURL.path.hasPrefix(NSHomeDirectory()+"/Documents/burrow-surprise-drafts/"), valid(token),
      let source=UIImage(contentsOfFile:input.path) else { throw fail("invalid_photo") }
    let ratio=min(1,1024/max(source.size.width,source.size.height)), size=CGSize(width:floor(source.size.width*ratio),height:floor(source.size.height*ratio))
    let format=UIGraphicsImageRendererFormat(); format.scale=1; format.opaque=true
    let image=UIGraphicsImageRenderer(size:size,format:format).image { _ in source.draw(in:CGRect(origin:.zero,size:size)) }
    try prepareModels()
    guard let detector=detector, let segmenter=segmenter else { throw fail("model_unavailable") }
    let mp=try MPImage(uiImage:image)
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
    let rgba = UnsafeMutablePointer<UInt8>.allocate(capacity: w * h * 4)
    rgba.initialize(repeating: 0, count: w * h * 4)
    defer { rgba.deallocate() }
    guard let context = CGContext(data: rgba, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
      throw fail("memory_unavailable")
    }
    context.draw(head, in: CGRect(x: 0, y: 0, width: w, height: h))
    let matte = shape.matte(maskWidth: masks[0].width, maskHeight: masks[0].height,
                            hair: masks[1].float32Data, body: masks[2].float32Data,
                            skin: masks[3].float32Data, accessories: masks[5].float32Data)
    guard valid(token) else { throw fail("cancelled") }
    guard let bounds = matte.bounds else { throw fail("cutout_unclear") }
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
  private let down: HeadPoint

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
    let ax = points[152].x - points[10].x, ay = points[152].y - points[10].y
    let length = max(1, sqrt(ax * ax + ay * ay))
    down = HeadPoint(x: ax / length, y: ay / length)
    nose = relative(points[1])
    let sides = [relative(points[234]), relative(points[454])].sorted { $0.x < $1.x }
    leftEar = sides[0]
    rightEar = sides[1]
    faceWidth = fw
    faceHeight = fh
  }

  // Geometry stays in photo coordinates; only matte cleanup uses a bounded grid.
  private init(scaled source: SurpriseHeadShape, scale: Float) {
    func p(_ value: HeadPoint) -> HeadPoint { HeadPoint(x:value.x*scale,y:value.y*scale) }
    left=0; top=0; width=Int(ceil(Float(source.width)*scale)); height=Int(ceil(Float(source.height)*scale))
    oval=source.oval.map(p); chin=p(source.chin); nose=p(source.nose)
    leftEar=p(source.leftEar); rightEar=p(source.rightEar)
    faceWidth=source.faceWidth*scale; faceHeight=source.faceHeight*scale
    profileStrength=source.profileStrength; down=source.down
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
    if max(width,height)>512 {
      let scale=512/Float(max(width,height)), grid=SurpriseHeadShape(scaled:self,scale:scale)
      let small=grid.matte(maskWidth:maskWidth,maskHeight:maskHeight,hair:hair,body:body,skin:skin,accessories:accessories)
      guard small.bounds != nil else { return ([],nil) }
      return expandedMatte(small.alpha,grid.width,grid.height)
    }
    // Bilinear sampling in the same pixel-center coordinates as the cropped input.
    let columns = (0..<width).map { MaskAxis(pixel: $0, size: width, maskSize: maskWidth) }
    let rows = (0..<height).map { MaskAxis(pixel: $0, size: height, maskSize: maskHeight) }
    var alpha = [UInt8](repeating: 0, count: width * height)
    var protectedFace = [UInt8](repeating: 0, count: width * height)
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
        protectedFace[index] = UInt8((faceCoverage * 255).rounded())
        if faceCoverage == 1 {
          alpha[index] = 255
          continue
        }

        let side = px < nose.x ? leftEar : rightEar
        let outward: Float = px < nose.x ? -1 : 1
        let earX = (px - side.x) * outward / faceWidth
        let earY = (py - side.y) / faceHeight
        let earDX = (earX - 0.035) / 0.16, earDY = (earY - 0.015) / 0.18
        let earDistance = earDX * earDX + earDY * earDY
        let earAllowance = clamp((1 - earDistance) * 4)
        let column = columns[x]
        // Compact sticker policy uses the face's own tilted axis. Top hair is
        // untouched; lower bundles end in a soft rounded contour near the jaw.
        let localX = (px - chin.x) * down.y - (py - chin.y) * down.x
        let localY = (px - chin.x) * down.x + (py - chin.y) * down.y
        let lateral = abs(localX) / faceWidth
        let hairEnd = faceHeight * (0.02 - 0.20 * lateral * lateral - 0.35 * (lateral * lateral) * (lateral * lateral))
        let feather = max(1.5, faceHeight * 0.012)
        let hairAllowance = clamp((hairEnd - localY) / feather + 0.5)
        var confidence = sample(hair, column, row, maskWidth) * hairAllowance
        // The face mesh starts below the hairline. Let skin in the forehead join the hair mask.
        let forehead = clamp((side.y + faceHeight * 0.06 - py) / (faceHeight * 0.09)) *
          clamp((0.14 - earX) / 0.09)
        // Face-class pixels include the visible nose, lips and beard outside a
        // projected oval. Body-skin has a separate bounded jaw allowance.
        let profileDepth = clamp((faceHeight * 0.20 - localY) / (faceHeight * 0.07))
        // Semantic face (including beard) may extend below the mesh, but
        // body skin cannot. Long beards stop at 30% of face height, rounded.
        let beardHalfWidth = faceWidth * 0.65
        let beardY = (localY / faceHeight + 0.35) / 0.65
        let beardX = localX / beardHalfWidth
        let beardAllowance = clamp((1 - beardX * beardX - beardY * beardY) / 0.06)
        let skinAllowance = max(earAllowance, max(forehead, profileStrength * profileDepth)) * max(hairAllowance, beardAllowance)
          + beardAllowance * (1 - max(earAllowance, max(forehead, profileStrength * profileDepth)))
        if skinAllowance > 0 { confidence += sample(skin, column, row, maskWidth) * skinAllowance }
        // A finite, semantic-only jaw bridge closes profile notches without
        // admitting the neck column. Face pixels remain untouched.
        let bridgeX = localX / (faceWidth * 0.46)
        let bridgeY = (localY / faceHeight + 0.18) / 0.25
        let jawBridge = profileStrength * clamp((1 - bridgeX * bridgeX - bridgeY * bridgeY) / 0.12)
        confidence += sample(body, column, row, maskWidth) * max(earAllowance, jawBridge)
        if py < min(leftEar.y, rightEar.y) {
          confidence += sample(accessories, column, row, maskWidth)
        }
        let opacity = max(faceCoverage, clamp((confidence - 0.30) / 0.50))
        alpha[index] = UInt8((opacity * 255).rounded())
      }
    }

    // Remove thin connected flyaways, then round tiny gaps. The face remains
    // an immutable foreground seed; eyes, mouth and glasses cannot become holes.
    let radius = max(1, min(6, Int((faceWidth * 0.025).rounded())))
    alpha = compactEdges(alpha, radius: radius)
    for i in alpha.indices { alpha[i] = max(alpha[i], protectedFace[i]) }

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
    alpha = solidContour(alpha)
    minX=width; minY=height; maxX=0; maxY=0
    for i in alpha.indices {
      alpha[i]=max(alpha[i],protectedFace[i])
      if alpha[i]>32 { let x=i%width,y=i/width; minX=min(minX,x);maxX=max(maxX,x);minY=min(minY,y);maxY=max(maxY,y) }
    }
    let x = max(0, minX - 4), y = max(0, minY - 4)
    return (alpha, CGRect(x: x, y: y, width: min(width, maxX + 5) - x, height: min(height, maxY + 5) - y))
  }

  // Trace the component's exterior, simplify its pixel staircase, then round
  // polygon corners. Fill the exterior alone: semantic holes never cut the head.
  private func solidContour(_ source: [UInt8]) -> [UInt8] {
    let stride = width + 1
    var edges = [Int: [Int]]()
    func inside(_ x: Int, _ y: Int) -> Bool {
      x >= 0 && x < width && y >= 0 && y < height && source[y * width + x] >= 128
    }
    func edge(_ a: Int, _ b: Int) { edges[a, default: []].append(b) }
    for y in 0..<height { for x in 0..<width where inside(x,y) {
      let a=y*stride+x, b=a+1, c=b+stride, d=a+stride
      if !inside(x,y-1) { edge(a,b) }; if !inside(x+1,y) { edge(b,c) }
      if !inside(x,y+1) { edge(c,d) }; if !inside(x-1,y) { edge(d,a) }
    }}
    var best = [HeadPoint](), bestArea: Float = 0
    while let start = edges.keys.min() {
      var key=start, loop=[HeadPoint](), area: Float=0
      repeat {
        loop.append(HeadPoint(x:Float(key % stride),y:Float(key / stride)))
        guard var targets=edges[key], !targets.isEmpty else { break }
        let next=targets.removeFirst()
        if targets.isEmpty { edges.removeValue(forKey:key) } else { edges[key]=targets }
        area += Float((key % stride)*(next / stride)-(next % stride)*(key / stride))
        key=next
      } while key != start
      if key == start && area > bestArea { bestArea=area; best=loop }
    }
    guard best.count >= 3 else { return source }
    let tolerance=max(0.8,faceWidth*0.012)
    func simplify(_ points: [HeadPoint]) -> [HeadPoint] {
      guard points.count > 2 else { return points }
      let a=points[0], b=points[points.count-1], dx=b.x-a.x, dy=b.y-a.y
      let length=max(0.0001,dx*dx+dy*dy)
      var far:Float=0, at=0
      for i in 1..<(points.count-1) {
        let p=points[i], t=min(1,max(0,((p.x-a.x)*dx+(p.y-a.y)*dy)/length))
        let xx=p.x-a.x-t*dx, yy=p.y-a.y-t*dy, distance=xx*xx+yy*yy
        if distance > far { far=distance; at=i }
      }
      if far <= tolerance*tolerance { return [a,b] }
      return Array(simplify(Array(points[0...at])).dropLast()) + simplify(Array(points[at...]))
    }
    let split=best.count/2
    var polygon=Array(simplify(Array(best[0...split])).dropLast()) + Array(simplify(Array(best[split...])+[best[0]]).dropLast())
    for _ in 0..<2 {
      var smooth=[HeadPoint]()
      for i in polygon.indices {
        let a=polygon[i],b=polygon[(i+1)%polygon.count]
        smooth.append(HeadPoint(x:a.x * 0.75+b.x * 0.25,y:a.y * 0.75+b.y * 0.25))
        smooth.append(HeadPoint(x:a.x * 0.25+b.x * 0.75,y:a.y * 0.25+b.y * 0.75))
      }
      polygon=smooth
    }
    var coverage=[Float](repeating:0,count:source.count)
    for y in 0..<height { for sub in 0..<2 {
      let yy=Float(y)+(Float(sub)+0.5)/2
      var crossings=[Float]()
      for i in polygon.indices {
        let a=polygon[i],b=polygon[(i+1)%polygon.count]
        if (a.y > yy) != (b.y > yy) { crossings.append(a.x+(yy-a.y)*(b.x-a.x)/(b.y-a.y)) }
      }
      crossings.sort()
      var i=0
      while i+1 < crossings.count {
        let left=max(0,crossings[i]), right=min(Float(width),crossings[i+1])
        if right > left { for x in Int(floor(left))..<Int(ceil(right)) {
          coverage[y*width+x] += max(0,min(right,Float(x+1))-max(left,Float(x)))*0.5
        }}
        i+=2
      }
    }}
    return coverage.map{UInt8((min(1,$0)*255).rounded())}
  }

  // Sliding extrema are O(pixels), independent of the cleanup radius.
  private func compactEdges(_ source: [UInt8], radius: Int) -> [UInt8] {
    func pass(_ input: [UInt8], _ horizontal: Bool, _ dilate: Bool) -> [UInt8] {
      var result=[UInt8](repeating:0,count:input.count)
      let length=horizontal ? width : height, lines=horizontal ? height : width
      var deque=[Int](repeating:0,count:length)
      for line in 0..<lines {
        func index(_ at: Int) -> Int { horizontal ? line*width+at : at*width+line }
        var first=0,last=0,next=0
        for at in 0..<length {
          let end=min(length-1,at+radius)
          while next<=end {
            let value=input[index(next)]
            while last>first && (dilate ? input[index(deque[last-1])]<=value : input[index(deque[last-1])]>=value) {last-=1}
            deque[last]=next; last+=1; next+=1
          }
          while first<last && deque[first]<at-radius {first+=1}
          result[index(at)]=input[index(deque[first])]
        }
      }
      return result
    }
    func morph(_ input: [UInt8], _ dilate: Bool) -> [UInt8] { pass(pass(input,true,dilate),false,dilate) }
    return morph(morph(morph(morph(source,false),true),true),false)
  }

  private func expandedMatte(_ small: [UInt8], _ w: Int, _ h: Int) -> (alpha:[UInt8],bounds:CGRect?) {
    let columns=(0..<width).map{MaskAxis(pixel:$0,size:width,maskSize:w)}
    let rows=(0..<height).map{MaskAxis(pixel:$0,size:height,maskSize:h)}
    var alpha=[UInt8](repeating:0,count:width*height)
    var minX=width,minY=height,maxX=0,maxY=0
    for y in 0..<height {
      let py=Float(y)+0.5,row=rows[y]
      var faceLeft=Float.infinity,faceRight = -Float.infinity
      for i in oval.indices {
        let a=oval[i],b=oval[(i+1)%oval.count]
        if (a.y>py) != (b.y>py) {let x=a.x+(py-a.y)*(b.x-a.x)/(b.y-a.y);faceLeft=min(faceLeft,x);faceRight=max(faceRight,x)}
      }
      for x in 0..<width {
        let c=columns[x]
        let top=Float(small[row.low*w+c.low])*(1-c.weight)+Float(small[row.low*w+c.high])*c.weight
        let bottom=Float(small[row.high*w+c.low])*(1-c.weight)+Float(small[row.high*w+c.high])*c.weight
        let face=clamp(min(Float(x)+0.5-faceLeft,faceRight-Float(x)-0.5)+0.5)*255
        let value=UInt8(max(face,top*(1-row.weight)+bottom*row.weight).rounded())
        alpha[y*width+x]=value
        if value>32 {minX=min(minX,x);maxX=max(maxX,x);minY=min(minY,y);maxY=max(maxY,y)}
      }
    }
    guard maxX>minX,maxY>minY else{return(alpha,nil)}
    let x=max(0,minX-4),y=max(0,minY-4)
    return(alpha,CGRect(x:x,y:y,width:min(width,maxX+5)-x,height:min(height,maxY+5)-y))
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
