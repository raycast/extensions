import Darwin
import Foundation
import RaycastSwiftMacros

// Vehicle Motion Cues live in libAccessibility, the same switch System Settings uses.
// Mode: 0 = automatic (only in a moving vehicle), 1 = always on, 2 = off.
private let modeOn: Int32 = 1
private let modeOff: Int32 = 2

private func failure(_ message: String) -> NSError {
  NSError(domain: "com.raycast.motion-cues", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

private typealias GetMode = @convention(c) () -> Int32
private typealias SetMode = @convention(c) (Int32) -> Void

private func accessibility() throws -> (get: GetMode, set: SetMode) {
  guard let lib = dlopen("/usr/lib/libAccessibility.dylib", RTLD_NOW),
    let get = dlsym(lib, "_AXSMotionCuesMode"),
    let set = dlsym(lib, "_AXSSetMotionCuesMode")
  else {
    throw failure("Vehicle Motion Cues need macOS 15 or later")
  }
  return (unsafeBitCast(get, to: GetMode.self), unsafeBitCast(set, to: SetMode.self))
}

/// Switch Motion Cues on or off; returns true when they are now on.
@raycast func toggleMotionCues() throws -> Bool {
  let ax = try accessibility()
  ax.set(ax.get() == modeOn ? modeOff : modeOn)
  return ax.get() == modeOn
}

/// Force Motion Cues on or off; returns the confirmed state.
@raycast func setMotionCues(on: Bool) throws -> Bool {
  let ax = try accessibility()
  ax.set(on ? modeOn : modeOff)
  return ax.get() == modeOn
}
