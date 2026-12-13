import ObjectiveC
import Darwin
import Foundation
import RaycastSwiftMacros

private func failure(_ message: String) -> NSError {
  NSError(domain: "com.raycast.keyboard-zoom-shortcuts", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

private let unavailable = failure("This version of macOS does not expose the Zoom keyboard shortcut setting.")

// Check the private Zoom selectors and their signatures before calling them.
private func settings() throws -> NSObject {
  let path = "/System/Library/PrivateFrameworks/UniversalAccess.framework/Versions/A/Frameworks/UniversalAccessCore.framework/Versions/A/UniversalAccessCore"
  let shared = NSSelectorFromString("shared")
  guard dlopen(path, RTLD_LAZY | RTLD_LOCAL) != nil,
    let type = NSClassFromString("UAZoomSettings") as? NSObject.Type,
    type.responds(to: shared),
    let instance = type.perform(shared)?.takeUnretainedValue() as? NSObject
  else { throw unavailable }
  return instance
}

private func value(_ name: String, in settings: NSObject) throws -> Bool {
  let selector = NSSelectorFromString(name)
  guard settings.responds(to: selector), let getter = settings.method(for: selector),
    let method = class_getInstanceMethod(type(of: settings), selector),
    method_getNumberOfArguments(method) == 2,
    let encoding = method_getTypeEncoding(method), String(cString: encoding).hasPrefix("B")
  else { throw unavailable }
  typealias Get = @convention(c) (AnyObject, Selector) -> Bool
  return unsafeBitCast(getter, to: Get.self)(settings, selector)
}

@raycast func readSetting() throws -> Bool {
  try value("keyboardZoomEnabled", in: settings())
}

@raycast func toggleSetting() throws -> Bool {
  let zoom = try settings()
  guard try value("canSetKeyboardZoomEnabled", in: zoom) else {
    throw failure("macOS has locked the Zoom keyboard shortcut setting.")
  }
  let next = try !value("keyboardZoomEnabled", in: zoom)
  if !next, try value("zoomedIn", in: zoom) {
    throw failure("Zoom out before disabling the keyboard shortcuts.")
  }
  let selector = NSSelectorFromString("setKeyboardZoomEnabled:")
  guard zoom.responds(to: selector), let setter = zoom.method(for: selector),
    let method = class_getInstanceMethod(type(of: zoom), selector),
    method_getNumberOfArguments(method) == 3,
    let encoding = method_getTypeEncoding(method), String(cString: encoding).hasPrefix("v"),
    let argumentType = method_copyArgumentType(method, 2)
  else { throw unavailable }
  defer { free(argumentType) }
  guard String(cString: argumentType) == "B" else { throw unavailable }
  typealias Set = @convention(c) (AnyObject, Selector, Bool) -> Void
  unsafeBitCast(setter, to: Set.self)(zoom, selector, next)
  // Universal Access saves shortcut changes asynchronously on the main run loop.
  RunLoop.current.run(until: Date().addingTimeInterval(0.55))
  return next
}
