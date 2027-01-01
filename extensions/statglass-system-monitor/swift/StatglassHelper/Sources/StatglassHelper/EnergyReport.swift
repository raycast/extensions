import Foundation
import IOKit

/// Clock speeds, power and frame rate from Apple's private IOReport library, the source `powermetrics` uses.
/// Everything is looked up at run time, so a macOS without it gives no reading instead of a crash.
final class EnergyReport {
  struct Reading {
    var mhz: [String: Double] = [:]
    var watts = Watts()
    var gpuMhz: Double?
    var gpuUsage: Double?
    var framesPerSecond: Double?
  }

  private typealias CopyAll = @convention(c) (UInt64, UInt64) -> Unmanaged<CFDictionary>?
  private typealias Subscribe = @convention(c) (
    UnsafeRawPointer?, CFMutableDictionary, UnsafeMutablePointer<Unmanaged<CFMutableDictionary>?>, UInt64, CFTypeRef?
  ) -> UnsafeRawPointer?
  private typealias Samples = @convention(c) (UnsafeRawPointer, CFMutableDictionary, CFTypeRef?) -> Unmanaged<CFDictionary>?
  private typealias Delta = @convention(c) (CFDictionary, CFDictionary, CFTypeRef?) -> Unmanaged<CFDictionary>?
  private typealias Text = @convention(c) (CFDictionary) -> Unmanaged<CFString>?
  private typealias Integer = @convention(c) (CFDictionary, Int32) -> Int64
  private typealias Count = @convention(c) (CFDictionary) -> Int32
  private typealias StateName = @convention(c) (CFDictionary, Int32) -> Unmanaged<CFString>?

  private struct Library {
    let copyAll: CopyAll
    let subscribe: Subscribe
    let samples: Samples
    let delta: Delta
    let group: Text
    let subgroup: Text
    let name: Text
    let unit: Text
    let integer: Integer
    let stateCount: Count
    let stateName: StateName
    let residency: Integer

    init?() {
      guard let lib = dlopen("/usr/lib/libIOReport.dylib", RTLD_LAZY) else { return nil }
      func find<T>(_ name: String, _: T.Type) -> T? { dlsym(lib, "IOReport" + name).map { unsafeBitCast($0, to: T.self) } }
      guard let copyAll = find("CopyAllChannels", CopyAll.self), let subgroup = find("ChannelGetSubGroup", Text.self),
        let subscribe = find("CreateSubscription", Subscribe.self), let samples = find("CreateSamples", Samples.self),
        let delta = find("CreateSamplesDelta", Delta.self), let group = find("ChannelGetGroup", Text.self),
        let name = find("ChannelGetChannelName", Text.self), let unit = find("ChannelGetUnitLabel", Text.self),
        let integer = find("SimpleGetIntegerValue", Integer.self), let stateCount = find("StateGetCount", Count.self),
        let stateName = find("StateGetNameForIndex", StateName.self), let residency = find("StateGetResidency", Integer.self)
      else { return nil }
      self.copyAll = copyAll
      self.subgroup = subgroup
      self.subscribe = subscribe
      self.samples = samples
      self.delta = delta
      self.group = group
      self.name = name
      self.unit = unit
      self.integer = integer
      self.stateCount = stateCount
      self.stateName = stateName
      self.residency = residency
    }
  }

  private let library = Library()
  private let tables = frequencyTables()
  private var channels: CFMutableDictionary?
  private var subscription: UnsafeRawPointer?
  private var previous: (sample: CFDictionary, time: UInt64)?
  private var hasFrames = false
  private var countersFrozen = false

