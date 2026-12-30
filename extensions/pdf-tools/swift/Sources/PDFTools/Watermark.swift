import AppKit
import Foundation
import PDFKit
import RaycastSwiftMacros

@raycast
func watermark(filePath: String, text: String, transparency: Double, rotation: Int, fontSize: Int? = nil) async throws {
  let pdfURL = URL(fileURLWithPath: filePath)
  let pdfDocument = PDFDocument(url: pdfURL)!
  let watermarkedDocument = PDFDocument()

  let finalFontSize = fontSize ?? 72
  let attributes: [NSAttributedString.Key: Any] = [
    .font: NSFont.boldSystemFont(ofSize: CGFloat(finalFontSize)),
    .foregroundColor: NSColor.black.withAlphaComponent(transparency)
  ]
  let lines = text.components(separatedBy: "\n").map { line in
    NSAttributedString(string: line, attributes: attributes)
  }
  let lineHeight = NSAttributedString(string: " ", attributes: attributes).size().height
  let blockHeight = lineHeight * CGFloat(lines.count)

  for pageIndex in 0 ..< pdfDocument.pageCount {
    guard let page = pdfDocument.page(at: pageIndex) else { continue }

    let pageBounds = page.bounds(for: .mediaBox)

    // Create an image representation of the page
    let image = NSImage(size: pageBounds.size)
    image.lockFocus()

    if let context = NSGraphicsContext.current?.cgContext {
      // Draw the original page content
      page.draw(with: .mediaBox, to: context)

      // Center and rotate the text block so both lines share the same rotation.
      context.saveGState()
      context.translateBy(x: pageBounds.width / 2, y: pageBounds.height / 2)
      context.rotate(by: CGFloat(rotation) * .pi / 180)

      for (index, line) in lines.enumerated() {
        let x = -line.size().width / 2
        let y = blockHeight / 2 - CGFloat(index + 1) * lineHeight
        line.draw(at: NSPoint(x: x, y: y))
      }

      context.restoreGState()
    }

    image.unlockFocus()

    // Create a new PDFPage from the image
    if let watermarkedPage = PDFPage(image: image) {
      watermarkedDocument.insert(watermarkedPage, at: watermarkedDocument.pageCount)
    }
  }

  let originalFileName = pdfURL.deletingPathExtension().lastPathComponent
  let newFileName = "\(originalFileName) [watermarked].pdf"
  let newFileURL = pdfURL.deletingLastPathComponent().appendingPathComponent(newFileName)

  // Save the watermarked PDF file
  guard watermarkedDocument.write(to: newFileURL) else {
    throw "Failed to save watermarked PDF file"
  }
}
