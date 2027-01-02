// Keyboard layout access for Oops, exposed to TypeScript through Raycast's Swift support
// (`import { … } from 'swift:../swift'`). Uses macOS Text Input Sources.
import Carbon
import Foundation
import RaycastSwiftMacros

struct Layout: Encodable {
  let id: String
  let name: String
}

enum KeyboardError: Error, CustomStringConvertible {
  case notEnabled(String)
  case selectFailed(String)
  case unreadable(String)

  var description: String {
    switch self {
    case .notEnabled(let id):
      return "Keyboard layout \(id) is not enabled. Add it in System Settings → Keyboard → Input Sources."
    case .selectFailed(let id):
      return "macOS would not switch to the keyboard layout \(id)."
    case .unreadable(let id):
      return "Could not read the keys of keyboard layout \(id)."
    }
  }
}

private func keyboardLayouts(installed: Bool) -> [TISInputSource] {
  let filter = [kTISPropertyInputSourceType as String: kTISTypeKeyboardLayout as String] as CFDictionary
  guard let list = TISCreateInputSourceList(filter, installed)?.takeRetainedValue() as? [TISInputSource] else {
    return []
  }
  return list
}

private func stringProperty(_ src: TISInputSource, _ key: CFString) -> String {
  guard let raw = TISGetInputSourceProperty(src, key) else { return "" }
  return Unmanaged<CFString>.fromOpaque(raw).takeUnretainedValue() as String
}

// Layouts an input method enables for its own use cannot be switched to.
private func isSelectable(_ src: TISInputSource) -> Bool {
  guard let raw = TISGetInputSourceProperty(src, kTISPropertyInputSourceIsSelectCapable) else { return false }
  return CFBooleanGetValue(Unmanaged<CFBoolean>.fromOpaque(raw).takeUnretainedValue())
}

private func find(_ id: String, installed: Bool) -> TISInputSource? {
  keyboardLayouts(installed: installed).first { stringProperty($0, kTISPropertyInputSourceID) == id }
}

private func translate(_ layout: UnsafePointer<UCKeyboardLayout>, _ code: UInt16, shift: Bool) -> String {
  var dead: UInt32 = 0
  var chars = [UniChar](repeating: 0, count: 32)
  var length = 0
  let modifiers: UInt32 = shift ? UInt32(shiftKey >> 8) & 0xFF : 0
  let status = UCKeyTranslate(
    layout, code, UInt16(kUCKeyActionDown), modifiers, UInt32(LMGetKbdType()),
    OptionBits(kUCKeyTranslateNoDeadKeysBit), &dead, chars.count, &length, &chars)
  return status == noErr ? String(utf16CodeUnits: chars, count: length) : ""
}

/// Enabled keyboard layouts that can be switched to.
@raycast func listLayouts() -> [Layout] {
  keyboardLayouts(installed: false).filter(isSelectable).map {
    Layout(id: stringProperty($0, kTISPropertyInputSourceID), name: stringProperty($0, kTISPropertyLocalizedName))
  }
}

/// The id of the active keyboard layout.
@raycast func currentLayout() -> String {
  stringProperty(TISCopyCurrentKeyboardLayoutInputSource().takeRetainedValue(), kTISPropertyInputSourceID)
}

/// Switches to an enabled keyboard layout.
@raycast func selectLayout(id: String) throws {
  guard let src = find(id, installed: false) else { throw KeyboardError.notEnabled(id) }
  if TISSelectInputSource(src) != noErr { throw KeyboardError.selectFailed(id) }
}

/// What each key of a layout types: key code -> [plain, shifted].
@raycast func keyMap(id: String) throws -> [String: [String]] {
  guard let src = find(id, installed: true),
    let raw = TISGetInputSourceProperty(src, kTISPropertyUnicodeKeyLayoutData)
  else { throw KeyboardError.unreadable(id) }
  let data = Unmanaged<CFData>.fromOpaque(raw).takeUnretainedValue() as Data
  var map: [String: [String]] = [:]
  data.withUnsafeBytes { buffer in
    let layout = buffer.baseAddress!.assumingMemoryBound(to: UCKeyboardLayout.self)
    for code in UInt16(0)..<UInt16(51) {
      let plain = translate(layout, code, shift: false)
      let shifted = translate(layout, code, shift: true)
      if !plain.isEmpty || !shifted.isEmpty { map[String(code)] = [plain, shifted] }
    }
  }
  return map
}
