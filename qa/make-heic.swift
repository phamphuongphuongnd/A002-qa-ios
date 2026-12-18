// HEIC test photos from one of our own drawings: swift qa/make-heic.swift <drawing.png> <out folder>
//   heic-plain.heic     3000 × 4000, orientation 1
//   heic-rotated.heic   the same picture stored on its side (4000 × 3000) with EXIF orientation 6: must open upright
// The drawing lies on a "desk": a gradient, a shadow and a red bar along the TOP edge of the paper tells up from down.
import AppKit
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count == 3, let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: args[1]) as CFURL, nil),
  let art = CGImageSourceCreateImageAtIndex(src, 0, nil) else { print("usage: make-heic.swift <png> <folder>"); exit(2) }
let W = 3000, H = 4000
let space = CGColorSpace(name: CGColorSpace.sRGB)!

func picture(_ width: Int, _ height: Int, _ place: (CGContext) -> Void) -> CGImage {
  let c = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  c.interpolationQuality = .high
  place(c)
  let colors = [CGColor(red: 0.55, green: 0.42, blue: 0.30, alpha: 1), CGColor(red: 0.80, green: 0.70, blue: 0.58, alpha: 1)] as CFArray
  c.drawLinearGradient(CGGradient(colorsSpace: space, colors: colors, locations: [0, 1])!, start: .zero, end: CGPoint(x: W, y: H), options: [])
  let paper = CGRect(x: 300, y: 350, width: 2400, height: 3200)
  c.setShadow(offset: CGSize(width: 30, height: -40), blur: 90, color: CGColor(gray: 0, alpha: 0.45))
  c.setFillColor(CGColor(gray: 0.97, alpha: 1)); c.fill(paper)
  c.setShadow(offset: .zero, blur: 0, color: nil)
  c.draw(art, in: paper)
  c.setFillColor(CGColor(red: 0.86, green: 0.12, blue: 0.25, alpha: 1)); c.fill(CGRect(x: 300, y: 3550, width: 2400, height: 60))
  return c.makeImage()!
}

func save(_ image: CGImage, _ name: String, orientation: Int) {
  let url = URL(fileURLWithPath: args[2]).appendingPathComponent(name)
  guard let d = CGImageDestinationCreateWithURL(url as CFURL, UTType.heic.identifier as CFString, 1, nil) else { print("::warning::no HEIC encoder for \(name)"); exit(1) }
  let props: [CFString: Any] = [kCGImagePropertyOrientation: orientation, kCGImageDestinationLossyCompressionQuality: 0.85, kCGImagePropertyTIFFDictionary: [kCGImagePropertyTIFFOrientation: orientation]]
  CGImageDestinationAddImage(d, image, props as CFDictionary)
  guard CGImageDestinationFinalize(d) else { print("::warning::HEIC not written: \(name)"); exit(1) }
  print("\(name): \(image.width) x \(image.height), orientation \(orientation)")
}

try? FileManager.default.createDirectory(atPath: args[2], withIntermediateDirectories: true)
save(picture(W, H) { _ in }, "heic-plain.heic", orientation: 1)
// Orientation 6 = "turn it 90° clockwise to see it": so it is stored turned counterclockwise.
save(picture(H, W) { $0.translateBy(x: CGFloat(H), y: 0); $0.rotate(by: .pi / 2) }, "heic-rotated.heic", orientation: 6)
