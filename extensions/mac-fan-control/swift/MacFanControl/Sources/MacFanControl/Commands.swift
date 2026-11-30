import FanControlCore
import Foundation
import RaycastSwiftMacros

private func runCore() -> Never {
  exit(run(CommandLine.arguments))
}

@raycast
func helperPath() -> String {
  CommandLine.arguments[0]
}

@raycast
func status() { runCore() }

@raycast
func set() { runCore() }

@raycast
func max() { runCore() }

@raycast
func auto() { runCore() }

@objc
final class _Proxyguard: NSObject, _Ray.Proxy {
  static func _execute(_ callback: _Ray.Callback) { runCore() }
}

@raycast
func cool() { runCore() }

@raycast
func trigger() { runCore() }

@raycast
func keys() { runCore() }

@raycast
func __watch() { runCore() }
