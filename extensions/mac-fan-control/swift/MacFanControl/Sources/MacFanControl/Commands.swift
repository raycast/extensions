import CFanControl
import Foundation
import RaycastSwiftMacros

/// The binary Raycast builds from this package is also the CLI the extension
/// installs as `/usr/local/bin/fan_control`: Raycast dispatches a `@raycast`
/// function by `argv[1]`, so every subcommand the core accepts is registered
/// here and hands the untouched arguments to it.
///
/// Exiting inside the function is deliberate — the core writes its own stdout and
/// its own exit status, and the dispatcher would otherwise print the return value
/// and exit 0.
private func runCore() -> Never {
  let arguments = CommandLine.arguments
  var forwarded = arguments.map { strdup($0) }
  forwarded.append(nil)
  exit(fan_control_main(Int32(arguments.count), &forwarded))
}

/// Where Raycast built this binary. Setup copies it, so it never has to know the
/// layout of the extension bundle.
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

@raycast
func cool() { runCore() }

@raycast
func trigger() { runCore() }

@raycast
func keys() { runCore() }

/// `guard` is a Swift keyword, so `@raycast` cannot generate a function with that
/// name. The dispatcher only looks up a class called `_Proxy<subcommand>`, so the
/// one the core's `guard` subcommand needs is declared here against the same
/// public protocol the macro uses.
@objc
final class _Proxyguard: NSObject, _Ray.Proxy {
  static func _execute(_ callback: _Ray.Callback) { runCore() }
}
