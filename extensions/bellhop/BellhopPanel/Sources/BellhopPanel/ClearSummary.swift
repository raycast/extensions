import AppKit
import SwiftUI

/// SwiftPM executable used by the TypeScript panel bridge.
/// Standard input carries one frame or a pending/final pair. Only short
/// acknowledgements are written to stdout outside the offscreen renderer.
@main
enum ClearSummary {
  /// Keep all AppKit calls on the main actor. Only a blocking read waits off-thread.
  @MainActor
  static func main() {
    let streaming = CommandLine.arguments.dropFirst().first == "--live"
    let data =
      streaming ? Data((readLine() ?? "").utf8) : FileHandle.standardInput.readDataToEndOfFile()
    guard let initial = Summary.decode(data) else { exit(65) }
    if CommandLine.arguments.dropFirst().first != "--render",
      streaming != (initial.kind == .pending)
    {
      exit(65)
    }
    let app = NSApplication.shared
    // An accessory panel should never create a Dock icon or steal typing focus.
    app.setActivationPolicy(.accessory)
    if CommandLine.arguments.dropFirst().first == "--render" {
      render(initial)
      return
    }
    guard let screen = NSScreen.main else { exit(69) }
    let panel = ResultPanel(screen: screen)
    panel.show(initial)
    if streaming {
      DispatchQueue.global(qos: .userInitiated).async {
        let final = readLine().flatMap { Summary.decode(Data($0.utf8)) }
        DispatchQueue.main.async {
          guard let final, final.kind != .pending else { exit(65) }
          panel.show(final)
        }
      }
    }
    withExtendedLifetime(panel) { app.run() }
  }

  /// Render a static fixture at 1× or 2×. A flat preview surface substitutes for
  /// the live macOS material so no underlying desktop pixels enter test images.
  @MainActor
  private static func render(_ sample: Summary) {
    let renderer = ImageRenderer(content: SummaryCard(summary: sample, preview: true))
    // Force SDR for consistent previews on HDR displays.
    let scale: CGFloat = CommandLine.arguments.contains("--points") ? 1 : 2
    var preview: CGImage?
    renderer.render(rasterizationScale: scale) { size, draw in
      guard let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
        let bitmap = CGContext(
          data: nil, width: Int(ceil(size.width * scale)), height: Int(ceil(size.height * scale)),
          bitsPerComponent: 8, bytesPerRow: 0, space: colorSpace,
          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
      else { return }
      bitmap.scaleBy(x: scale, y: scale)
      draw(bitmap)
      preview = bitmap.makeImage()
    }
    guard let image = preview,
      let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
    else { exit(70) }
    FileHandle.standardOutput.write(png)
  }
}
