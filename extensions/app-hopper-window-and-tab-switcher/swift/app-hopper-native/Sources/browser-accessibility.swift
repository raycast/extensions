import AppKit
import ApplicationServices
import Foundation

// Shared discovery mechanism; callers retain their browser-specific scan limits and AX settings.
@_silgen_name("_AXUIElementGetWindow")
func _AXUIElementGetWindow(_ element: AXUIElement, _ wid: UnsafeMutablePointer<CGWindowID>) -> AXError

@_silgen_name("_AXUIElementCreateWithRemoteToken")
func _AXUIElementCreateWithRemoteToken(_ data: CFData) -> Unmanaged<AXUIElement>?

func copyAttr(_ element: AXUIElement, _ attribute: String) -> Any? {
  var value: CFTypeRef?
  let error = AXUIElementCopyAttributeValue(element, attribute as CFString, &value)
  return error == .success ? value : nil
}

func stringAttr(_ element: AXUIElement, _ attribute: String) -> String {
  if let str = copyAttr(element, attribute) as? String {
    return str
  }
  return ""
}

func boolFromAny(_ value: Any) -> Bool {
  if let flag = value as? Bool {
    return flag
  }
  if let num = value as? NSNumber {
    return num.intValue != 0
  }
  return false
}

func boolAttr(_ element: AXUIElement, _ attribute: String) -> Bool {
  guard let val = copyAttr(element, attribute) else { return false }
  return boolFromAny(val)
}

func windowId(of element: AXUIElement) -> CGWindowID {
  // Application timeouts do not apply to window or remote-token objects.
  AXUIElementSetMessagingTimeout(element, 0.15)
  var wid: CGWindowID = 0
  if _AXUIElementGetWindow(element, &wid) == .success {
    return wid
  }
  return 0
}

func findBrowserPIDs(appName: String, nativeWindows: [NativeWindowInput]) -> [Int32] {
  var seen = Set<Int32>()
  var result: [Int32] = []
  for win in nativeWindows where win.pid > 0 {
    if seen.insert(win.pid).inserted {
      result.append(win.pid)
    }
  }
  if !result.isEmpty {
    return result
  }
  for app in NSWorkspace.shared.runningApplications {
    let pid = app.processIdentifier
    guard pid > 0 else { continue }
    let localized = app.localizedName ?? ""
    let bundleName = app.bundleURL?.deletingPathExtension().lastPathComponent ?? ""
    if localized == appName || bundleName == appName {
      if seen.insert(pid).inserted {
        result.append(pid)
      }
    }
  }
  return result
}

// Both discovery paths check direct candidates first. Probe only the missing
// IDs, or enumerate the bounded range if the caller has no expected IDs.
func probeAXWindows(
  pid: Int32, maxElementId: UInt64, remaining: Set<CGWindowID>, found: inout [CGWindowID: AXUIElement]
) {
  guard maxElementId > 0 else { return }
  let restrictToExpected = !remaining.isEmpty
  var remaining = remaining
  var remoteToken = Data(count: 20)
  remoteToken.withUnsafeMutableBytes { bytes in
    bytes.storeBytes(of: pid, toByteOffset: 0, as: Int32.self)
    bytes.storeBytes(of: Int32(0), toByteOffset: 4, as: Int32.self)
    bytes.storeBytes(of: Int32(0x636f636f), toByteOffset: 8, as: Int32.self)
  }

  let probeDeadline = ProcessInfo.processInfo.systemUptime + 1.0
  for elementId: UInt64 in 1...maxElementId {
    guard ProcessInfo.processInfo.systemUptime < probeDeadline else { break }
    remoteToken.withUnsafeMutableBytes { bytes in
      bytes.storeBytes(of: elementId, toByteOffset: 12, as: UInt64.self)
    }
    guard let element = _AXUIElementCreateWithRemoteToken(remoteToken as CFData)?.takeRetainedValue() else {
      continue
    }
    let wid = windowId(of: element)
    guard wid > 0, found[wid] == nil else { continue }
    if restrictToExpected && !remaining.contains(wid) {
      continue
    }
    guard stringAttr(element, kAXRoleAttribute) == "AXWindow" else {
      continue
    }
    found[wid] = element
    if restrictToExpected {
      remaining.remove(wid)
      if remaining.isEmpty {
        break
      }
    }
  }
}

