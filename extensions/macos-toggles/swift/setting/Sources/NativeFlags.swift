import Darwin
import Foundation
import MediaAccessibility

enum Library: String {
  case universalAccess =
    "/System/Library/PrivateFrameworks/UniversalAccess.framework/Versions/A/Frameworks/UniversalAccessCore.framework/Versions/A/UniversalAccessCore"
  case accessibility = "/usr/lib/libAccessibility.dylib"
  case hearing = "/System/Library/PrivateFrameworks/HearingUtilities.framework/HearingUtilities"
  case skyLight = "/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight"
  case media = "/System/Library/Frameworks/MediaAccessibility.framework/MediaAccessibility"

  // One short-lived process per call. Keep the library loaded while using its function pointers.
  func load() throws -> UnsafeMutableRawPointer {
    guard let handle = dlopen(rawValue, RTLD_LAZY | RTLD_LOCAL) else {
      throw SettingError("This macOS version does not provide the required framework.")
    }
    return handle
  }
}

private typealias ReadFlag = @convention(c) () -> UInt8
private typealias WriteFlag = @convention(c) (UInt8) -> Void

private func readFlag(_ getter: ReadFlag) throws -> Bool {
  switch getter() {
  case 0: return false
  case 1: return true
  default: throw SettingError("macOS returned an unexpected setting value.")
  }
}

extension Setting {
  // Resolve both symbols before attempting to toggle any private accessibility flag.
  static func flag(_ library: Library, _ getter: String, _ setter: String, supported: String? = nil) throws -> Setting {
    let handle = try library.load()
    guard let reader = dlsym(handle, getter), let writer = dlsym(handle, setter) else {
      throw SettingError("This version of macOS does not expose this setting.")
    }
    if let supported {
      guard let check = dlsym(handle, supported), try readFlag(unsafeBitCast(check, to: ReadFlag.self)) else {
        throw SettingError("This setting is unavailable on this Mac.")
      }
    }
    let get = unsafeBitCast(reader, to: ReadFlag.self)
    let set = unsafeBitCast(writer, to: WriteFlag.self)
    return Setting(read: { try readFlag(get) }, write: { set($0 ? 1 : 0) })
  }

  static func menuBarBackground() throws -> Setting {
    guard #available(macOS 26, *) else { throw SettingError("Menu Bar Background requires macOS Tahoe or later.") }
    let handle = try Library.skyLight.load()
    guard let reader = dlsym(handle, "SLSGetMenuBarUseBlurredAppearance"),
      let writer = dlsym(handle, "SLSSetMenuBarUseBlurredAppearance")
    else {
      throw SettingError("This version of macOS does not expose the menu bar background.")
    }
    typealias SetBackground = @convention(c) (UInt8, UInt8) -> Void
    let get = unsafeBitCast(reader, to: ReadFlag.self)
    let set = unsafeBitCast(writer, to: SetBackground.self)
    // System Settings passes 1 for the second argument when applying the new appearance.
    return Setting(read: { try readFlag(get) }, write: { set($0 ? 1 : 0, 1) })
  }

  static func audioDescriptions() throws -> Setting {
    // The preferred track is public. Only the setter requires a private symbol.
    let handle = try Library.media.load()
    guard let symbol = dlsym(handle, "MAAudibleMediaPrefSetPreferDescriptiveVideo") else {
      throw SettingError("This version of macOS does not support changing Audio Descriptions.")
    }
    typealias SetPreference = @convention(c) (CFBoolean) -> Void
    let set = unsafeBitCast(symbol, to: SetPreference.self)
    return Setting(
      read: {
        let tracks = MAAudibleMediaCopyPreferredCharacteristics().takeRetainedValue() as NSArray
        return tracks.contains(MAMediaCharacteristicDescribesVideoForAccessibility)
      },
      write: { set($0 ? kCFBooleanTrue : kCFBooleanFalse) }
    )
  }
}
