import AppKit
import ApplicationServices
import Foundation

/** Focus an already identified window; tab selection and discovery belong to the caller. */
func focusWindow(
  _ window: AXUIElement,
  pid: Int32,
  windowId targetID: CGWindowID,
  unhide: Bool = true,
  setFocused: Bool = false
) throws {
  if boolAttr(window, kAXMinimizedAttribute) {
    _ = AXUIElementSetAttributeValue(window, kAXMinimizedAttribute as CFString, kCFBooleanFalse)
  }
  let application = NSRunningApplication(processIdentifier: pid)
  func raiseTarget() {
    if unhide { application?.unhide() }
    if #available(macOS 14.0, *) {
      application?.activate()
    } else {
      application?.activate(options: [.activateIgnoringOtherApps])
    }
    // Activation can restore the previous key window. Raise the requested window afterward.
    _ = AXUIElementPerformAction(window, kAXRaiseAction as CFString)
    _ = AXUIElementSetAttributeValue(window, kAXMainAttribute as CFString, kCFBooleanTrue)
    if setFocused {
      _ = AXUIElementSetAttributeValue(window, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    }
  }
  raiseTarget()
  // A Space change can swallow the first raise, or leave another application's window in
  // front on the destination desktop. Allow the desktop animation to finish before
  // retrying just the original window, never the tab action.
  let retryAt = ProcessInfo.processInfo.systemUptime + 0.65
  let isSearch = application?.bundleIdentifier == "com.officecommun.search"
  var canRetry = true
  try verifyFocusedWindow(pid: pid, windowId: targetID, isFocused: { pid, id in
    if isFocusedWindow(pid: pid, windowId: id) { return true }
    guard canRetry, ProcessInfo.processInfo.systemUptime >= retryAt else { return false }
    canRetry = false
    // Search reports focus before its window reaches the active desktop; other browsers do not.
    if application?.isTerminated == false, windowId(of: window) == id, !isSearch || !isWindowOnActiveDesktop(id) {
      raiseTarget()
    }
    return false
  })
}

func isFocusedWindow(pid: Int32, windowId expectedWindowId: CGWindowID) -> Bool {
  // NSWorkspace reports the application that was frontmost when this helper first asked, and
  // does not refresh it inside the helper's main-actor job. A new instance reads the current state.
  guard let front = NSRunningApplication(processIdentifier: pid), front.isActive else { return false }
  let application = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(application, 0.1)
  guard let rawWindow = copyAttr(application, kAXFocusedWindowAttribute) else { return false }
  let focusedWindow = rawWindow as! AXUIElement
  guard windowId(of: focusedWindow) == expectedWindowId, !boolAttr(focusedWindow, kAXMinimizedAttribute) else { return false }
  return front.bundleIdentifier != "com.officecommun.search" || isWindowOnActiveDesktop(expectedWindowId)
}

/** Activation and Space transitions are asynchronous; verify their final window identity. */
func verifyFocusedWindow(
  pid: Int32,
  windowId: CGWindowID,
  timeout: TimeInterval = 1.5,
  isFocused: (Int32, CGWindowID) -> Bool = isFocusedWindow,
  now: () -> TimeInterval = { ProcessInfo.processInfo.systemUptime },
  // AppKit updates activation state through the main run loop; sleeping prevents those updates.
  pause: (TimeInterval) -> Void = { RunLoop.current.run(until: Date(timeIntervalSinceNow: $0)) }
) throws {
  let deadline = now() + timeout
  while !isFocused(pid, windowId) {
    guard now() < deadline else {
      throw NSError(
        domain: "WindowFocus", code: 1,
        userInfo: [NSLocalizedDescriptionKey: "Window did not become focused. Refresh the list."]
      )
    }
    pause(0.025)
  }
}
