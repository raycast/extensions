import Cocoa
import RaycastSwiftMacros

@raycast
func capture(mode: String, directory: String) throws -> String {
  let folder = URL(fileURLWithPath: directory, isDirectory: true)
  let output = folder.appendingPathComponent("frame")
  if mode == "clipboard" {
    guard let image = NSImage(pasteboard: .general)?.cgImage(forProposedRect: nil, context: nil, hints: nil)
    else { return "No image on the clipboard" }
    try encodeFrame(image).write(to: output)
    return "ok"
  }
  let url = folder.appendingPathComponent("scan.png")
  defer { try? FileManager.default.removeItem(at: url) }
  let mouse = NSEvent.mouseLocation
  let screen = NSScreen.screens.first { $0.frame.contains(mouse) } ?? NSScreen.screens[0]
  let task = Process()
  task.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
  task.arguments =
    ["-x"]
    + (mode == "area"
      ? ["-i", "-s"] : ["-D", String((NSScreen.screens.firstIndex(of: screen) ?? 0) + 1)]) + [
      url.path
    ]
  try task.run()
  task.waitUntilExit()
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
        let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
    if mode == "area" && CGPreflightScreenCaptureAccess() { return "" }
    return "Allow screen recording for Raycast in System Settings"
  }
  if mode == "screen" {
    let frame = screen.frame
    let x = (mouse.x - frame.minX) * CGFloat(image.width) / frame.width
    let y = (frame.maxY - mouse.y) * CGFloat(image.height) / frame.height
    try encodeFrame(image, x: x, y: y).write(to: output)
  } else {
    try encodeFrame(image).write(to: output)
  }
  return "ok"
}

@raycast
func chooseResult(labels: [String]) -> Int {
  let app = NSApplication.shared
  app.setActivationPolicy(.accessory)
  let alert = NSAlert()
  alert.messageText = "\(labels.count) QR Codes Found"
  alert.informativeText = "Choose a result to copy."
  let menu = NSPopUpButton(frame: NSRect(x: 0, y: 0, width: 390, height: 28))
  for (i, s) in labels.enumerated() {
    menu.addItem(
      withTitle: "\(i+1). " + String(s.prefix(90)).replacingOccurrences(of: "\n", with: " "))
  }
  alert.accessoryView = menu
  alert.addButton(withTitle: "Copy")
  alert.addButton(withTitle: "Cancel")
  app.activate(ignoringOtherApps: true)
  guard alert.runModal() == .alertFirstButtonReturn else { return -1 }
  return menu.indexOfSelectedItem
}
