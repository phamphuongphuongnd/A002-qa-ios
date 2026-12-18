import AVFoundation
import CoreGraphics
import CoreVideo
import ExpoModulesCore
import Foundation
import ImageIO

/**
 * Timelapse (product.md §3.8): JPEG frames written by JS → silent H.264 MP4 with AVAssetWriter, no ffmpeg.
 * Same API as Android: start(dir, fps, longSide) → addFrame(path)… → finish(outPath, fps, longSide); with fps +
 * longSide each frame is encoded while recording (serial utility queue), so finish() only closes the file. If the
 * stream fails (the encoder is interrupted in the background, disk full…) finish() encodes the frame list in one go.
 * encode(paths, …) is the stateless form for frames found on disk after the app was killed. cancel() is a sync
 * Function so it is not queued behind a running encode. Frames that can't be decoded are skipped (counted).
 */
public class HennaTimelapseModule: Module {
  private var frames: [String] = []
  private let lock = NSLock()
  private var cancelRequested = false
  private var encoding = false
  private let queue = DispatchQueue(label: "henna-timelapse", qos: .userInitiated)

  /** Encoder fed while recording; all writer work on `queue` (serial). Flags guarded by `lock`. */
  final class Stream {
    let queue = DispatchQueue(label: "henna-timelapse-stream", qos: .utility)
    var writer: StreamWriter!
    let fps: Int
    let longSide: Int
    var aborted = false
    var failed: Error?
    var submitted = 0
    var done = 0
    var reportProgress = false
    init(partOut: String, fps: Int, longSide: Int, cancelRequested: @escaping () -> Bool) {
      self.fps = fps
      self.longSide = longSide
      // aborted is read without the lock here: a stale read only delays the stop by one frame.
      writer = StreamWriter(outPath: partOut, fps: fps, longSide: longSide) { [weak self] in
        guard let self = self else { return true }
        return self.aborted || cancelRequested()
      }
    }
  }

  private var stream: Stream?
  private var lastPct = -1

  private func progress(_ done: Int, _ total: Int) {
    guard total > 0 else { return }
    let pct = done * 100 / total
    if pct != lastPct {
      lastPct = pct
      sendEvent("onProgress", ["progress": Double(done) / Double(total), "frames": done, "total": total])
    }
  }

  private func abortStream(_ s: Stream) {
    lock.lock()
    s.aborted = true
    lock.unlock()
    s.queue.async { s.writer.abort() }
  }

