import CoreGraphics
import Foundation

@_silgen_name("CGSMainConnectionID")
func CGSMainConnectionID() -> Int32

@_silgen_name("CGSCopyManagedDisplaySpaces")
func CGSCopyManagedDisplaySpaces(_ cid: Int32) -> CFArray?

@_silgen_name("CGSCopyWindowsWithOptionsAndTags")
func CGSCopyWindowsWithOptionsAndTags(
  _ cid: Int32,
  _ owner: Int32,
  _ spaces: CFArray,
  _ options: UInt32,
  _ setTags: UnsafeMutablePointer<UInt64>,
  _ clearTags: UnsafeMutablePointer<UInt64>
) -> CFArray?

func spaceID(_ space: [String: Any]) -> Int? {
  guard let id = (space["id64"] as? Int) ?? (space["ManagedSpaceID"] as? Int), id > 0 else { return nil }
  return id
}

func windowIDs(in spaces: [Int], cid: Int32) -> [Int] {
  var setTags: UInt64 = 0
  var clearTags: UInt64 = 0
  return CGSCopyWindowsWithOptionsAndTags(cid, 0, spaces as CFArray, 0x2, &setTags, &clearTags) as? [Int] ?? []
}

// The window can appear on screen during a slide before macOS commits
// the destination desktop. Match the exact ID on any display's active Space.
func isWindowOnActiveDesktop(_ id: CGWindowID) -> Bool {
  let cid = CGSMainConnectionID()
  guard let displays = CGSCopyManagedDisplaySpaces(cid) as? [[String: Any]] else { return false }
  let active = displays.compactMap { ($0["Current Space"] as? [String: Any]).flatMap(spaceID) }
  guard !active.isEmpty, windowIDs(in: active, cid: cid).contains(Int(id)),
        let info = CGWindowListCopyWindowInfo(.optionIncludingWindow, id) as? [[String: Any]] else { return false }
  return info.contains {
    $0[kCGWindowNumber as String] as? CGWindowID == id && $0[kCGWindowIsOnscreen as String] as? Bool == true
  }
}
