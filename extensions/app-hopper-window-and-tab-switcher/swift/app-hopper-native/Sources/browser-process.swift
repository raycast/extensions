import AppKit
import Foundation

struct BrowserProcessIdentity: Codable, Equatable {
  let pid: Int32
  let launchedAt: Double

  var json: [String: Any] { ["pid": Int(pid), "launchedAt": launchedAt] }
}

func browserProcessIdentity(_ pid: Int32, search: Bool = false) -> BrowserProcessIdentity? {
  let bundles = search ? ["com.officecommun.search"] : ["app.zen-browser.zen", "org.mozilla.firefox"]
  guard pid > 0, let app = AppKit.NSRunningApplication(processIdentifier: pid), !app.isTerminated,
    bundles.contains(app.bundleIdentifier ?? ""),
    let launched = app.launchDate else { return nil }
  return BrowserProcessIdentity(pid: pid, launchedAt: launched.timeIntervalSince1970)
}
