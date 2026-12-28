import AppKit
import Foundation
import ObjectiveC

private func unavailable() -> SettingError {
  SettingError("This version of macOS does not expose the required setting controls.")
}

// These private selectors can change across releases. Check the signatures before calling them.
private func sharedObject(_ library: Library, _ className: String, _ accessor: String) throws -> NSObject {
  _ = try library.load()
  let selector = NSSelectorFromString(accessor)
  guard let cls = NSClassFromString(className) as? NSObject.Type,
    let method = class_getClassMethod(cls, selector),
    method_getNumberOfArguments(method) == 2,
    let encoding = method_getTypeEncoding(method), String(cString: encoding).hasPrefix("@"),
    let instance = cls.perform(selector)?.takeUnretainedValue() as? NSObject
  else {
    throw unavailable()
  }
  return instance
}

// BOOL is C bool ("B") on Apple silicon and signed char ("c") on Intel.
private func isBoolEncoding(_ encoding: UnsafePointer<CChar>) -> Bool {
  ["B", "c"].contains(String(cString: encoding))
}

private func readBool(_ target: NSObject, _ name: String) throws -> Bool {
  let selector = NSSelectorFromString(name)
  guard let method = class_getInstanceMethod(type(of: target), selector),
    method_getNumberOfArguments(method) == 2
  else {
    throw unavailable()
  }
  let returnType = method_copyReturnType(method)
  defer { free(returnType) }
  guard isBoolEncoding(returnType) else { throw unavailable() }
  typealias Get = @convention(c) (AnyObject, Selector) -> ObjCBool
  let get = unsafeBitCast(method_getImplementation(method), to: Get.self)
  return get(target, selector).boolValue
}

private func writeBool(_ target: NSObject, _ name: String, _ value: Bool) throws {
  let selector = NSSelectorFromString(name)
  guard let method = class_getInstanceMethod(type(of: target), selector),
    method_getNumberOfArguments(method) == 3,
    let encoding = method_getTypeEncoding(method), String(cString: encoding).hasPrefix("v"),
    let argumentType = method_copyArgumentType(method, 2)
  else {
    throw unavailable()
  }
  defer { free(argumentType) }
  guard isBoolEncoding(argumentType) else { throw unavailable() }
  typealias Set = @convention(c) (AnyObject, Selector, ObjCBool) -> Void
  let set = unsafeBitCast(method_getImplementation(method), to: Set.self)
  set(target, selector, ObjCBool(value))
}

extension Setting {
  static func backgroundSoundsAutoStop() throws -> Setting {
    let sound = try sharedObject(.hearing, "HUComfortSoundsSettings", "sharedInstance")
    return Setting(
      read: { try readBool(sound, "stopsOnLock") },
      write: { try writeBool(sound, "setStopsOnLock:", $0) }
    )
  }

  static func zoomShortcuts() throws -> Setting {
    let zoom = try sharedObject(.universalAccess, "UAZoomSettings", "shared")
    return Setting(
      read: { try readBool(zoom, "keyboardZoomEnabled") },
      write: { enabled in
        guard try readBool(zoom, "canSetKeyboardZoomEnabled") else {
          throw SettingError("macOS has locked the Zoom keyboard shortcut setting.")
        }
        if !enabled, try readBool(zoom, "zoomedIn") {
          throw SettingError("Zoom out before disabling the keyboard shortcuts.")
        }
        try writeBool(zoom, "setKeyboardZoomEnabled:", enabled)
        // Universal Access saves shortcut changes asynchronously on the main run loop.
        RunLoop.current.run(until: Date().addingTimeInterval(0.55))
      }
    )
  }

  static func inlinePredictions() throws -> Setting {
    guard #available(macOS 14, *) else { throw SettingError("Inline predictions require macOS Sonoma or later.") }
    return Setting(
      read: { NSSpellChecker.isAutomaticInlinePredictionEnabled },
      write: { enabled in
        try writeBool(NSSpellChecker.shared, "setAutomaticInlineCompletionEnabled:", enabled)
        // Let the spell checker notify running apps before this process exits.
        RunLoop.current.run(until: Date().addingTimeInterval(0.15))
      }
    )
  }
}