  init() {
    guard let library else { return }
    // One lookup of every channel, filtered here: asking for each group separately costs 26 ms a time.
    guard let all = library.copyAll(0, 0)?.takeRetainedValue(),
      let merged = CFDictionaryCreateMutableCopy(kCFAllocatorDefault, 0, all),
      let list = (all as NSDictionary)["IOReportChannels"] as? [CFDictionary]
    else { return }
    let wanted = list.filter { channel in
      guard let group = library.group(channel)?.takeUnretainedValue() as String? else { return false }
      switch group {
      case "Energy Model": return (library.name(channel)?.takeUnretainedValue() as String?).flatMap(energyPart) != nil
      case "CPU Stats": return subgroup(channel) == "CPU Core Performance States"
      case "GPU Stats": return subgroup(channel) == "GPU Performance States"
      // "PMP0" and up on chips with several dies.
      case let g where g.hasPrefix("PMP"): return subgroup(channel) == "Energy"
      case let g where g.hasPrefix("DCP"): return subgroup(channel) == "swap"
      default: return false
      }
    }
    func subgroup(_ channel: CFDictionary) -> String? { library.subgroup(channel)?.takeUnretainedValue() as String? }
    guard !wanted.isEmpty else { return }
    hasFrames = wanted.contains { (library.group($0)?.takeUnretainedValue() as String?)?.hasPrefix("DCP") == true }
    (merged as NSMutableDictionary)["IOReportChannels"] = NSMutableArray(array: wanted)
    var subscribed: Unmanaged<CFMutableDictionary>?
    subscription = library.subscribe(nil, merged, &subscribed, 0, nil)
    subscribed?.release()
    channels = merged
  }

  /// What happened since the last call. The first call has nothing to compare with and returns nothing.
  func read() -> Reading {
    var out = Reading()
    guard let library, let channels, let subscription,
      let sample = library.samples(subscription, channels, nil)?.takeRetainedValue()
    else { return out }
    let now = clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)
    defer { previous = (sample, now) }
    guard let previous, now > previous.time,
      let delta = library.delta(previous.sample, sample, nil)?.takeRetainedValue(),
      let items = (delta as NSDictionary)["IOReportChannels"] as? [CFDictionary]
    else { return out }
    let seconds = Double(now - previous.time) / 1e9

    var joules: [String: Double] = [:]
    var speeds: [String: (weighted: Double, time: Double)] = [:]
    var clusterWatts: Double?
    var frames: Int64 = 0
    for item in items {
      guard let group = library.group(item)?.takeUnretainedValue() as String?,
        let name = library.name(item)?.takeUnretainedValue() as String?
      else { continue }
      switch group {
      case "Energy Model":
        guard let part = energyPart(name), let unit = library.unit(item)?.takeUnretainedValue() as String?,
          let scale = energyScale(unit)
        else { continue }
        joules[part, default: 0] += Double(library.integer(item, 0)) * scale
      case "CPU Stats":
        // "PCPU3", or "DIE_1_PCPU3" on an Ultra.
        guard let at = name.range(of: "CPU"), at.lowerBound > name.startIndex else { continue }
        let letter = String(name[name.index(before: at.lowerBound)])
        guard let cluster = clusterName(letter), let table = tables[letter], let s = speed(item, table) else { continue }
        let sum = speeds[cluster] ?? (0, 0)
        speeds[cluster] = (sum.weighted + s.weighted, sum.time + s.time)
      case "GPU Stats":
        guard name.hasSuffix("GPUPH") else { continue }
        // The driver's own figure drops to a quarter of the truth during long compute jobs, so count the time powered on.
        if let on = activeShare(item) { out.gpuUsage = max(out.gpuUsage ?? 0, on * 100) }
        guard let table = tables["GPU"], let s = speed(item, table) else { continue }
        let sum = speeds["gpu"] ?? (0, 0)
        speeds["gpu"] = (sum.weighted + s.weighted, sum.time + s.time)
      case let g where g.hasPrefix("PMP"):
        // "PACC0" and "PACC0 SRAM". The rest are the GPU and other blocks.
        guard name.dropFirst().hasPrefix("ACC"), let w = histogramWatts(item) else { continue }
        clusterWatts = (clusterWatts ?? 0) + w
      case let g where g.hasPrefix("DCP"): frames += max(0, library.integer(item, 0))
      default: break
      }
    }
    func watts(_ part: String) -> Double? { joules[part].map { max(0, $0 / seconds) } }
    // macOS 27 stops these counters unless one of Apple's own tools is measuring. A running CPU never uses exactly
    // nothing, so a zero means "stopped". Stay with the fallback from then on, or the line would jump between the two.
    if joules["cpu"] == 0 { countersFrozen = true }
    if countersFrozen {
      out.watts = Watts(cpu: clusterWatts, gpu: watts("gpu"))
    } else {
      out.watts = Watts(cpu: watts("cpu"), gpu: watts("gpu"), ane: watts("ane"), dram: watts("dram"))
    }
    for (part, s) in speeds where s.time > 0 {
      if part == "gpu" { out.gpuMhz = s.weighted / s.time } else { out.mhz[part] = s.weighted / s.time }
    }
    if hasFrames { out.framesPerSecond = Double(frames) / seconds }
    return out
  }

  /// Time spent in each active state, weighted by its speed. Nil when the states do not match the table, because then
  /// any number would be a guess.
  private func speed(_ item: CFDictionary, _ table: [Double]) -> (weighted: Double, time: Double)? {
    guard let library else { return nil }
    var times: [Double] = []
    for state in 0..<max(0, library.stateCount(item)) {
      let name = library.stateName(item, state)?.takeUnretainedValue() as String? ?? ""
      if name == "IDLE" || name == "DOWN" || name == "OFF" { continue }
      times.append(Double(max(0, library.residency(item, state))))
    }
    // Some GPUs list a few more states than they have speeds. That is fine while the extra ones are never used.
    guard times.count >= table.count, times.dropFirst(table.count).allSatisfy({ $0 == 0 }) else { return nil }
    return (zip(times, table).reduce(0) { $0 + $1.0 * $1.1 }, times.reduce(0, +))
  }
}

