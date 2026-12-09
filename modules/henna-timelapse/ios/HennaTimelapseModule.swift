import AVFoundation
import CoreGraphics
import CoreVideo
import ExpoModulesCore
import Foundation
import ImageIO

/**
 * Timelapse (product.md §3.8): JPEG frames written by JS → silent H.264 MP4 with AVAssetWriter, no ffmpeg.
 * Same API as Android: start(dir) → addFrame(path)… → finish(outPath, fps, longSide); encode(paths, …) is the
 * stateless form for frames found on disk after the app was killed. cancel() is a sync Function so it is not queued
 * behind a running encode. Frames that can't be decoded are skipped (counted).
 */
public class HennaTimelapseModule: Module {
  private var frames: [String] = []
  private let lock = NSLock()
  private var cancelRequested = false
  private var encoding = false
  private let queue = DispatchQueue(label: "henna-timelapse", qos: .userInitiated)

  public func definition() -> ModuleDefinition {
    Name("HennaTimelapse")
    Events("onProgress")

    Function("start") { (dir: String) throws in
      if self.isEncoding() { throw Exception(name: "Busy", description: "A timelapse is being encoded") }
      let path = Self.plainPath(dir)
      try FileManager.default.createDirectory(atPath: path, withIntermediateDirectories: true)
      self.lock.lock()
      self.frames.removeAll()
      self.cancelRequested = false
      self.lock.unlock()
    }

    Function("addFrame") { (jpegPath: String) -> Int in
      self.lock.lock()
      defer { self.lock.unlock() }
      self.frames.append(Self.plainPath(jpegPath))
      return self.frames.count
    }

    Function("frameCount") { () -> Int in
      self.lock.lock()
      defer { self.lock.unlock() }
      return self.frames.count
    }

    Function("isEncoding") { () -> Bool in
      return self.isEncoding()
    }

    Function("cancel") {
      self.lock.lock()
      self.cancelRequested = true
      self.lock.unlock()
    }

    Function("reset") {
      self.lock.lock()
      self.frames.removeAll()
      self.lock.unlock()
    }

    AsyncFunction("finish") { (outPath: String, fps: Int, longSide: Int, promise: Promise) in
      self.lock.lock()
      let list = self.frames
      self.lock.unlock()
      self.run(list, outPath, fps, longSide, promise)
    }

    AsyncFunction("encode") { (framePaths: [String], outPath: String, fps: Int, longSide: Int, promise: Promise) in
      self.run(framePaths.map { Self.plainPath($0) }, outPath, fps, longSide, promise)
    }

    /** Imported photo → upright JPEG, long side ≤ maxLongSide, decoded as a thumbnail (never full size, §3.9). */
    AsyncFunction("prepareImage") { (src: String, dst: String, maxLongSide: Int, quality: Int, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        do {
          promise.resolve(try Self.prepareImage(src: src, dst: dst, maxLongSide: min(8192, max(64, maxLongSide)), quality: quality))
        } catch {
          promise.reject("ERR_IMAGE", String(describing: error))
        }
      }
    }
  }

