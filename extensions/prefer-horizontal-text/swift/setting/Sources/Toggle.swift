import Darwin
import Foundation
import RaycastSwiftMacros

private func failure(_ message: String) -> NSError {
  NSError(domain: "com.raycast.prefer-horizontal-text", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

private typealias ReadFlag = @convention(c) () -> UInt8
private typealias WriteFlag = @convention(c) (UInt8) -> Void

// The switch behind “Prefer horizontal text” is private. Resolve both functions before writing anything.
private func setting() throws -> (read: ReadFlag, write: WriteFlag) {
  let path = "/usr/lib/libAccessibility.dylib"
  guard let library = dlopen(path, RTLD_LAZY | RTLD_LOCAL),
    let reader = dlsym(library, "_AXSPrefersHorizontalTextLayout"),
    let writer = dlsym(library, "_AXSSetPrefersHorizontalTextLayout")
  else {
    throw failure("This version of macOS does not expose the Horizontal Text Preference setting.")
  }

  return (unsafeBitCast(reader, to: ReadFlag.self), unsafeBitCast(writer, to: WriteFlag.self))
}

private func enabled(_ read: ReadFlag) throws -> Bool {
  switch read() {
  case 0: return false
  case 1: return true
  default: throw failure("macOS reported an unexpected value for Horizontal Text Preference.")
  }
}

/// The caller verifies this requested state in a separate process.
@raycast func toggleSetting() throws -> Bool {
  let flag = try setting()
  let next = try !enabled(flag.read)
  flag.write(next ? 1 : 0)
  return next
}

/// A separate invocation avoids reading a cached value from the process that made the change.
@raycast func readSetting() throws -> Bool {
  try enabled(setting().read)
}
