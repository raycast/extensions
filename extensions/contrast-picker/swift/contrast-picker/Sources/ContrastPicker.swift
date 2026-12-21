import AppKit
import RaycastSwiftMacros

/// Opens the native macOS eyedropper and returns the picked color as an sRGB hex string (`#rrggbb`).
/// Returns `nil` when the user cancels with Escape.
@raycast func pickColor() async -> String? {
  let sampler = NSColorSampler()
  guard let color = await sampler.sample()?.usingColorSpace(.sRGB) else { return nil }

  func channel(_ value: CGFloat) -> Int {
    Int((min(max(value, 0), 1) * 255).rounded())
  }

  return String(
    format: "#%02x%02x%02x",
    channel(color.redComponent),
    channel(color.greenComponent),
    channel(color.blueComponent)
  )
}

/// Lets the user drag a box on the screen (the macOS screenshot tool) and returns the color
/// histogram of that box as JSON. Returns `nil` when the user cancels with Escape.
@raycast func captureRegion() async -> String? {
  let path = NSTemporaryDirectory() + "contrast-region-\(UUID().uuidString).png"
  defer { try? FileManager.default.removeItem(atPath: path) }

  let process = Process()
  process.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
  // -i: interactive, -s: drag a box only, -x: no sound.
  process.arguments = ["-i", "-s", "-x", path]
  let finished: Bool = await withCheckedContinuation { continuation in
    process.terminationHandler = { _ in continuation.resume(returning: true) }
    do { try process.run() } catch { continuation.resume(returning: false) }
  }
  guard finished, FileManager.default.fileExists(atPath: path) else { return nil }
  return histogramJSON(atPath: path)
}
