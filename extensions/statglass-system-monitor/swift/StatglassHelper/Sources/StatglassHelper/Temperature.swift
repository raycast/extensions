import Foundation

/// Reads temperature sensors through Apple's private HID event functions.
/// They are looked up at run time, so a macOS without them gives no reading instead of a crash.
final class TemperatureReader {
  private typealias Create = @convention(c) (CFAllocator?) -> Unmanaged<AnyObject>?
  private typealias SetMatching = @convention(c) (AnyObject, CFDictionary) -> Int32
  private typealias CopyServices = @convention(c) (AnyObject) -> Unmanaged<CFArray>?
  private typealias CopyProperty = @convention(c) (AnyObject, CFString) -> Unmanaged<CFTypeRef>?
  private typealias CopyEvent = @convention(c) (AnyObject, Int64, Int32, Int64) -> Unmanaged<AnyObject>?
  private typealias FloatValue = @convention(c) (AnyObject, Int32) -> Double

  private static let temperatureEvent: Int64 = 15

  private var services: [(name: String, service: AnyObject)] = []
  private var client: AnyObject?
  private var copyEvent: CopyEvent?
  private var floatValue: FloatValue?

  init() {
    guard let lib = dlopen("/System/Library/Frameworks/IOKit.framework/IOKit", RTLD_LAZY),
      let create = dlsym(lib, "IOHIDEventSystemClientCreate"),
      let setMatching = dlsym(lib, "IOHIDEventSystemClientSetMatching"),
      let copyServices = dlsym(lib, "IOHIDEventSystemClientCopyServices"),
      let copyProperty = dlsym(lib, "IOHIDServiceClientCopyProperty"),
      let copyEvent = dlsym(lib, "IOHIDServiceClientCopyEvent"),
      let floatValue = dlsym(lib, "IOHIDEventGetFloatValue"),
      let client = unsafeBitCast(create, to: Create.self)(kCFAllocatorDefault)?.takeRetainedValue()
    else { return }
    self.client = client
    self.copyEvent = unsafeBitCast(copyEvent, to: CopyEvent.self)
    self.floatValue = unsafeBitCast(floatValue, to: FloatValue.self)

    let match = ["PrimaryUsagePage": 0xff00, "PrimaryUsage": 5] as CFDictionary
    _ = unsafeBitCast(setMatching, to: SetMatching.self)(client, match)
    let found = unsafeBitCast(copyServices, to: CopyServices.self)(client)?.takeRetainedValue() as? [AnyObject] ?? []
    let property = unsafeBitCast(copyProperty, to: CopyProperty.self)
    services = found.compactMap { service in
      guard let name = property(service, "Product" as CFString)?.takeRetainedValue() as? String else { return nil }
      return (name, service)
    }
  }

  /// Battery and storage sensors only. The chip's own sensors come from the SMC, which names them; here they are only
  /// numbered, so they are used just when the SMC has none (see `hottestDie`).
  func read() -> [Temperature] {
    readAll().compactMap { name, value in
      let lower = name.lowercased()
      if lower.contains("battery") { return Temperature(name: "Battery", group: "battery", celsius: value) }
      if lower.contains("nand") { return Temperature(name: "Storage", group: "storage", celsius: value) }
      return nil
    }
  }

  /// Hottest sensor on the chip, for chips whose SMC names we do not know yet.
  func hottestDie() -> Double? {
    readAll().filter { $0.0.lowercased().contains("die") }.map(\.1).max()
  }

  private func readAll() -> [(String, Double)] {
    guard let copyEvent, let floatValue else { return [] }
    var seen = Set<String>()
    return services.compactMap { name, service in
      guard let event = copyEvent(service, Self.temperatureEvent, 0, 0)?.takeRetainedValue() else { return nil }
      let value = floatValue(event, Int32(Self.temperatureEvent << 16))
      guard value > 0, value < 130, seen.insert(name).inserted else { return nil }
      return (name, (value * 10).rounded() / 10)
    }
  }
}
