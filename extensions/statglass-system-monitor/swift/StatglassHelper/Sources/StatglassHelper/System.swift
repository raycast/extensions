import Darwin
import Foundation
import IOKit

func sysctlString(_ name: String) -> String? {
  var size = 0
  guard sysctlbyname(name, nil, &size, nil, 0) == 0, size > 1 else { return nil }
  var buffer = [UInt8](repeating: 0, count: size)
  guard sysctlbyname(name, &buffer, &size, nil, 0) == 0 else { return nil }
  return String(decoding: buffer.prefix { $0 != 0 }, as: UTF8.self)
}

func sysctlValue<T: BitwiseCopyable>(_ name: String, _ initial: T) -> T? {
  var value = initial
  var size = MemoryLayout<T>.size
  return sysctlbyname(name, &value, &size, nil, 0) == 0 ? value : nil
}

/// Runs `body` for each registry entry of a class, releasing everything afterwards.
func forEachService(_ className: String, _ body: (io_registry_entry_t) -> Void) {
  var iterator: io_iterator_t = 0
  guard IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching(className), &iterator) == KERN_SUCCESS else {
    return
  }
  defer { IOObjectRelease(iterator) }
  while case let entry = IOIteratorNext(iterator), entry != 0 {
    body(entry)
    IOObjectRelease(entry)
  }
}

func property(_ entry: io_registry_entry_t, _ key: String) -> Any? {
  IORegistryEntryCreateCFProperty(entry, key as CFString, kCFAllocatorDefault, 0)?.takeRetainedValue()
}

/// Looks on the entry itself, then its children (or parents).
func searchProperty(_ entry: io_registry_entry_t, _ key: String, parents: Bool = false) -> Any? {
  let options = IOOptionBits(kIORegistryIterateRecursively | (parents ? kIORegistryIterateParents : 0))
  return IORegistryEntrySearchCFProperty(entry, kIOServicePlane, key as CFString, kCFAllocatorDefault, options)
}

func number(_ value: Any?) -> NSNumber? { value as? NSNumber }

func readHost() -> Host {
  let v = ProcessInfo.processInfo.operatingSystemVersion
  let version = v.patchVersion > 0 ? "\(v.majorVersion).\(v.minorVersion).\(v.patchVersion)" : "\(v.majorVersion).\(v.minorVersion)"
  // Not `ProcessInfo.hostName`: that one asks the network, which can take seconds.
  var name = [UInt8](repeating: 0, count: 256)
  let hostname = name.withUnsafeMutableBytes { gethostname($0.baseAddress!.assumingMemoryBound(to: CChar.self), 255) }
  let boot = sysctlValue("kern.boottime", timeval())
  #if arch(arm64)
    let arch = "arm64"
  #else
    let arch = "x86_64"
  #endif
  return Host(
    version: version, hostname: hostname == 0 ? String(decoding: name.prefix { $0 != 0 }, as: UTF8.self) : nil, chip: sysctlString("machdep.cpu.brand_string"),
    model: sysctlString("hw.model"), kernel: sysctlString("kern.osrelease"), arch: arch,
    bootAt: boot.map { Double($0.tv_sec) * 1000 + Double($0.tv_usec) / 1000 })
}

func readLoad() -> [Double]? {
  var values = [Double](repeating: 0, count: 3)
  return getloadavg(&values, 3) == 3 ? values : nil
}

/// The core type behind each letter in the device tree. From M5 on, "P" marks the fastest "Super" cores and "M" the
/// performance cores; before that "P" is performance.
let hasSuperCores = sysctlString("hw.perflevel0.name") == "Super"

func clusterName(_ letter: String) -> String? {
  switch letter {
  case "E": "efficiency"
  case "M": "performance"
  case "P": hasSuperCores ? "super" : "performance"
  default: nil
  }
}

/// Core number to core type, read once: it cannot change while we run.
private let clusters: [Int: String] = {
  var out: [Int: String] = [:]
  forEachService("IOPlatformDevice") { entry in
    guard let data = property(entry, "cluster-type") as? Data, let id = number(property(entry, "logical-cpu-id")) else {
      return
    }
    let letter = String(decoding: data.prefix { $0 != 0 }, as: UTF8.self)
    if let name = clusterName(letter) { out[id.intValue] = name }
  }
  return out
}()

func readCores() -> [Core] {
  var count: natural_t = 0
  var info: processor_info_array_t?
  var infoCount: mach_msg_type_number_t = 0
  let host = mach_host_self()
  defer { mach_port_deallocate(mach_task_self_, host) }
  guard host_processor_info(host, PROCESSOR_CPU_LOAD_INFO, &count, &info, &infoCount) == KERN_SUCCESS, let info else {
    return []
  }
  defer {
    vm_deallocate(
      mach_task_self_, vm_address_t(UInt(bitPattern: info)), vm_size_t(Int(infoCount) * MemoryLayout<integer_t>.stride))
  }
  return (0..<Int(count)).map { core in
    let base = core * Int(CPU_STATE_MAX)
    func state(_ s: Int32) -> UInt64 { UInt64(UInt32(bitPattern: info[base + Int(s)])) }
    return Core(
      user: state(CPU_STATE_USER) + state(CPU_STATE_NICE), system: state(CPU_STATE_SYSTEM), idle: state(CPU_STATE_IDLE),
      cluster: clusters[core])
  }
}