extension EnergyReport {
  private func activeShare(_ item: CFDictionary) -> Double? {
    guard let library else { return nil }
    var on = 0.0
    var total = 0.0
    for state in 0..<max(0, library.stateCount(item)) {
      let time = Double(max(0, library.residency(item, state)))
      total += time
      if library.stateName(item, state)?.takeUnretainedValue() as String? != "OFF" { on += time }
    }
    return total > 0 ? on / total : nil
  }

  /// Average of a power histogram whose states are labeled "2W", "4W" and so on. The lowest one counts as zero, because
  /// an idle cluster sits there all the time. Method from mactop (MIT).
  private func histogramWatts(_ item: CFDictionary) -> Double? {
    guard let library else { return nil }
    var total = 0.0
    var weighted = 0.0
    for state in 0..<max(0, library.stateCount(item)) {
      let label = (library.stateName(item, state)?.takeUnretainedValue() as String? ?? "").trimmingCharacters(in: .whitespaces)
      let digits = label.prefix { $0.isNumber || $0 == "." }
      guard let bin = Double(digits) else { return nil }
      let watts = label.hasSuffix("mW") ? bin / 1000 : bin
      let time = Double(max(0, library.residency(item, state)))
      total += time
      if state > 0 { weighted += watts * time }
    }
    return total > 0 ? weighted / total : nil
  }
}

private func energyPart(_ channel: String) -> String? {
  // "DIE_0_CPU Energy" on an Ultra.
  if channel == "CPU Energy" || channel.hasSuffix("_CPU Energy") { return "cpu" }
  if channel == "GPU Energy" || channel.hasSuffix("_GPU Energy") { return "gpu" }
  if channel.hasPrefix("ANE") { return "ane" }
  if channel.hasPrefix("DRAM") { return "dram" }
  return nil
}

private func energyScale(_ unit: String) -> Double? {
  switch unit.trimmingCharacters(in: .whitespaces).lowercased() {
  case "mj": 1e-3
  case "uj", "µj": 1e-6
  case "nj": 1e-9
  default: nil
  }
}

/// Speeds in MHz for each state, by core letter, from the power manager's device tree entry.
private func frequencyTables() -> [String: [Double]] {
  var out: [String: [Double]] = [:]
  let keys = ["E": "voltage-states1-sram", "M": "voltage-states22-sram", "P": "voltage-states5-sram", "GPU": "voltage-states9"]
  forEachService("AppleARMIODevice") { entry in
    var name = [CChar](repeating: 0, count: 128)
    guard IORegistryEntryGetName(entry, &name) == KERN_SUCCESS, strcmp(name, "pmgr") == 0 else { return }
    for (part, key) in keys {
      guard let data = property(entry, key) as? Data else { continue }
      let table = data.withUnsafeBytes { raw in
        stride(from: 0, to: raw.count - 7, by: 8).map { Double(raw.loadUnaligned(fromByteOffset: $0, as: UInt32.self)) }
      }
      // Hz up to M3, kHz from M4. A zero entry is the "off" state.
      out[part] = table.filter { $0 > 0 }.map { $0 >= 1e8 ? $0 / 1e6 : $0 / 1e3 }
    }
  }
  return out
}