  private func isEncoding() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return encoding
  }

  private func isCancelled() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return cancelRequested
  }

  private func run(_ list: [String], _ outPath: String, _ fps: Int, _ longSide: Int, _ promise: Promise) {
    lock.lock()
    if encoding {
      lock.unlock()
      promise.reject("ERR_BUSY", "A timelapse is already being encoded")
      return
    }
    if list.isEmpty {
      lock.unlock()
      promise.reject("ERR_NO_FRAMES", "No frames to encode")
      return
    }
    encoding = true
    cancelRequested = false
    lock.unlock()

    queue.async {
      defer {
        self.lock.lock()
        self.encoding = false
        self.cancelRequested = false
        self.lock.unlock()
      }
      do {
        var lastPct = -1
        let r = try Self.encode(
          frames: list,
          outPath: Self.plainPath(outPath),
          fps: min(60, max(1, fps)),
          longSide: min(3840, max(160, longSide)),
          isCancelled: { self.isCancelled() },
          onProgress: { done, total in
            let pct = done * 100 / total
            if pct != lastPct {
              lastPct = pct
              self.sendEvent("onProgress", ["progress": Double(done) / Double(total), "frames": done, "total": total])
            }
          }
        )
        promise.resolve([
          "path": r.path, "durationMs": r.durationMs, "frames": r.frames,
          "width": r.width, "height": r.height, "skipped": r.skipped,
        ])
      } catch EncodeError.cancelled {
        promise.reject("ERR_CANCELLED", "Timelapse cancelled")
      } catch {
        promise.reject("ERR_ENCODE", String(describing: error))
      }
    }
  }

  enum EncodeError: Error {
    case cancelled
    case noFrames
    case writer(String)
  }

  struct EncodeResult {
    let path: String
    let durationMs: Int
    let frames: Int
    let width: Int
    let height: Int
    let skipped: Int
  }

  static func prepareImage(src: String, dst: String, maxLongSide: Int, quality: Int) throws -> [String: Any] {
    let url = URL(fileURLWithPath: plainPath(src))
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let w0 = props[kCGImagePropertyPixelWidth] as? Int, let h0 = props[kCGImagePropertyPixelHeight] as? Int
    else { throw EncodeError.writer("unreadable image") }
    let orientation = props[kCGImagePropertyOrientation] as? Int ?? 1
    let swapped = orientation >= 5 && orientation <= 8
    let opts: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: min(max(w0, h0), maxLongSide),
      kCGImageSourceShouldCacheImmediately: true,
    ]
    guard let img = CGImageSourceCreateThumbnailAtIndex(source, 0, opts as CFDictionary) else {
      throw EncodeError.writer("cannot decode image")
    }
    let outURL = URL(fileURLWithPath: plainPath(dst))
    try? FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
    guard let dest = CGImageDestinationCreateWithURL(outURL as CFURL, "public.jpeg" as CFString, 1, nil) else {
      throw EncodeError.writer("cannot write \(outURL.path)")
    }
    CGImageDestinationAddImage(dest, img, [kCGImageDestinationLossyCompressionQuality: Double(min(100, max(1, quality))) / 100.0] as CFDictionary)
    guard CGImageDestinationFinalize(dest) else { throw EncodeError.writer("cannot write jpeg") }
    return [
      "path": outURL.path, "width": img.width, "height": img.height,
      "sourceWidth": swapped ? h0 : w0, "sourceHeight": swapped ? w0 : h0,
    ]
  }

  static func plainPath(_ p: String) -> String {
    if p.hasPrefix("file://"), let url = URL(string: p) { return url.path }
    return p
  }

  /** Upright CGImage (EXIF applied), downscaled to about `maxPixel` on its long side. */
  static func loadFrame(_ path: String, maxPixel: Int) -> CGImage? {
    guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil) else { return nil }
    let opts: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: maxPixel,
      kCGImageSourceShouldCacheImmediately: true,
    ]
    return CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary)
  }

  static func align16(_ v: Double) -> Int {
    return max(16, Int((v / 16.0).rounded()) * 16)
  }

  static func encode(
    frames: [String], outPath: String, fps: Int, longSide: Int,
    isCancelled: () -> Bool, onProgress: (Int, Int) -> Void
  ) throws -> EncodeResult {
    var firstImage: CGImage?
    for p in frames {
      if let img = loadFrame(p, maxPixel: longSide) {
        firstImage = img
        break
      }
    }
    guard let first = firstImage else { throw EncodeError.noFrames }
    let k = min(1.0, Double(longSide) / Double(max(first.width, first.height)))
    let w = align16(Double(first.width) * k)
    let h = align16(Double(first.height) * k)

    let outURL = URL(fileURLWithPath: outPath)
    try? FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
    let tmpURL = outURL.deletingLastPathComponent().appendingPathComponent(".\(outURL.lastPathComponent).part.mp4")
    try? FileManager.default.removeItem(at: tmpURL)

    let writer = try AVAssetWriter(outputURL: tmpURL, fileType: .mp4)
    let settings: [String: Any] = [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: w,
      AVVideoHeightKey: h,
      AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: max(1_000_000, Int(Double(w * h * fps) * 0.12)),
        AVVideoMaxKeyFrameIntervalKey: fps,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
      ],
    ]
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
    input.expectsMediaDataInRealTime = false
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(
      assetWriterInput: input,
      sourcePixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: w,
        kCVPixelBufferHeightKey as String: h,
      ]
    )
    guard writer.canAdd(input) else { throw EncodeError.writer("cannot add input") }
    writer.add(input)
    guard writer.startWriting() else { throw EncodeError.writer(writer.error?.localizedDescription ?? "startWriting failed") }
    writer.startSession(atSourceTime: .zero)

    var written = 0
    var skipped = 0
    var failure: Error?
    for (i, path) in frames.enumerated() {
      if isCancelled() { failure = EncodeError.cancelled; break }
      let ok: Bool = autoreleasepool {
        guard let img = loadFrame(path, maxPixel: max(w, h)) else { return false }
        guard let pool = adaptor.pixelBufferPool else { return false }
        var pbOut: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pbOut)
        guard let pb = pbOut else { return false }
        CVPixelBufferLockBaseAddress(pb, [])
        defer { CVPixelBufferUnlockBaseAddress(pb, []) }
        guard let ctx = CGContext(
          data: CVPixelBufferGetBaseAddress(pb), width: w, height: h, bitsPerComponent: 8,
          bytesPerRow: CVPixelBufferGetBytesPerRow(pb), space: CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
        ) else { return false }
        ctx.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
        ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
        // Scale to cover, centred.
        let s = max(Double(w) / Double(img.width), Double(h) / Double(img.height))
        let dw = Double(img.width) * s
        let dh = Double(img.height) * s
        ctx.interpolationQuality = .high
        ctx.draw(img, in: CGRect(x: (Double(w) - dw) / 2, y: (Double(h) - dh) / 2, width: dw, height: dh))
        while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.005) }
        return adaptor.append(pb, withPresentationTime: CMTime(value: CMTimeValue(written), timescale: CMTimeScale(fps)))
      }
      if ok { written += 1 } else {
        if writer.status == .failed { failure = EncodeError.writer(writer.error?.localizedDescription ?? "append failed"); break }
        skipped += 1
      }
      onProgress(i + 1, frames.count)
    }

    if failure == nil && written == 0 { failure = EncodeError.noFrames }
    if let f = failure {
      writer.cancelWriting()
      try? FileManager.default.removeItem(at: tmpURL)
      throw f
    }

    input.markAsFinished()
    writer.endSession(atSourceTime: CMTime(value: CMTimeValue(written), timescale: CMTimeScale(fps)))
    let done = DispatchSemaphore(value: 0)
    writer.finishWriting { done.signal() }
    done.wait()
    guard writer.status == .completed else {
      try? FileManager.default.removeItem(at: tmpURL)
      throw EncodeError.writer(writer.error?.localizedDescription ?? "finishWriting failed")
    }
    try? FileManager.default.removeItem(at: outURL)
    try FileManager.default.moveItem(at: tmpURL, to: outURL)
    return EncodeResult(path: outURL.path, durationMs: written * 1000 / fps, frames: written, width: w, height: h, skipped: skipped)
  }
}