  public func definition() -> ModuleDefinition {
    Name("HennaTimelapse")
    Events("onProgress")

    Function("start") { (dir: String, fps: Int?, longSide: Int?) throws in
      if self.isEncoding() { throw Exception(name: "Busy", description: "A timelapse is being encoded") }
      let path = Self.plainPath(dir)
      try FileManager.default.createDirectory(atPath: path, withIntermediateDirectories: true)
      self.lock.lock()
      self.frames.removeAll()
      self.cancelRequested = false
      let old = self.stream
      self.stream = nil
      self.lock.unlock()
      if let old = old { self.abortStream(old) }
      if let fps = fps, let longSide = longSide {
        let out = (path as NSString).appendingPathComponent("stream.mp4")
        let s = Stream(partOut: out, fps: min(60, max(1, fps)), longSide: min(3840, max(160, longSide))) { [weak self] in
          self?.isCancelled() ?? true
        }
        self.lock.lock()
        self.stream = s
        self.lock.unlock()
      }
    }

    Function("addFrame") { (jpegPath: String) -> Int in
      let p = Self.plainPath(jpegPath)
      self.lock.lock()
      self.frames.append(p)
      let n = self.frames.count
      let s = self.stream
      if let s = s { s.submitted += 1 }
      self.lock.unlock()
      if let s = s {
        s.queue.async {
          self.lock.lock()
          let skip = s.aborted || s.failed != nil
          self.lock.unlock()
          if !skip {
            do {
              _ = try s.writer.add(p)
            } catch {
              NSLog("HennaTimelapse: stream failed, finish() will encode all frames: \(error)")
              self.lock.lock()
              s.failed = error
              self.lock.unlock()
              s.writer.abort()
            }
          }
          self.lock.lock()
          s.done += 1
          let d = s.done
          let t = s.submitted
          let report = s.reportProgress
          self.lock.unlock()
          if report { self.progress(d, t) }
        }
      }
      return n
    }

    /** Frames already encoded by the live stream (diagnostics); -1 = no stream / failed. */
    Function("streamedFrames") { () -> Int in
      self.lock.lock()
      let s = self.stream
      let bad = s == nil || s!.failed != nil || s!.aborted
      self.lock.unlock()
      return bad ? -1 : s!.writer.written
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
      let s = self.stream
      self.stream = nil
      self.lock.unlock()
      if let s = s { self.abortStream(s) }
    }

    AsyncFunction("finish") { (outPath: String, fps: Int, longSide: Int, promise: Promise) in
      self.lock.lock()
      let list = self.frames
      let s = self.stream
      self.stream = nil
      let usable = s != nil && s!.failed == nil && !s!.aborted && s!.fps == min(60, max(1, fps))
        && s!.longSide == min(3840, max(160, longSide)) && s!.submitted == list.count && !list.isEmpty
      self.lock.unlock()
      if let s = s, usable {
        self.finishStream(s, list, outPath, fps, longSide, promise)
      } else {
        if let s = s { self.abortStream(s) }
        self.run(list, outPath, fps, longSide, promise)
      }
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

  /** Waits for the stream to catch up, closes it and moves the MP4; falls back to run() if the stream failed. */
  private func finishStream(_ s: Stream, _ list: [String], _ outPath: String, _ fps: Int, _ longSide: Int, _ promise: Promise) {
    lock.lock()
    if encoding {
      lock.unlock()
      abortStream(s)
      promise.reject("ERR_BUSY", "A timelapse is already being encoded")
      return
    }
    encoding = true
    cancelRequested = false
    lastPct = -1
    s.reportProgress = true
    let d0 = s.done
    lock.unlock()
    progress(d0, list.count)
    s.queue.async {
      var fallback = false
      do {
        if self.isCancelled() { throw EncodeError.cancelled }
        self.lock.lock()
        let failed = s.failed != nil
        self.lock.unlock()
        if failed {
          fallback = true
        } else {
          let r = try s.writer.finish()
          let outURL = URL(fileURLWithPath: Self.plainPath(outPath))
          try? FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
          try? FileManager.default.removeItem(at: outURL)
          try FileManager.default.moveItem(at: URL(fileURLWithPath: r.path), to: outURL)
          self.progress(list.count, list.count)
          promise.resolve([
            "path": outURL.path, "durationMs": r.durationMs, "frames": r.frames,
            "width": r.width, "height": r.height, "skipped": r.skipped, "timing": r.timing, "streamed": true,
          ])
        }
      } catch EncodeError.cancelled {
        s.writer.abort()
        promise.reject("ERR_CANCELLED", "Timelapse cancelled")
      } catch {
        NSLog("HennaTimelapse: stream finish failed, encoding all frames: \(error)")
        s.writer.abort()
        fallback = true
      }
      self.lock.lock()
      self.encoding = false
      if !fallback { self.cancelRequested = false }
      self.lock.unlock()
      if fallback { self.run(list, outPath, fps, longSide, promise) }
    }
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
        self.lastPct = -1
        let r = try Self.encode(
          frames: list,
          outPath: Self.plainPath(outPath),
          fps: min(60, max(1, fps)),
          longSide: min(3840, max(160, longSide)),
          isCancelled: { self.isCancelled() },
          onProgress: { done, total in self.progress(done, total) }
        )
        promise.resolve([
          "path": r.path, "durationMs": r.durationMs, "frames": r.frames,
          "width": r.width, "height": r.height, "skipped": r.skipped, "timing": r.timing, "streamed": false,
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
    /** Diagnostics (ms): decode, draw into the pixel buffer, wait for the encoder, finishWriting. */
    let timing: [String: Int]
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
    isCancelled: @escaping () -> Bool, onProgress: (Int, Int) -> Void
  ) throws -> EncodeResult {
    let w = StreamWriter(outPath: outPath, fps: fps, longSide: longSide, isCancelled: isCancelled)
    do {
      for (i, path) in frames.enumerated() {
        if isCancelled() { throw EncodeError.cancelled }
        _ = try w.add(path)
        onProgress(i + 1, frames.count)
      }
      return try w.finish()
    } catch {
      w.abort()
      throw error
    }
  }
}

/**
 * One MP4 written frame by frame (AVAssetWriter): add() per JPEG, finish() closes it, abort() drops it. The writer
 * opens on the first readable frame (its size decides the video size). One thread at a time. Writes
 * ".<name>.part.mp4" next to the output and moves it when finished.
 */
final class StreamWriter {
  typealias EncodeError = HennaTimelapseModule.EncodeError
  private let outURL: URL
  private let tmpURL: URL
  private let fps: Int
  private let longSide: Int
  private let isCancelled: () -> Bool
  private var writer: AVAssetWriter?
  private var input: AVAssetWriterInput?
  private var adaptor: AVAssetWriterInputPixelBufferAdaptor?
  private var w = 0
  private var h = 0
  private var closed = false
  private(set) var written = 0
  private(set) var skipped = 0
  private var loadNs: UInt64 = 0
  private var drawNs: UInt64 = 0
  private var waitNs: UInt64 = 0

  init(outPath: String, fps: Int, longSide: Int, isCancelled: @escaping () -> Bool) {
    outURL = URL(fileURLWithPath: outPath)
    tmpURL = outURL.deletingLastPathComponent().appendingPathComponent(".\(outURL.lastPathComponent).part.mp4")
    self.fps = fps
    self.longSide = longSide
    self.isCancelled = isCancelled
  }

  private func now() -> UInt64 { DispatchTime.now().uptimeNanoseconds }

  private func open(_ first: CGImage) throws {
    let k = min(1.0, Double(longSide) / Double(max(first.width, first.height)))
    w = HennaTimelapseModule.align16(Double(first.width) * k)
    h = HennaTimelapseModule.align16(Double(first.height) * k)
    try? FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
    try? FileManager.default.removeItem(at: tmpURL)
    let wr = try AVAssetWriter(outputURL: tmpURL, fileType: .mp4)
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
    let inp = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
    inp.expectsMediaDataInRealTime = false
    let ad = AVAssetWriterInputPixelBufferAdaptor(
      assetWriterInput: inp,
      sourcePixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: w,
        kCVPixelBufferHeightKey as String: h,
      ]
    )
    guard wr.canAdd(inp) else { throw EncodeError.writer("cannot add input") }
    wr.add(inp)
    guard wr.startWriting() else { throw EncodeError.writer(wr.error?.localizedDescription ?? "startWriting failed") }
    wr.startSession(atSourceTime: .zero)
    writer = wr
    input = inp
    adaptor = ad
  }

  /** Encodes one JPEG; false = skipped (unreadable). Throws when the writer failed (the stream is then dead). */
  func add(_ path: String) throws -> Bool {
    if closed { throw EncodeError.writer("stream closed") }
    if writer == nil {
      guard let first = HennaTimelapseModule.loadFrame(path, maxPixel: longSide) else {
        skipped += 1
        return false
      }
      try open(first)
    }
    guard let writer = writer, let input = input, let adaptor = adaptor else { throw EncodeError.writer("no writer") }
    let w = self.w
    let h = self.h
    let ok: Bool = autoreleasepool {
      let t0 = now()
      let loaded = HennaTimelapseModule.loadFrame(path, maxPixel: max(w, h))
      loadNs += now() - t0
      guard let img = loaded else { return false }
      let t1 = now()
      defer { drawNs += now() - t1 }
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
      let t2 = now()
      while !input.isReadyForMoreMediaData {
        if isCancelled() || writer.status == .failed { return false }
        Thread.sleep(forTimeInterval: 0.005)
      }
      waitNs += now() - t2
      return adaptor.append(pb, withPresentationTime: CMTime(value: CMTimeValue(written), timescale: CMTimeScale(fps)))
    }
    if isCancelled() { throw EncodeError.cancelled }
    if ok {
      written += 1
      return true
    }
    if writer.status == .failed { throw EncodeError.writer(writer.error?.localizedDescription ?? "append failed") }
    skipped += 1
    return false
  }

  /** Ends the stream and moves the MP4 to the output path. */
  func finish() throws -> HennaTimelapseModule.EncodeResult {
    if closed { throw EncodeError.writer("stream closed") }
    guard let writer = writer, let input = input, written > 0 else {
      abort()
      throw EncodeError.noFrames
    }
    closed = true
    input.markAsFinished()
    writer.endSession(atSourceTime: CMTime(value: CMTimeValue(written), timescale: CMTimeScale(fps)))
    let t3 = now()
    let done = DispatchSemaphore(value: 0)
    writer.finishWriting { done.signal() }
    done.wait()
    let finishNs = now() - t3
    guard writer.status == .completed else {
      try? FileManager.default.removeItem(at: tmpURL)
      throw EncodeError.writer(writer.error?.localizedDescription ?? "finishWriting failed")
    }
    try? FileManager.default.removeItem(at: outURL)
    try FileManager.default.moveItem(at: tmpURL, to: outURL)
    let ms = { (ns: UInt64) in Int(ns / 1_000_000) }
    // drawMs includes the encoder wait and append (the defer closes after them); waitMs is that wait alone.
    let timing = ["loadMs": ms(loadNs), "drawMs": ms(drawNs), "waitMs": ms(waitNs), "finishMs": ms(finishNs)]
    return HennaTimelapseModule.EncodeResult(
      path: outURL.path, durationMs: written * 1000 / fps, frames: written, width: w, height: h, skipped: skipped,
      timing: timing)
  }

  /** Drops the stream and its partial file. Safe to call twice. */
  func abort() {
    if closed { return }
    closed = true
    if let writer = writer, writer.status == .writing { writer.cancelWriting() }
    writer = nil
    try? FileManager.default.removeItem(at: tmpURL)
  }
}
