import MediaAccessibility
import Darwin
import Foundation
import RaycastSwiftMacros

private func failure(_ message: String) -> NSError {
  NSError(domain: "com.raycast.audio-descriptions", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

// Read the effective media preference, including on Macs without an explicit saved value.
@raycast func readSetting() throws -> Bool {
  let characteristics = MAAudibleMediaCopyPreferredCharacteristics().takeRetainedValue() as NSArray
  return characteristics.contains(MAMediaCharacteristicDescribesVideoForAccessibility)
}

@raycast func toggleSetting() throws -> Bool {
  typealias SetPreference = @convention(c) (CFBoolean) -> Void
  // MediaAccessibility has a public reader but the setter used by System Settings is private.
  let path = "/System/Library/Frameworks/MediaAccessibility.framework/MediaAccessibility"
  guard let framework = dlopen(path, RTLD_LAZY | RTLD_LOCAL),
    let setter = dlsym(framework, "MAAudibleMediaPrefSetPreferDescriptiveVideo")
  else {
    throw failure("This version of macOS does not support changing Audio Descriptions.")
  }
  let next = try !readSetting()
  unsafeBitCast(setter, to: SetPreference.self)(next ? kCFBooleanTrue : kCFBooleanFalse)
  return next
}
