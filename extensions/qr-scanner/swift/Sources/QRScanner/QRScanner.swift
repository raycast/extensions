import AppKit
import CoreGraphics
import Foundation
import RaycastSwiftMacros
import Vision

func detect(_ handler: VNImageRequestHandler) throws -> [String] {
  let request = VNDetectBarcodesRequest()
  request.symbologies = [.qr]
  try handler.perform([request])
  let topToBottom = (request.results ?? []).sorted {
    ($0.boundingBox.minY, -$0.boundingBox.minX) > ($1.boundingBox.minY, -$1.boundingBox.minX)
  }
  var seen = Set<String>()
  return topToBottom.compactMap(\.payloadStringValue).filter { seen.insert($0).inserted }
}

@raycast func decode(path: String) throws -> [String] {
  try detect(VNImageRequestHandler(url: URL(fileURLWithPath: path)))
}

@raycast func decodeClipboard() throws -> [String]? {
  guard let image = NSImage(pasteboard: NSPasteboard.general),
    let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil)
  else { return nil }
  return try detect(VNImageRequestHandler(cgImage: cgImage))
}

@raycast func hasScreenAccess() -> Bool {
  CGPreflightScreenCaptureAccess()
}

@raycast func appFor(url: String) -> String? {
  URL(string: url).flatMap { NSWorkspace.shared.urlForApplication(toOpen: $0)?.path }
}
