import Darwin
import Foundation
import RaycastSwiftMacros

private func failure(_ message: String) -> NSError {
  NSError(domain: "com.raycast.close-windows-on-quit", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

private let key = "NSQuitAlwaysKeepsWindows" as CFString

// Update one global preference, preserving app-specific choices and all other keys.
private func synchronize() throws {
  guard CFPreferencesSynchronize(kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesAnyHost) else {
    throw failure("Could not synchronize the Desktop & Dock preference.")
  }
}

@raycast func readSetting() throws -> Bool {
  try synchronize()
  let defaults = UserDefaults.standard
  guard !defaults.objectIsForced(forKey: key as String),
    !defaults.objectIsForced(forKey: key as String, inDomain: UserDefaults.globalDomain)
  else {
    throw failure("Your organization manages this setting.")
  }
  guard CFPreferencesCopyValue(key, kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesCurrentHost) == nil else {
    throw failure("A host-specific override is active. Use Desktop & Dock in System Settings.")
  }

  // Desktop & Dock reads a missing Boolean as false.
  let stored: Bool
  if let value = CFPreferencesCopyValue(key, kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesAnyHost) {
    guard CFGetTypeID(value) == CFBooleanGetTypeID(), let flag = value as? Bool else {
      throw failure("Unexpected preference value. Check Desktop & Dock in System Settings.")
    }
    stored = flag
  } else {
    stored = false
  }
  // The stored switch means “keep windows”. Desktop & Dock shows “close windows”.
  return !stored
}

@raycast func toggleSetting() throws -> Bool {
  let next = try !readSetting()
  let value = !next
  CFPreferencesSetValue(key, value ? kCFBooleanTrue : kCFBooleanFalse, kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesAnyHost)
  try synchronize()
  return next
}