func readMemory() -> Memory? {
  guard let total = sysctlValue("hw.memsize", UInt64(0)) else { return nil }
  var stats = vm_statistics64()
  var count = mach_msg_type_number_t(MemoryLayout<vm_statistics64>.size / MemoryLayout<integer_t>.size)
  let host = mach_host_self()
  defer { mach_port_deallocate(mach_task_self_, host) }
  let result = withUnsafeMutablePointer(to: &stats) {
    $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
      host_statistics64(host, HOST_VM_INFO64, $0, &count)
    }
  }
  guard result == KERN_SUCCESS else { return nil }
  let page = UInt64(getpagesize())
  let purgeable = UInt64(stats.purgeable_count)
  let anonymous = UInt64(stats.internal_page_count)
  let swap = sysctlValue("vm.swapusage", xsw_usage())
  // The same parts Activity Monitor shows.
  return Memory(
    total: total, app: (anonymous > purgeable ? anonymous - purgeable : 0) * page, wired: UInt64(stats.wire_count) * page,
    compressed: UInt64(stats.compressor_page_count) * page,
    cached: (UInt64(stats.external_page_count) + purgeable) * page,
    pressure: sysctlValue("kern.memorystatus_vm_pressure_level", Int32(0)).map(Int.init), swapUsed: swap?.xsu_used,
    swapTotal: swap?.xsu_total)
}

/// 64-bit counters for every interface. `getifaddrs` would be simpler, but its counters wrap at 4 GB.
func readNetwork() -> [Interface]? {
  var mib: [Int32] = [CTL_NET, PF_ROUTE, 0, 0, NET_RT_IFLIST2, 0]
  var size = 0
  guard sysctl(&mib, 6, nil, &size, nil, 0) == 0, size > 0 else { return nil }
  var buffer = [UInt8](repeating: 0, count: size)
  guard sysctl(&mib, 6, &buffer, &size, nil, 0) == 0 else { return nil }
  var out: [Interface] = []
  buffer.withUnsafeBytes { raw in
    var offset = 0
    while offset + MemoryLayout<if_msghdr>.size <= size {
      let header = raw.loadUnaligned(fromByteOffset: offset, as: if_msghdr.self)
      guard header.ifm_msglen > 0 else { break }
      if Int32(header.ifm_type) == RTM_IFINFO2, offset + MemoryLayout<if_msghdr2>.size <= size {
        let info = raw.loadUnaligned(fromByteOffset: offset, as: if_msghdr2.self)
        var name = [CChar](repeating: 0, count: Int(IF_NAMESIZE) + 1)
        if if_indextoname(UInt32(info.ifm_index), &name) != nil {
          out.append(
            Interface(
              name: String(decoding: name.prefix { $0 != 0 }.map { UInt8(bitPattern: $0) }, as: UTF8.self),
              rx: info.ifm_data.ifi_ibytes, tx: info.ifm_data.ifi_obytes))
        }
      }
      offset += Int(header.ifm_msglen)
    }
  }
  return out
}

func readBattery() -> Battery? {
  var out: Battery?
  forEachService("AppleSmartBattery") { entry in
    guard out == nil, property(entry, "BatteryInstalled") as? Bool != false,
      let now = number(property(entry, "CurrentCapacity"))?.doubleValue,
      let full = number(property(entry, "MaxCapacity"))?.doubleValue, full > 0
    else { return }
    let data = property(entry, "BatteryData") as? [String: Any]
    func int(_ key: String) -> Int? { (number(property(entry, key)) ?? number(data?[key]))?.intValue }
    // 65535 means macOS has not worked it out yet.
    func minutes(_ key: String) -> Int? { int(key).flatMap { $0 >= 0 && $0 < 65535 ? $0 : nil } }
    let charging = property(entry, "IsCharging") as? Bool ?? false
    let onAc = property(entry, "ExternalConnected") as? Bool ?? false
    let capacity = int("AppleRawMaxCapacity") ?? int("NominalChargeCapacity")
    let design = int("DesignCapacity")
    let volts = int("Voltage").map { Double($0) / 1000 }
    let amps = int("Amperage").map { Double($0) / 1000 }
    let load = number((property(entry, "PowerTelemetryData") as? [String: Any])?["SystemLoad"])?.doubleValue
    let adapter = number((property(entry, "AdapterDetails") as? [String: Any])?["Watts"])?.doubleValue
    out = Battery(
      percent: min(100, now / full * 100), charging: charging, onAc: onAc,
      minutesToEmpty: !onAc ? minutes("AvgTimeToEmpty") : nil, minutesToFull: charging ? minutes("AvgTimeToFull") : nil,
      cycles: int("CycleCount"),
      healthPercent: capacity.flatMap { c in design.flatMap { $0 > 0 ? min(100, Double(c) / Double($0) * 100) : nil } },
      celsius: int("Temperature").map { Double($0) / 100 }, watts: volts.flatMap { v in amps.map { v * $0 } },
      adapterWatts: onAc ? adapter.flatMap { $0 > 0 ? $0 : nil } : nil,
      systemWatts: load.flatMap { $0 > 0 ? $0 / 1000 : nil })
  }
  return out
}
