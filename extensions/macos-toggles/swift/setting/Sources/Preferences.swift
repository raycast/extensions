import Foundation

private func boolean(_ value: CFPropertyList?, default defaultValue: Bool) throws -> Bool {
  guard let value else { return defaultValue }
  guard CFGetTypeID(value) == CFBooleanGetTypeID(), let flag = value as? Bool else {
    throw SettingError("Unexpected preference value. Check Desktop & Dock in System Settings.")
  }
  return flag
}

extension Setting {
  static func windowGesture(_ name: String) throws -> Setting {
    guard #available(macOS 15, *) else { throw SettingError("Window tiling requires macOS Sequoia or later.") }
    let domain = "com.apple.WindowManager" as CFString
    let key = name as CFString
    return Setting(
      read: {
        guard CFPreferencesAppSynchronize(domain) else { throw SettingError("Could not read Window Manager settings.") }
        // All three gestures are enabled before the preference is first saved.
        return try boolean(CFPreferencesCopyAppValue(key, domain), default: true)
      },
      write: { enabled in
        guard !CFPreferencesAppValueIsForced(key, domain) else {
          throw SettingError("Your organization manages this window setting.")
        }
        // Never change the Spaces configuration to enable tiling.
        if CFPreferencesGetAppBooleanValue("spans-displays" as CFString, "com.apple.spaces" as CFString, nil) {
          throw SettingError("Window tiling requires Displays have separate Spaces in Desktop & Dock.")
        }
        CFPreferencesSetAppValue(key, enabled ? kCFBooleanTrue : kCFBooleanFalse, domain)
        guard CFPreferencesAppSynchronize(domain) else { throw SettingError("Could not save the window setting.") }
      }
    )
  }

  static func documentPreference(_ name: String, inverted: Bool = false) -> Setting {
    let key = name as CFString
    let global = kCFPreferencesAnyApplication
    let user = kCFPreferencesCurrentUser
    let host = kCFPreferencesAnyHost

    func synchronize() throws {
      guard CFPreferencesSynchronize(global, user, host) else {
        throw SettingError("Could not synchronize the Desktop & Dock preference.")
      }
    }

    return Setting(
      read: {
        try synchronize()
        let defaults = UserDefaults.standard
        guard !defaults.objectIsForced(forKey: name),
          !defaults.objectIsForced(forKey: name, inDomain: UserDefaults.globalDomain)
        else {
          throw SettingError("Your organization manages this setting.")
        }
        guard CFPreferencesCopyValue(key, global, user, kCFPreferencesCurrentHost) == nil else {
          throw SettingError("A host-specific override is active. Use Desktop & Dock in System Settings.")
        }
        // A missing global key means false for both stored values.
        let stored = try boolean(CFPreferencesCopyValue(key, global, user, host), default: false)
        return inverted ? !stored : stored
      },
      write: { enabled in
        let stored = inverted ? !enabled : enabled
        CFPreferencesSetValue(key, stored ? kCFBooleanTrue : kCFBooleanFalse, global, user, host)
        try synchronize()
      }
    )
  }
}
