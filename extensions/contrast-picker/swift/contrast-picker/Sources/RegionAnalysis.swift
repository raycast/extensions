import CoreGraphics
import Foundation
import ImageIO

/// One group of similar pixels (5 bits per channel), with its average color.
struct ColorBucket: Codable {
  let hex: String
  let count: Int
}

struct RegionHistogram: Codable {
  let width: Int
  let height: Int
  let total: Int
  let buckets: [ColorBucket]
}

/// Counts the colors of an image in sRGB. Returns the `limit` largest groups, largest first.
func colorHistogram(of image: CGImage, limit: Int = 48) -> RegionHistogram? {
  // Big captures are scaled down. Scaling mixes colors a little, but text stays visible.
  let maxSide = 1600
  let scale = min(1, Double(maxSide) / Double(max(image.width, image.height)))
  let width = max(1, Int(Double(image.width) * scale))
  let height = max(1, Int(Double(image.height) * scale))

  guard let space = CGColorSpace(name: CGColorSpace.sRGB),
    let context = CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
      space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
  else { return nil }
  context.interpolationQuality = .none
  context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
  guard let data = context.data else { return nil }
  let pixels = data.bindMemory(to: UInt8.self, capacity: width * height * 4)

  // Pass 1: count pixels per group (5 bits per channel).
  var counts = [Int](repeating: 0, count: 32768)
  var total = 0
  func key(_ o: Int) -> Int {
    (Int(pixels[o]) >> 3) << 10 | (Int(pixels[o + 1]) >> 3) << 5 | (Int(pixels[o + 2]) >> 3)
  }
  for i in 0..<(width * height) where pixels[i * 4 + 3] == 255 {
    counts[key(i * 4)] += 1
    total += 1
  }
  let top = counts.indices.filter { counts[$0] > 0 }.sorted { counts[$0] > counts[$1] }.prefix(limit)
  let topSet = Set(top)

  // Pass 2: the most common exact color in each large group. An average would mix in edge pixels.
  var exact: [Int: [Int: Int]] = [:]
  for i in 0..<(width * height) where pixels[i * 4 + 3] == 255 {
    let o = i * 4
    let k = key(o)
    guard topSet.contains(k) else { continue }
    let rgb = Int(pixels[o]) << 16 | Int(pixels[o + 1]) << 8 | Int(pixels[o + 2])
    exact[k, default: [:]][rgb, default: 0] += 1
  }

  let buckets = top.map { k -> ColorBucket in
    let rgb = exact[k]?.max { $0.value < $1.value }?.key ?? 0
    return ColorBucket(hex: String(format: "#%06x", rgb), count: counts[k])
  }
  return RegionHistogram(width: width, height: height, total: total, buckets: Array(buckets))
}

func histogramJSON(atPath path: String) -> String? {
  guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
    let histogram = colorHistogram(of: image),
    let data = try? JSONEncoder().encode(histogram)
  else { return nil }
  return String(data: data, encoding: .utf8)
}
