import AppKit
import ApplicationServices

func attr(_ e: AXUIElement, _ k: String) -> Any? {
    var v: CFTypeRef?
    return AXUIElementCopyAttributeValue(e, k as CFString, &v) == .success ? v : nil
}
func str(_ e: AXUIElement, _ k: String) -> String { attr(e,k) as? String ?? "" }
func children(_ e: AXUIElement) -> [AXUIElement] { attr(e,"AXChildren") as? [AXUIElement] ?? [] }
func tree(_ e: AXUIElement, _ depth: Int = 0) -> [AXUIElement] {
    guard depth < 15 else { return [e] }
    return [e] + children(e).flatMap { tree($0, depth+1) }
}
func press(_ e: AXUIElement) -> Bool { AXUIElementPerformAction(e, kAXPressAction as CFString) == .success }
func selected(_ e: AXUIElement) -> Bool { (attr(e,"AXValue") as? NSNumber)?.boolValue == true }
func label(_ e: AXUIElement) -> String {
    ["AXTitle","AXDescription","AXHelp","AXIdentifier"].map { str(e,$0) }.joined(separator:" ")
}
enum NoiseError: Error, LocalizedError {
    case message(String)
    var errorDescription: String? { if case .message(let s) = self { return s }; return nil }
}
// Listening-mode labels in every language Control Center ships, plus labels from older macOS.
let listeningModeLabels: [String: Set<String>] = {
    var labels: [String: Set<String>] = ["Off": ["off", "끔", "끄기", "オフ"],
                                         "Noise Cancellation": ["noise cancellation", "노이즈 캔슬링", "ノイズキャンセリング"]]
    let path = "/System/Library/CoreServices/ControlCenter.app/Contents/Resources/ListeningMode.loctable"
    for case let table as [String: Any] in NSDictionary(contentsOfFile: path)?.allValues ?? [] {
        for key in labels.keys {
            let value = table[key]
            if let text = value as? String ?? ((value as? [String: Any])?["NSStringDeviceSpecificRuleType"] as? [String: String])?["other"] {
                labels[key]?.insert(text.lowercased())
            }
        }
    }
    return labels
}()
/// Index of the row showing `key`'s label: an exact match, else the only row containing one.
func listeningModeRow(_ key: String, _ rows: [[String]]) -> Int? {
    let labels = listeningModeLabels[key] ?? []
    let texts = rows.map { $0.map { $0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() } }
    if let exact = texts.firstIndex(where: { !labels.isDisjoint(with: $0) }) { return exact }
    let partial = texts.indices.filter { i in texts[i].contains { t in labels.contains { t.contains($0) } } }
    return partial.count == 1 ? partial[0] : nil
}
func toggleNoise() throws -> String {
    guard AXIsProcessTrusted() else { throw NoiseError.message("Allow Accessibility for this app (or Raycast) in System Settings → Privacy & Security.") }
    guard let cc = NSRunningApplication.runningApplications(withBundleIdentifier:"com.apple.controlcenter").first else { throw NoiseError.message("Control Center not running.") }
    let app = AXUIElementCreateApplication(cc.processIdentifier)
    // macOS 27 hosts menu extras in MenuBarAgent; the panel still belongs to Control Center.
    let hosts = (NSRunningApplication.runningApplications(withBundleIdentifier:"com.apple.MenuBarAgent").map { AXUIElementCreateApplication($0.processIdentifier) }) + [app]
    let bars = hosts.flatMap { host in ["AXExtrasMenuBar", "AXMenuBar"].compactMap { key -> AXUIElement? in
        guard let value = attr(host, key), CFGetTypeID(value as CFTypeRef) == AXUIElementGetTypeID() else { return nil }
        return (value as! AXUIElement)
    } }
    guard let sound = (bars.flatMap { tree($0) } + hosts.flatMap { tree($0) }).first(where: {
        str($0,"AXIdentifier") == "com.apple.menuextra.sound"
    }) else { throw NoiseError.message("Sound menu unavailable. Enable Sound in System Settings → Menu Bar.") }
    func content() -> [AXUIElement] { tree(app) + (attr(app,"AXWindows") as? [AXUIElement] ?? []).flatMap { tree($0) } }
    func waitFor<T>(_ timeout: TimeInterval, _ read: () -> T?) -> T? {
        let deadline = Date().addingTimeInterval(timeout)
        repeat {
            if let result = read() { return result }
            Thread.sleep(forTimeInterval: 0.10)
        } while Date() < deadline
        return nil
    }
    func findDevice() -> AXUIElement? {
        content().first {
            str($0,"AXRole") == "AXDisclosureTriangle" &&
            str($0,"AXIdentifier").hasPrefix("sound-device-") &&
            label($0).localizedCaseInsensitiveContains("AirPods")
        }
    }
    // An earlier invocation may have left the menu open. Do not toggle it blindly.
    if findDevice() == nil {
        guard press(sound) else { throw NoiseError.message("Could not open Sound menu.") }
    }
    guard let device = waitFor(3.0, { findDevice() }) else {
        throw NoiseError.message("No AirPods found in Sound menu. Connect AirPods and ensure their name includes AirPods.")
    }
    let deviceID = str(device,"AXIdentifier")
    defer { if findDevice() != nil { _ = press(sound) } }
    func modePair() -> (off: AXUIElement, anc: AXUIElement)? {
        let all = content()
        guard let index = all.firstIndex(where: {
            str($0,"AXRole") == "AXHeading" && str($0,"AXIdentifier").contains(deviceID)
        }) else { return nil }
        let modes = Array(all.dropFirst(index+1).prefix(while: { str($0,"AXRole") == "AXCheckBox" }))
        let rows = modes.map { e in ["AXTitle","AXDescription","AXHelp"].map { str(e,$0) } }
        guard let off = listeningModeRow("Off", rows), let anc = listeningModeRow("Noise Cancellation", rows), off != anc else { return nil }
        return (modes[off], modes[anc])
    }
    var pair = waitFor(0.5, { modePair() })
    if pair == nil {
        // AXExpanded can lag the actual disclosure content.
        if let current = findDevice(), (attr(current,"AXExpanded") as? NSNumber)?.boolValue != true {
            _ = press(current)
        }
        pair = waitFor(3.0, { modePair() })
    }
    guard let modes = pair else {
        throw NoiseError.message("Off/Noise Cancellation controls not found. Enable Off listening mode on AirPods.")
    }
    let turnOff = selected(modes.anc)
    func target(_ p: (off: AXUIElement, anc: AXUIElement)) -> AXUIElement { turnOff ? p.off : p.anc }
    guard press(target(modes)) else { throw NoiseError.message("Could not change noise control.") }
    // Re-read the new UI elements, not the stale checkbox from before the click.
    if waitFor(2.0, { modePair().flatMap { selected(target($0)) ? true : nil } }) == nil {
        if findDevice() == nil {
            _ = press(sound)
            if let current = waitFor(2.0, { findDevice() }), modePair() == nil,
               (attr(current,"AXExpanded") as? NSNumber)?.boolValue != true { _ = press(current) }
        }
        guard waitFor(3.0, { modePair().flatMap { selected(target($0)) ? true : nil } }) != nil else {
            throw NoiseError.message("Noise control change could not be verified.")
        }
    }
    return turnOff ? "Noise Cancellation OFF" : "Noise Cancellation ON"
}
