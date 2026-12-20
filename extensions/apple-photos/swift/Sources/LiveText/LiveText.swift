import Foundation
import ImageIO
import RaycastSwiftMacros
import Vision
import VisionKit

/// A failure the extension shows as it is: the tooling prints a thrown error's description.
struct LiveTextError: Error, CustomStringConvertible {
  let description: String
  init(_ message: String) { description = message }
}

/// The longest side a picture is read at: a Mac screenshot at full size, a 48 MP photo at a third of
/// it. Live Text reads at most 8,192 pixels a side, and decoding a smaller copy is faster.
let longestSide = 4096.0
/// A picture taller than this many times its width (a scrolled page) is read in pieces down it, or it
/// would be shrunk whole until its text is too small to read.
let tallAspect = 3.0
/// A tall picture's width, and the height of a piece of it, in widths: Live Text shrinks a bigger piece
/// until its lines are lost.
let tallWidth = 1536.0
let pieceHeight = 2
/// How long a read may take: the first on a Mac can take a minute while the text models load.
let patience = 120.0

/// The text in the picture at `path` as Live Text lays it out, the text Photos' Copy All copies: its
/// blocks in reading order, a blank line between them (a tall picture's pieces follow on a line each).
/// Empty when it has none.
@raycast func recognizeText(path: String) async throws -> String {
  giveUp(after: patience, saying: "Reading the text took more than two minutes.")
  guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
    let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
    let width = properties[kCGImagePropertyPixelWidth] as? Double,
    let height = properties[kCGImagePropertyPixelHeight] as? Double
  else { throw LiveTextError("The picture could not be read.") }
  let short = min(width, height)
  let long = max(width, height)
  if short < 8 { return "" }
  let orientation = properties[kCGImagePropertyOrientation] as? Int ?? 1
  let shownHeight = orientation >= 5 ? width : height
  let tall = shownHeight > short * tallAspect
  let scale = tall ? min(1, tallWidth / short) : min(1, longestSide / long)
  // A copy at that size, turned as the picture is shown.
  let options: [CFString: Any] = [
    kCGImageSourceCreateThumbnailFromImageAlways: true,
    kCGImageSourceCreateThumbnailWithTransform: true,
    kCGImageSourceThumbnailMaxPixelSize: Int((long * scale).rounded()),
    kCGImageSourceShouldCacheImmediately: true,
  ]
  guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
    throw LiveTextError("The picture could not be read.")
  }
  var texts: [String] = []
  for piece in tall ? pieces(of: image) : [image] {
    texts.append(try await transcript(of: piece))
  }
  return texts.filter { !$0.isEmpty }.joined(separator: "\n")
}

/// Ends the process with `message` after `seconds`, so a read that never finishes cannot hold the
/// extension's reads: the tooling shows what a failing process printed.
func giveUp(after seconds: Double, saying message: String) {
  DispatchQueue.global().asyncAfter(deadline: .now() + seconds) {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(EXIT_FAILURE)
  }
}

/// The text in `image` from Live Text, which runs in a system service whose text models stay loaded;
/// Vision's own order, a line each, on a Mac without it.
func transcript(of image: CGImage) async throws -> String {
  if ImageAnalyzer.isSupported {
    do {
      return try await ImageAnalyzer().analyze(image, orientation: .up, configuration: .init([.text])).transcript
    } catch {
      throw LiveTextError("Live Text couldn't read the text in this picture.")
    }
  }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  request.automaticallyDetectsLanguage = true
  do {
    try VNImageRequestHandler(cgImage: image, orientation: .up).perform([request])
  } catch {
    throw LiveTextError("Vision couldn't read the text in this picture.")
  }
  return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
}

/// A tall picture in pieces about `pieceHeight` widths tall, each cut at the quietest row of its last
/// quarter (between two lines of text), so no line is cut in two and none is read twice.
func pieces(of image: CGImage) -> [CGImage] {
  let width = image.width
  let height = image.height
  let target = max(width * pieceHeight, 512)
  guard height > target, let gray = grayPixels(of: image) else { return [image] }
  var cut: [CGImage] = []
  var top = 0
  while top < height {
    var bottom = height
    if height - top > target {
      bottom = top + target
      var quietest = Int.max
      for row in stride(from: top + target, through: top + target * 3 / 4, by: -1) {
        // How much a row changes from pixel to pixel: none between two lines of text.
        var change = 0
        let start = row * width
        for x in 1..<width { change += abs(Int(gray[start + x]) - Int(gray[start + x - 1])) }
        if change < quietest { (bottom, quietest) = (row, change) }
        if change == 0 { break }
      }
    }
    if let piece = image.cropping(to: CGRect(x: 0, y: top, width: width, height: bottom - top)) {
      cut.append(piece)
    }
    top = bottom
  }
  return cut
}

/// The picture's pixels in gray, row after row from the top.
func grayPixels(of image: CGImage) -> [UInt8]? {
  var pixels = [UInt8](repeating: 0, count: image.width * image.height)
  let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
    guard
      let context = CGContext(
        data: buffer.baseAddress, width: image.width, height: image.height, bitsPerComponent: 8,
        bytesPerRow: image.width, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
    else { return false }
    context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    return true
  }
  return drawn ? pixels : nil
}
