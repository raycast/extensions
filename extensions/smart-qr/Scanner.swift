import Cocoa

// A fixed header followed by opaque sRGB pixels (RGBA). No screenshots persist after capture.
func send(_ image: CGImage, x: CGFloat = -1, y: CGFloat = -1) {
  let factor = min(1, 6000 / CGFloat(max(image.width, image.height)))
  let w = max(1, Int(CGFloat(image.width) * factor))
  let h = max(1, Int(CGFloat(image.height) * factor))
  guard
    let canvas = CGContext(
      data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
      space: CGColorSpace(name: CGColorSpace.sRGB)!,
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
    ), let data = canvas.data
  else { exit(2) }
  let rect = CGRect(x: 0, y: 0, width: w, height: h)
  canvas.setFillColor(gray: 1, alpha: 1)
  canvas.fill(rect)
  canvas.draw(image, in: rect)
  let header = [Int32(w), Int32(h), Int32(x * factor), Int32(y * factor)]
  header.withUnsafeBytes { FileHandle.standardOutput.write(Data($0)) }
  FileHandle.standardOutput.write(Data(bytes: data, count: w * h * 4))
}
func load(_ url: URL) -> CGImage? {
  guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
  return CGImageSourceCreateImageAtIndex(src, 0, nil)
}
func capture(_ mode: String) throws {
  let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  try FileManager.default.createDirectory(
    at: folder, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
  defer { try? FileManager.default.removeItem(at: folder) }
  let url = folder.appendingPathComponent("scan.png")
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
  guard let image = load(url) else {
    if mode == "area" && CGPreflightScreenCaptureAccess() { return }
    print("無法截圖，請檢查 Raycast 的螢幕錄製權限")
    return
  }
  if mode == "screen" {
    let frame = screen.frame
    let x = (mouse.x - frame.minX) * CGFloat(image.width) / frame.width
    let y = (frame.maxY - mouse.y) * CGFloat(image.height) / frame.height
    send(image, x: x, y: y)
  } else {
    send(image)
  }
}
let mode = CommandLine.arguments.dropFirst().first ?? "screen"
switch mode {
case "copy":
  let results = try JSONDecoder().decode(
    [String].self, from: FileHandle.standardInput.readDataToEndOfFile())
  copyResult(results)
case "clipboard":
  guard
    let img = NSImage(pasteboard: .general)?.cgImage(forProposedRect: nil, context: nil, hints: nil)
  else {
    print("剪貼簿裡沒有圖片")
    exit(0)
  }
  send(img)
case "test":
  guard let img = load(URL(fileURLWithPath: CommandLine.arguments[2])) else { exit(2) }
  send(img)

case "area", "screen":
  do { try capture(mode) } catch {
    print("無法啟動截圖工具")
    exit(1)
  }
default: exit(2)
}
func copiedMessage(_ value: String) -> String {
  let line = value.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
  let scheme = line.prefix(20).lowercased()
  if scheme.hasPrefix("wifi:") { return "已複製 Wi-Fi 設定" }
  if scheme.hasPrefix("otpauth:") || scheme.hasPrefix("otpauth-migration:") {
    return "已複製驗證器設定"
  }
  guard !line.isEmpty else { return "已複製空白文字" }
  let preview = line.prefix(40)
  return "已複製 " + preview + (preview.endIndex == line.endIndex ? "" : "…")
}

func copyResult(_ results: [String]) {
  guard var value = results.first else {
    print("找不到 QR Code，試試框選並保留四周白邊")
    exit(0)
  }
  if results.count > 1 {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    let alert = NSAlert()
    alert.messageText = "找到 \(results.count) 個 QR Code"
    alert.informativeText = "選擇要複製的內容"
    let menu = NSPopUpButton(frame: NSRect(x: 0, y: 0, width: 390, height: 28))
    for (i, s) in results.enumerated() {
      menu.addItem(
        withTitle: "\(i+1). " + String(s.prefix(90)).replacingOccurrences(of: "\n", with: " "))
    }
    alert.accessoryView = menu
    alert.addButton(withTitle: "複製")
    alert.addButton(withTitle: "取消")
    app.activate(ignoringOtherApps: true)
    guard alert.runModal() == .alertFirstButtonReturn else { exit(0) }
    value = results[menu.indexOfSelectedItem]
  }
  NSPasteboard.general.clearContents()
  print(NSPasteboard.general.setString(value, forType: .string) ? copiedMessage(value) : "無法寫入剪貼簿")
}