func discoverAXWindows(
  pid: Int32,
  expectedWindowIds: Set<CGWindowID>,
  maxElementId: UInt64 = 500,
  enhancedUI: Bool = false
) -> [CGWindowID: AXUIElement] {
  var found: [CGWindowID: AXUIElement] = [:]
  let app = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(app, 0.4)
  if enhancedUI {
    _ = AXUIElementSetAttributeValue(app, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
  }

  if let wins = copyAttr(app, kAXWindowsAttribute) as? [AXUIElement] {
    for win in wins {
      let wid = windowId(of: win)
      guard wid > 0, found[wid] == nil else { continue }
      if stringAttr(win, kAXRoleAttribute) == "AXWindow" {
        found[wid] = win
      }
    }
  }

  var remaining = expectedWindowIds.subtracting(found.keys)
  if !expectedWindowIds.isEmpty && remaining.isEmpty {
    return found
  }

  for attr in [kAXMainWindowAttribute, kAXFocusedWindowAttribute] {
    if let rawWin = copyAttr(app, attr) {
      let win = rawWin as! AXUIElement
      let wid = windowId(of: win)
      guard wid > 0, found[wid] == nil else { continue }
      if stringAttr(win, kAXRoleAttribute) == "AXWindow" {
        found[wid] = win
        remaining.remove(wid)
      }
    }
  }

  if !expectedWindowIds.isEmpty && remaining.isEmpty {
    return found
  }

  probeAXWindows(pid: pid, maxElementId: maxElementId, remaining: remaining, found: &found)
  return found
}

/// Focus commands share their arguments: app name, window ID, tab ID, expected title and an optional PID.
/// Finds the target window among the browser's live processes before any tab is selected.
func resolveBrowserFocusTarget(
  args: [String],
  domain: String,
  browser: String,
  maxElementId: UInt64,
  enhancedUI: Bool = false,
  isValidTabId: (String) -> Bool = { _ in true }
) throws -> (appName: String, windowId: CGWindowID, tabId: String, expectedTitle: String, window: AXUIElement, pid: Int32) {
  func failure(_ code: Int, _ message: String) -> NSError {
    NSError(domain: domain, code: code, userInfo: [NSLocalizedDescriptionKey: message])
  }
  guard AXIsProcessTrusted() else {
    throw failure(1, "Accessibility permission is required to switch \(browser) tabs.")
  }
  guard args.count >= 4 else { throw failure(2, "Missing arguments for focus command.") }

  let appName = args[0]
  let tabId = args[2]
  guard isValidTabId(tabId) else { throw failure(3, "Invalid tab ID.") }
  guard let rawWindowId = UInt32(args[1]), rawWindowId > 0 else {
    throw failure(3, "Invalid \(browser) window ID.")
  }
  let windowId = CGWindowID(rawWindowId)

  let pids: [Int32]
  if args.count > 4, let pid = Int32(args[4]), pid > 0 {
    pids = [pid]
  } else {
    pids = findBrowserPIDs(appName: appName, nativeWindows: [])
  }
  guard !pids.isEmpty else { throw failure(4, "Browser is not running") }

  for pid in pids {
    let discovered = discoverAXWindows(
      pid: pid, expectedWindowIds: [windowId], maxElementId: maxElementId, enhancedUI: enhancedUI
    )
    if let window = discovered[windowId] {
      return (appName, windowId, tabId, args[3], window, pid)
    }
  }
  throw failure(5, "Browser window no longer exists")
}
