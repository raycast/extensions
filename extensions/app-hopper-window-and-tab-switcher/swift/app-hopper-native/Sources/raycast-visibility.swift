import AppKit
import ApplicationServices
import Foundation

/// Raycast can hide its panel without deactivating the app or unmounting the command.
func handleWatchVisibility() {
  guard let raycast = NSRunningApplication.runningApplications(withBundleIdentifier: "com.raycast.macos").first
  else { return }
  let pid = raycast.processIdentifier
  let app = AXUIElementCreateApplication(pid)
  var observer: AXObserver?
  let status = AXObserverCreate(pid, { _, window, _, _ in
    // Ignore auxiliary panels and notifications that do not own keyboard focus.
    var owner: pid_t = 0
    var focused: CFTypeRef?
    guard AXUIElementGetPid(window, &owner) == .success,
      AXUIElementCopyAttributeValue(
        AXUIElementCreateApplication(owner), kAXFocusedWindowAttribute as CFString, &focused
      ) == .success,
      let focused, CFEqual(window, focused)
    else { return }
    print("shown")
    fflush(stdout)
  }, &observer)
  guard status == .success, let observer,
    AXObserverAddNotification(observer, app, kAXWindowCreatedNotification as CFString, nil) == .success
  else { return }

  // Closing the parent pipe must also stop the observer if the extension is terminated.
  signal(SIGPIPE, SIG_IGN)
  let input = DispatchSource.makeReadSource(fileDescriptor: STDIN_FILENO, queue: .global())
  input.setEventHandler {
    var byte: UInt8 = 0
    if Darwin.read(STDIN_FILENO, &byte, 1) <= 0 { exit(0) }
  }
  input.resume()
  CFRunLoopAddSource(CFRunLoopGetCurrent(), AXObserverGetRunLoopSource(observer), .defaultMode)
  withExtendedLifetime((observer, input)) { CFRunLoopRun() }
}
