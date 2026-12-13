import Darwin
import Foundation
import RaycastSwiftMacros

private func failure(_ message: String) -> NSError {
  NSError(domain: "com.raycast.option-drag-tiling", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

private let domain = "com.apple.WindowManager" as CFString
private let key = "EnableTilingOptionAccelerator" as CFString

@raycast func readSetting() throws -> Bool {
  guard #available(macOS 15, *) else { throw failure("Window tiling requires macOS Sequoia or later.") }
  guard CFPreferencesAppSynchronize(domain) else { throw failure("Could not read Window Manager settings.") }
  // On a new account Window Manager enables this gesture before the key is first saved.
  guard let value = CFPreferencesCopyAppValue(key, domain) else { return true }
  guard CFGetTypeID(value) == CFBooleanGetTypeID(), let enabled = value as? Bool else {
    throw failure("Unexpected setting value. Check Desktop & Dock in System Settings.")
  }
  return enabled
}

@raycast func toggleSetting() throws -> Bool {
  let next = try !readSetting()
  guard !CFPreferencesAppValueIsForced(key, domain) else {
    throw failure("Your organization manages this window setting.")
  }
  // Tiling is unavailable when all displays share a Space. Leave the Spaces setting alone.
  if CFPreferencesGetAppBooleanValue("spans-displays" as CFString, "com.apple.spaces" as CFString, nil) {
    throw failure("Window tiling requires Displays have separate Spaces in Desktop & Dock.")
  }
  CFPreferencesSetAppValue(key, next ? kCFBooleanTrue : kCFBooleanFalse, domain)
  guard CFPreferencesAppSynchronize(domain) else { throw failure("Could not save the window setting.") }
  return next
}
