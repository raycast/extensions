import CoreGraphics
import Foundation
import ImageIO
import PDFKit

struct Page: Sendable {
  let label: String
  let image: CGImage
  /// Size on paper in millimetres.
  let mm: CGSize
  /// True when the file doesn't say how big it prints.
  let assumedA4: Bool
  /// Lowest resolution of any sizeable picture on the page. Nil when there is none (pure vector PDF).
  let dpi: Double?
  /// Compared across the pages of a carousel.
  let size: CGSize
}

public enum LastLookError: LocalizedError {
  case unreadable(String)
  public var errorDescription: String? {
    switch self {
    case .unreadable(let name): "Couldn't read \(name). Last Look checks PNG, JPG, HEIC, TIFF and unlocked PDF files."
    }
  }
}

func loadPages(_ url: URL) async throws -> [Page] {
  let name = url.lastPathComponent
  return url.pathExtension.lowercased() == "pdf" ? try await pdfPages(url, name) : [try imagePage(url, name)]
}

private func imagePage(_ url: URL, _ name: String) throws -> Page {
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
    let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
    let w = props[kCGImagePropertyPixelWidth] as? Double, let h = props[kCGImagePropertyPixelHeight] as? Double,
    let image = CGImageSourceCreateThumbnailAtIndex(
      source, 0,
      [
        kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: min(max(w, h), 6000),
      ] as CFDictionary)
  else { throw LastLookError.unreadable(name) }

  let turned = (w > h) != (image.width > image.height)
  let px = turned ? CGSize(width: h, height: w) : CGSize(width: w, height: h)
  // 72 and 96 are what screen exports write by default, so they say nothing about print size.
  let tagged = (props[kCGImagePropertyDPIWidth] as? Double).flatMap { $0 > 96 ? $0 : nil }
  let dpi = tagged ?? max(max(px.width, px.height) / (297 / 25.4), min(px.width, px.height) / (210 / 25.4))
  return Page(
    label: name, image: image, mm: CGSize(width: px.width / dpi * 25.4, height: px.height / dpi * 25.4),
    assumedA4: tagged == nil, dpi: dpi, size: px)
}

private func pdfPages(_ url: URL, _ name: String) async throws -> [Page] {
  guard let doc = PDFDocument(url: url), !doc.isLocked, doc.pageCount > 0 else { throw LastLookError.unreadable(name) }
  let count = doc.pageCount
  // Detailed artwork can take seconds a page to draw, so draw several at once.
  return try await withThrowingTaskGroup(of: (Int, Page).self) { group in
    var pages = [Page?](repeating: nil, count: count)
    for i in 0..<count {
      if i >= 6, let (done, page) = try await group.next() { pages[done] = page }
      group.addTask { (i, try pdfPage(url, name, i, of: count)) }
    }
    for try await (i, page) in group { pages[i] = page }
    return pages.compactMap { $0 }
  }
}

