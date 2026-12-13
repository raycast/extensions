import Darwin
import Foundation
import RaycastSwiftMacros

private func failure(_ message: String) -> NSError {
  NSError(domain: "com.raycast.menu-bar-background", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

private typealias ReadBackground = @convention(c) () -> UInt8
private typealias SetBackground = @convention(c) (UInt8, UInt8) -> Void

private func appearance() throws -> (read: ReadBackground, write: SetBackground) {
  let path = "/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight"
  guard #available(macOS 26, *),
    let library = dlopen(path, RTLD_LAZY | RTLD_LOCAL),
    let reader = dlsym(library, "SLSGetMenuBarUseBlurredAppearance"),
    let writer = dlsym(library, "SLSSetMenuBarUseBlurredAppearance")
  else {
    throw failure("Menu Bar Background requires macOS Tahoe or later and a compatible version of SkyLight.")
  }
  return (unsafeBitCast(reader, to: ReadBackground.self), unsafeBitCast(writer, to: SetBackground.self))
}

private func enabled(_ read: ReadBackground) throws -> Bool {
  switch read() {
  case 0: return false
  case 1: return true
  default: throw failure("macOS returned an unexpected menu bar appearance.")
  }
}

@raycast func readSetting() throws -> Bool {
  try enabled(appearance().read)
}

@raycast func toggleSetting() throws -> Bool {
  let flag = try appearance()
  let next = try !enabled(flag.read)
  // System Settings passes 1 as the second argument when it applies this preference.
  flag.write(next ? 1 : 0, 1)
  return next
}
