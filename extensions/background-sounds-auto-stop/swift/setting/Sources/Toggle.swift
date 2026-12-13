import ObjectiveC
import Darwin
import Foundation
import RaycastSwiftMacros

private func failure(_ message: String) -> NSError {
  NSError(domain: "com.raycast.background-sounds-auto-stop", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

private let unavailable = failure("This version of macOS does not expose the Background Sounds auto-stop setting.")

// Check the private Background Sounds selectors and their signatures before calling them.
private func settings() throws -> NSObject {
  let path = "/System/Library/PrivateFrameworks/HearingUtilities.framework/HearingUtilities"
  let shared = NSSelectorFromString("sharedInstance")
  guard dlopen(path, RTLD_LAZY | RTLD_LOCAL) != nil,
    let type = NSClassFromString("HUComfortSoundsSettings") as? NSObject.Type,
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
  try value("stopsOnLock", in: settings())
}

@raycast func toggleSetting() throws -> Bool {
  let sound = try settings()
  let next = try !value("stopsOnLock", in: sound)
  let selector = NSSelectorFromString("setStopsOnLock:")
  guard sound.responds(to: selector), let setter = sound.method(for: selector),
    let method = class_getInstanceMethod(type(of: sound), selector),
    method_getNumberOfArguments(method) == 3,
    let encoding = method_getTypeEncoding(method), String(cString: encoding).hasPrefix("v"),
    let argumentType = method_copyArgumentType(method, 2)
  else { throw unavailable }
  defer { free(argumentType) }
  guard String(cString: argumentType) == "B" else { throw unavailable }
  typealias Set = @convention(c) (AnyObject, Selector, Bool) -> Void
  unsafeBitCast(setter, to: Set.self)(sound, selector, next)
  return next
}
