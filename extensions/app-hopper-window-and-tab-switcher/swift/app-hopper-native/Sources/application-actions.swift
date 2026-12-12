import AppKit
import ApplicationServices
import Foundation

private func isHiddenViaAccessibility(_ app: NSRunningApplication) -> Bool {
  let element = AXUIElementCreateApplication(app.processIdentifier)
  AXUIElementSetMessagingTimeout(element, 0.15)
  return boolAttr(element, kAXHiddenAttribute)
}

func handleApplicationAction(args: [String]) throws {
  enum Action: String {
    case hide, quit
    case forceQuit = "force-quit"
  }
  struct Target: Decodable {
    let pid: Int32
    let bundlePath: String?
    let launchTimeMs: Int64?
  }
  guard args.count == 2, let action = Action(rawValue: args[0]),
    let targets = try? JSONDecoder().decode([Target].self, from: Data(args[1].utf8)),
    !targets.isEmpty, Set(targets.map(\.pid)).count == targets.count,
    targets.count == 1 || (targets[0].bundlePath != nil && targets.allSatisfy { $0.bundlePath == targets[0].bundlePath })
  else {
    throw NSError(domain: "MacOSWindows", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid application action."])
  }

  // Validate the entire group before acting on any instance. PIDs can be reused.
  let apps = try targets.map { target -> NSRunningApplication in
    guard target.pid > 0, let app = NSRunningApplication(processIdentifier: target.pid),
      !app.isTerminated, app.activationPolicy == .regular,
      target.bundlePath != nil || target.launchTimeMs != nil,
      app.bundleURL?.path == target.bundlePath,
      app.launchDate.map({ Int64($0.timeIntervalSince1970 * 1000) }) == target.launchTimeMs
    else {
      throw NSError(domain: "MacOSWindows", code: 3, userInfo: [
        NSLocalizedDescriptionKey: "The running application changed. Select it again."
      ])
    }
    return app
  }
  if action == .hide {
    // hide() can return false even on success. AX sees the change while
    // AppKit's isHidden is still cached in the helper's main actor.
    for app in apps where !app.isHidden { _ = app.hide() }
    let deadline = Date(timeIntervalSinceNow: 1)
    while apps.contains(where: { !$0.isHidden && !isHiddenViaAccessibility($0) }) {
      guard deadline.timeIntervalSinceNow > 0 else {
        throw NSError(domain: "MacOSWindows", code: 4, userInfo: [
          NSLocalizedDescriptionKey: "macOS could not hide the application."
        ])
      }
      RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.02))
    }
    print("hidden")
    return
  }

  // AppKit can cache isTerminated for the entire helper invocation. Watch exits
  // before sending requests so even a fast quit can be observed off the main queue.
  let exits = DispatchGroup()
  let observers = apps.map { app in
    let observer = DispatchSource.makeProcessSource(
      identifier: app.processIdentifier, eventMask: .exit, queue: .global()
    )
    exits.enter()
    observer.setEventHandler { exits.leave() }
    observer.activate()
    return observer
  }
  defer { observers.forEach { $0.cancel() } }
  for app in apps where !app.isTerminated {
    let requested = action == .forceQuit ? app.forceTerminate() : app.terminate()
    guard requested else {
      throw NSError(domain: "MacOSWindows", code: 4, userInfo: [
        NSLocalizedDescriptionKey: "macOS could not send the quit request."
      ])
    }
  }

  // A successful request may still be waiting for the user to save a document.
  let finished = exits.wait(timeout: .now() + 2) == .success || apps.allSatisfy(\.isTerminated)
  print(finished ? "quit" : "pending")
}
