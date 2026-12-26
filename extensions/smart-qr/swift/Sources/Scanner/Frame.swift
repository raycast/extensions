import Cocoa

// A fixed header followed by opaque sRGB pixels (RGBA). No screenshots persist after capture.
func encodeFrame(_ image: CGImage, x: CGFloat = -1, y: CGFloat = -1) throws -> Data {
  let factor = min(1, 6000 / CGFloat(max(image.width, image.height)))
  let w = max(1, Int(CGFloat(image.width) * factor))
  let h = max(1, Int(CGFloat(image.height) * factor))
  guard
    let canvas = CGContext(
      data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
      space: CGColorSpace(name: CGColorSpace.sRGB)!,
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
    ), let data = canvas.data
  else { throw CocoaError(.fileWriteUnknown) }
  let rect = CGRect(x: 0, y: 0, width: w, height: h)
  canvas.setFillColor(gray: 1, alpha: 1)
  canvas.fill(rect)
  canvas.draw(image, in: rect)
  let header = [Int32(w), Int32(h), Int32(x * factor), Int32(y * factor)]
  var frame = header.withUnsafeBytes { Data($0) }
  frame.append(data.assumingMemoryBound(to: UInt8.self), count: w * h * 4)
  return frame
}
