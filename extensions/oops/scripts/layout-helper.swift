// Dev-only CLI used by scripts/dump-fixtures.sh to dump key maps for the tests. The extension itself uses swift/.
// Usage:
//   layout-helper list            -> JSON [{id, name}] of enabled, selectable keyboard layouts
//   layout-helper current         -> id of the active layout
//   layout-helper select <id>     -> activate a layout
//   layout-helper list-installed  -> JSON [{id, name}] of every installed keyboard layout
//   layout-helper map <id>        -> JSON {"<keycode>": [plain, shifted]} for a layout
import Carbon
import Foundation

func enabledLayouts(installed: Bool = false) -> [TISInputSource] {
  let filter = [kTISPropertyInputSourceType as String: kTISTypeKeyboardLayout as String] as CFDictionary
  guard let list = TISCreateInputSourceList(filter, installed)?.takeRetainedValue() as? [TISInputSource] else { return [] }
  return list
}

func prop(_ src: TISInputSource, _ key: CFString) -> String {
  guard let raw = TISGetInputSourceProperty(src, key) else { return "" }
  return Unmanaged<CFString>.fromOpaque(raw).takeUnretainedValue() as String
}

// Layouts an input method enables for its own use cannot be switched to.
func selectable(_ src: TISInputSource) -> Bool {
  guard let raw = TISGetInputSourceProperty(src, kTISPropertyInputSourceIsSelectCapable) else { return false }
  return CFBooleanGetValue(Unmanaged<CFBoolean>.fromOpaque(raw).takeUnretainedValue())
}

func find(_ id: String, installed: Bool = false) -> TISInputSource? {
  enabledLayouts(installed: installed).first { prop($0, kTISPropertyInputSourceID) == id }
}

func printJSON(_ value: Any) {
  let data = try! JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
  print(String(data: data, encoding: .utf8)!)
}

func fail(_ msg: String) -> Never {
  FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
  exit(1)
}

func translate(_ layout: UnsafePointer<UCKeyboardLayout>, _ code: UInt16, shift: Bool) -> String {
  var dead: UInt32 = 0
  var chars = [UniChar](repeating: 0, count: 32)
  var len = 0
  let mods: UInt32 = shift ? UInt32(shiftKey >> 8) & 0xFF : 0
  let status = UCKeyTranslate(layout, code, UInt16(kUCKeyActionDown), mods, UInt32(LMGetKbdType()),
                              OptionBits(kUCKeyTranslateNoDeadKeysBit), &dead, chars.count, &len, &chars)
  return status == noErr ? String(utf16CodeUnits: chars, count: len) : ""
}

let args = CommandLine.arguments
switch args.count > 1 ? args[1] : "" {
case "list", "list-installed":
  let installed = args[1] == "list-installed"
  printJSON(enabledLayouts(installed: installed).filter { installed || selectable($0) }.map { ["id": prop($0, kTISPropertyInputSourceID), "name": prop($0, kTISPropertyLocalizedName)] })
case "current":
  let src = TISCopyCurrentKeyboardLayoutInputSource().takeRetainedValue()
  print(prop(src, kTISPropertyInputSourceID))
case "select":
  guard args.count > 2, let src = find(args[2]) else {
    fail("Keyboard layout \(args.count > 2 ? args[2] : "") is not enabled. Add it in System Settings → Keyboard → Input Sources.")
  }
  if TISSelectInputSource(src) != noErr { fail("macOS would not switch to the keyboard layout \(args[2]).") }
case "map":
  guard args.count > 2, let src = find(args[2], installed: true),
        let raw = TISGetInputSourceProperty(src, kTISPropertyUnicodeKeyLayoutData) else {
    fail("Could not read the keys of keyboard layout \(args.count > 2 ? args[2] : "").")
  }
  let data = Unmanaged<CFData>.fromOpaque(raw).takeUnretainedValue() as Data
  var out: [String: [String]] = [:]
  data.withUnsafeBytes { buf in
    let layout = buf.baseAddress!.assumingMemoryBound(to: UCKeyboardLayout.self)
    for code in UInt16(0)..<UInt16(51) {
      let plain = translate(layout, code, shift: false)
      let shifted = translate(layout, code, shift: true)
      if !plain.isEmpty || !shifted.isEmpty { out[String(code)] = [plain, shifted] }
    }
  }
  printJSON(out)
default:
  fail("usage: layout-helper list|list-installed|current|select <id>|map <id>")
}
