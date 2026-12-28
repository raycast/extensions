import CoreGraphics

/// Finds the square corner marks of QR codes, so a code that Vision can't read is noticed and not silently skipped.
/// ponytail: fixed brightness cut-off and upright codes only. Use adaptive thresholding if pale or tilted codes slip through.
func qrCornerMarks(_ image: CGImage) -> [(center: CGPoint, module: Double)] {
  let scale = min(1, 2000 / Double(max(image.width, image.height)))
  let w = Int(Double(image.width) * scale)
  let h = Int(Double(image.height) * scale)
  guard w > 20, h > 20,
    let ctx = CGContext(
      data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(),
      bitmapInfo: CGImageAlphaInfo.none.rawValue)
  else { return [] }
  ctx.setFillColor(gray: 1, alpha: 1)
  ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
  ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
  guard let data = ctx.data else { return [] }
  let px = data.assumingMemoryBound(to: UInt8.self)
  func dark(_ x: Int, _ y: Int) -> Bool { px[y * w + x] < 110 }

  /// Dark, light, dark, light, dark in the ratio 1:1:3:1:1.
  func module(_ runs: ArraySlice<Int>) -> Double? {
    let r = Array(runs)
    let m = Double(r.reduce(0, +)) / 7
    guard m >= 2 else { return nil }
    let ok = zip(r, [1.0, 1, 3, 1, 1]).allSatisfy { abs(Double($0) - $1 * m) <= 0.5 * m * max(1, $1 / 2) }
    return ok ? m : nil
  }

  func verticalModule(_ x: Int, _ y: Int, _ expected: Double) -> Double? {
    let limit = Int(expected * 5)
    func walk(_ step: Int) -> [Int] {
      var runs = [0, 0, 0]
      var i = 0
      var yy = y
      while yy >= 0, yy < h, abs(yy - y) <= limit {
        if dark(x, yy) != (i % 2 == 0) {
          i += 1
          if i == 3 { break }
        }
        runs[i] += 1
        yy += step
      }
      return runs
    }
    let up = walk(-1)
    let down = walk(1)
    return module([up[2], up[1], up[0] + down[0] - 1, down[1], down[2]])
  }

  var marks: [(center: CGPoint, module: Double, hits: Int)] = []
  for y in 0..<h {
    var runs: [Int] = []
    var start = 0
    for x in 1...w where x == w || dark(x, y) != dark(x - 1, y) {
      runs.append(x - start)
      start = x
      // Only look when the run that just ended was dark.
      guard runs.count >= 5, dark(x - 1, y), let m = module(runs.suffix(5)) else { continue }
      let cx = x - runs.suffix(2).reduce(0, +) - runs[runs.count - 3] / 2
      guard let v = verticalModule(cx, y, m), abs(v - m) < 0.4 * m else { continue }
      if let i = marks.firstIndex(where: { hypot($0.center.x - Double(cx), $0.center.y - Double(y)) < 3 * m }) {
        let n = Double(marks[i].hits)
        marks[i].center.x = (marks[i].center.x * n + Double(cx)) / (n + 1)
        marks[i].center.y = (marks[i].center.y * n + Double(y)) / (n + 1)
        marks[i].hits += 1
      } else {
        marks.append((CGPoint(x: cx, y: y), m, 1))
      }
    }
  }
  /// The white ring between a mark's centre and its frame. Letters that pass the ratio test don't have one.
  func hasRing(_ c: CGPoint, _ m: Double) -> Bool {
    [(-2.0, -2.0), (2, -2), (-2, 2), (2, 2), (0, 2), (0, -2), (2, 0), (-2, 0)].allSatisfy { dx, dy in
      let x = Int(c.x + dx * m)
      let y = Int(c.y + dy * m)
      return x >= 0 && y >= 0 && x < w && y < h && !dark(x, y)
    }
  }
  // Back to 0...1 with the origin at the bottom left, as Vision uses.
  return marks.filter { Double($0.hits) >= 1.5 * $0.module && hasRing($0.center, $0.module) }.map {
    (CGPoint(x: $0.center.x / Double(w), y: 1 - $0.center.y / Double(h)), $0.module / Double(w))
  }
}

/// True when two or more corner marks of one size line up and none of the codes that were read covers them.
func hasUnreadableQR(_ image: CGImage, readable: [CGRect]) -> Bool {
  let aspect = Double(image.height) / Double(image.width)
  let loose = qrCornerMarks(image).filter { mark in
    !readable.contains { $0.insetBy(dx: -$0.width * 0.1, dy: -$0.height * 0.1).contains(mark.center) }
  }
  for (i, a) in loose.enumerated() {
    for b in loose.dropFirst(i + 1) where abs(a.module - b.module) < 0.25 * a.module {
      let dx = abs(a.center.x - b.center.x) / a.module
      let dy = abs(a.center.y - b.center.y) * aspect / a.module
      // Corner marks sit 14 to 170 modules apart, along one side of the code.
      if min(dx, dy) < 2, (12...175).contains(max(dx, dy)) { return true }
    }
  }
  return false
}
