// A 1.5 s H.264 MP4 (320x240, 30 fps, moving gradient) without a simulator: qa/record-clip.sh's fallback.
//   xcrun swift qa/make-clip.swift <out.mp4>
import AVFoundation
import CoreVideo
import Foundation

let out = URL(fileURLWithPath: CommandLine.arguments[1])
try? FileManager.default.removeItem(at: out)
let w = 320, h = 240, fps: Int32 = 30, frames = 45

let writer = try AVAssetWriter(outputURL: out, fileType: .mp4)
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: w,
  AVVideoHeightKey: h,
])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
  kCVPixelBufferWidthKey as String: w,
  kCVPixelBufferHeightKey as String: h,
])
writer.add(input)
guard writer.startWriting() else { fatalError("startWriting: \(String(describing: writer.error))") }
writer.startSession(atSourceTime: .zero)

for i in 0..<frames {
  while !input.isReadyForMoreMediaData { usleep(1000) }
  var made: CVPixelBuffer?
  guard let pool = adaptor.pixelBufferPool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made) == kCVReturnSuccess, let buf = made else {
    fatalError("pixel buffer")
  }
  CVPixelBufferLockBaseAddress(buf, [])
  let base = CVPixelBufferGetBaseAddress(buf)!.assumingMemoryBound(to: UInt8.self)
  let row = CVPixelBufferGetBytesPerRow(buf)
  for y in 0..<h {
    for x in 0..<w {
      let p = base + y * row + x * 4
      p[0] = UInt8((x + i * 6) & 255)  // B
      p[1] = UInt8((y + i * 3) & 255)  // G
      p[2] = 190                       // R
      p[3] = 255
    }
  }
  CVPixelBufferUnlockBaseAddress(buf, [])
  if !adaptor.append(buf, withPresentationTime: CMTime(value: CMTimeValue(i), timescale: fps)) {
    fatalError("append: \(String(describing: writer.error))")
  }
}
input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
guard writer.status == .completed else { fatalError("finishWriting: \(String(describing: writer.error))") }
print("synthesized \(frames) frames -> \(out.path)")
