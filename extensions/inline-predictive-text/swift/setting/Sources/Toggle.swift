import AppKit
import Darwin
import Foundation
import RaycastSwiftMacros

private func failure(_ message: String) -> NSError {
  NSError(domain: "com.raycast.inline-predictive-text", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

@raycast func readSetting() throws -> Bool {
  guard #available(macOS 14, *) else { throw failure("Inline predictions require macOS Sonoma or later.") }
  return NSSpellChecker.isAutomaticInlinePredictionEnabled
}

@raycast func toggleSetting() throws -> Bool {
  let next = try !readSetting()
  let checker = NSSpellChecker.shared
  // AppKit exposes a public reader. Check the private setter used by Keyboard settings at runtime.
  let selector = NSSelectorFromString("setAutomaticInlineCompletionEnabled:")
  guard checker.responds(to: selector), let implementation = checker.method(for: selector),
    let method = class_getInstanceMethod(type(of: checker), selector),
    method_getNumberOfArguments(method) == 3,
    let encoding = method_getTypeEncoding(method), String(cString: encoding).hasPrefix("v"),
    let argumentType = method_copyArgumentType(method, 2)
  else {
    throw failure("This version of macOS does not support changing inline predictions.")
  }
  defer { free(argumentType) }
  guard String(cString: argumentType) == "B" else {
    throw failure("This version of macOS does not support changing inline predictions.")
  }
  typealias SetPrediction = @convention(c) (AnyObject, Selector, Bool) -> Void
  unsafeBitCast(implementation, to: SetPrediction.self)(checker, selector, next)
  // Give the spell checker time to post the preference change to running apps.
  RunLoop.current.run(until: Date().addingTimeInterval(0.15))
  return next
}