/// Opens its own copy of the document, because PDFKit pages can't be shared between threads.
private func pdfPage(_ url: URL, _ name: String, _ i: Int, of count: Int) throws -> Page {
  guard let doc = PDFDocument(url: url), let page = doc.page(at: i) else { throw LastLookError.unreadable(name) }
  // The trim box is the finished page. It equals the full page when the file has no bleed.
  let box = page.bounds(for: .trimBox)
  let size = page.rotation % 180 == 0 ? box.size : CGSize(width: box.height, height: box.width)
  let scale = min(200 / 72, 4000 / max(size.width, size.height))
  guard
    let ctx = CGContext(
      data: nil, width: max(1, Int(size.width * scale)), height: max(1, Int(size.height * scale)),
      bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
  else { throw LastLookError.unreadable(name) }
  ctx.setFillColor(.white)
  ctx.fill(CGRect(x: 0, y: 0, width: ctx.width, height: ctx.height))
  ctx.scaleBy(x: scale, y: scale)
  page.draw(with: .trimBox, to: ctx)
  guard let image = ctx.makeImage() else { throw LastLookError.unreadable(name) }
  return Page(
    label: count == 1 ? name : "\(name), page \(i + 1)", image: image,
    mm: CGSize(width: size.width / 72 * 25.4, height: size.height / 72 * 25.4),
    assumedA4: false, dpi: page.pageRef.flatMap(lowestImageDPI), size: size)
}

// MARK: - Resolution of pictures placed in a PDF

private final class PlacedImages {
  var ctm = CGAffineTransform.identity
  var stack: [CGAffineTransform] = []
  var lowest: Double?
  var depth = 0
}

private func lowestImageDPI(_ page: CGPDFPage) -> Double? {
  let state = PlacedImages()
  scan(CGPDFContentStreamCreateWithPage(page), state)
  return state.lowest
}

private func scan(_ stream: CGPDFContentStreamRef, _ state: PlacedImages) {
  guard let table = CGPDFOperatorTableCreate() else { return }
  CGPDFOperatorTableSetCallback(table, "q") { _, info in
    let s = Unmanaged<PlacedImages>.fromOpaque(info!).takeUnretainedValue()
    s.stack.append(s.ctm)
  }
  CGPDFOperatorTableSetCallback(table, "Q") { _, info in
    let s = Unmanaged<PlacedImages>.fromOpaque(info!).takeUnretainedValue()
    if let last = s.stack.popLast() { s.ctm = last }
  }
  CGPDFOperatorTableSetCallback(table, "cm") { scanner, info in
    let s = Unmanaged<PlacedImages>.fromOpaque(info!).takeUnretainedValue()
    var v = [CGPDFReal](repeating: 0, count: 6)
    for i in (0..<6).reversed() { guard CGPDFScannerPopNumber(scanner, &v[i]) else { return } }
    s.ctm = CGAffineTransform(a: v[0], b: v[1], c: v[2], d: v[3], tx: v[4], ty: v[5]).concatenating(s.ctm)
  }
  CGPDFOperatorTableSetCallback(table, "Do") { scanner, info in
    let s = Unmanaged<PlacedImages>.fromOpaque(info!).takeUnretainedValue()
    let content = CGPDFScannerGetContentStream(scanner)
    var name: UnsafePointer<CChar>?
    var stream: CGPDFStreamRef?
    var kind: UnsafePointer<CChar>?
    guard CGPDFScannerPopName(scanner, &name), let name,
      let object = CGPDFContentStreamGetResource(content, "XObject", name),
      CGPDFObjectGetValue(object, .stream, &stream), let stream, let dict = CGPDFStreamGetDictionary(stream),
      CGPDFDictionaryGetName(dict, "Subtype", &kind), let kind
    else { return }

    if strcmp(kind, "Image") == 0 {
      var w: CGPDFInteger = 0
      var h: CGPDFInteger = 0
      guard CGPDFDictionaryGetInteger(dict, "Width", &w), CGPDFDictionaryGetInteger(dict, "Height", &h) else { return }
      let inchesWide = hypot(s.ctm.a, s.ctm.b) / 72
      let inchesHigh = hypot(s.ctm.c, s.ctm.d) / 72
      // Pictures under an inch are icons and textures, where softness doesn't show.
      guard min(inchesWide, inchesHigh) >= 1 else { return }
      let dpi = min(Double(w) / inchesWide, Double(h) / inchesHigh)
      s.lowest = min(s.lowest ?? dpi, dpi)
    } else if strcmp(kind, "Form") == 0, s.depth < 10 {
      let saved = (s.ctm, s.stack)
      var array: CGPDFArrayRef?
      if CGPDFDictionaryGetArray(dict, "Matrix", &array), let array {
        var v = [CGPDFReal](repeating: 0, count: 6)
        for i in 0..<6 { CGPDFArrayGetNumber(array, i, &v[i]) }
        s.ctm = CGAffineTransform(a: v[0], b: v[1], c: v[2], d: v[3], tx: v[4], ty: v[5]).concatenating(s.ctm)
      }
      var resources: CGPDFDictionaryRef?
      CGPDFDictionaryGetDictionary(dict, "Resources", &resources)
      s.depth += 1
      scan(CGPDFContentStreamCreateWithStream(stream, resources ?? dict, content), s)
      s.depth -= 1
      (s.ctm, s.stack) = saved
    }
  }
  let scanner = CGPDFScannerCreate(stream, table, Unmanaged.passUnretained(state).toOpaque())
  CGPDFScannerScan(scanner)
}
