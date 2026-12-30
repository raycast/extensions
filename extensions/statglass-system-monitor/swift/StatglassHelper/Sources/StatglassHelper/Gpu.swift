import Foundation
import IOKit

/// `active` replaces the driver's load figure on Apple GPUs.
func readGpus(active: Double?, mhz: Double?, framesPerSecond: Double?) -> [Gpu] {
  var out: [Gpu] = []
  forEachService("IOAccelerator") { entry in
    guard let stats = property(entry, "PerformanceStatistics") as? [String: Any] else { return }
    func percent(_ keys: String...) -> Double? {
      keys.lazy.compactMap { number(stats[$0])?.doubleValue }.first.map { min(100, max(0, $0)) }
    }
    let className = (property(entry, "IOClass") as? String ?? "").lowercased()
    let isApple = className.contains("agx")
    let vendor = className.contains("amd") ? "AMD graphics" : className.contains("intel") ? "Intel graphics" : nil
    out.append(
      Gpu(
        name: text(property(entry, "model")) ?? text(searchProperty(entry, "model", parents: true)) ?? vendor,
        cores: number(property(entry, "gpu-core-count"))?.intValue,
        usage: (isApple ? active : nil) ?? percent("Device Utilization %", "GPU Activity(%)"), renderer: percent("Renderer Utilization %"),
        tiler: percent("Tiler Utilization %"), memoryUsed: number(stats["In use system memory"])?.uint64Value,
        mhz: isApple ? mhz : nil, fps: isApple ? framesPerSecond : nil))
  }
  return out
}

/// The registry stores some names as text and others as zero-terminated bytes.
private func text(_ value: Any?) -> String? {
  let raw = (value as? String) ?? (value as? Data).map { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
  return raw.flatMap { $0.isEmpty ? nil : $0 }
}

/// GPU time each process has used so far, in nanoseconds, by registry entry. A process can own several entries, and they
/// come and go, so rates are worked out per entry.
func readGpuClients() -> [UInt64: (pid: Int32, time: UInt64)] {
  var out: [UInt64: (pid: Int32, time: UInt64)] = [:]
  forEachService("IOAccelerator") { entry in
    var children: io_iterator_t = 0
    guard IORegistryEntryGetChildIterator(entry, kIOServicePlane, &children) == KERN_SUCCESS else { return }
    defer { IOObjectRelease(children) }
    while case let child = IOIteratorNext(children), child != 0 {
      defer { IOObjectRelease(child) }
      var id: UInt64 = 0
      // "pid 1234, WindowServer"
      guard IORegistryEntryGetRegistryEntryID(child, &id) == KERN_SUCCESS,
        let creator = property(child, "IOUserClientCreator") as? String, creator.hasPrefix("pid "),
        let pid = Int32(creator.dropFirst(4).prefix { $0.isNumber }),
        let usage = property(child, "AppUsage") as? [[String: Any]]
      else { continue }
      out[id] = (pid, usage.reduce(0) { $0 + (number($1["accumulatedGPUTime"])?.uint64Value ?? 0) })
    }
  }
  return out
}
