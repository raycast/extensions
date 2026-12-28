import Foundation
import IOKit

/// Reads the System Management Controller: named temperatures, fans and total power. Reading needs no extra rights.
/// Port of the read side of Stats' SMC/smc.swift, with sensor names from Modules/Sensors/values.swift (MIT).
final class SMC {
  private var connection: io_connect_t = 0
  private var formats: [String: (size: UInt32, type: UInt32)?] = [:]
  private lazy var sensors = knownSensors().filter { value($0.key) != nil }

  init() {
    let device = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("AppleSMC"))
    guard device != 0 else { return }
    defer { IOObjectRelease(device) }
    if IOServiceOpen(device, mach_task_self_, 0, &connection) != KERN_SUCCESS { connection = 0 }
  }

  deinit { if connection != 0 { IOServiceClose(connection) } }

  func temperatures() -> [Temperature] {
    sensors.compactMap { sensor in
      guard let celsius = value(sensor.key), celsius > 5, celsius < 130 else { return nil }
      return Temperature(name: sensor.name, group: sensor.group, celsius: (celsius * 10).rounded() / 10)
    }
  }

  /// An empty list means there are no fans. A fan that has stopped reports 0 RPM but still has a maximum; one without a
  /// maximum does not exist (fanless MacBook Airs report two of those). Nil means the controller did not answer.
  func fans() -> [Fan]? {
    guard value("#KEY") != nil else { return nil }
    guard let count = value("FNum") else { return [] }
    return (0..<min(Int(count), 10)).compactMap { i in
      guard let max = value("F\(i)Mx"), max > 0, let rpm = value("F\(i)Ac") else { return nil }
      let name = count == 1 ? "Fan" : count == 2 ? ["Left fan", "Right fan"][i] : "Fan \(i + 1)"
      return Fan(name: name, rpm: rpm.rounded(), min: value("F\(i)Mn"), max: max)
    }
  }

  /// The whole machine. Desktops report 0 under the first key and use one of the others.
  func systemWatts() -> Double? {
    ["PSTR", "PDTR", "PD0R"].lazy.compactMap { self.value($0) }.first { $0 > 0 && $0 < 2000 }
  }

  /// Memory power, one key per die. Only newer chips have it.
  func memoryWatts() -> Double? {
    let dies = (1...4).compactMap { value("PZD\($0)") }
    return dies.isEmpty ? nil : dies.reduce(0, +)
  }

  func value(_ key: String) -> Double? {
    guard connection != 0, key.utf8.count == 4 else { return nil }
    guard let format = format(of: key), let b = call(key, command: 5, size: format.size)?.suffix(32).map({ $0 }) else {
      return nil
    }
    let big = UInt16(b[0]) << 8 | UInt16(b[1])
    let type = String(decoding: withUnsafeBytes(of: format.type.bigEndian, Array.init), as: UTF8.self)
    let out: Double
    switch type {
    case "flt ": out = Double(b.withUnsafeBytes { $0.loadUnaligned(as: Float.self) })
    case "ui8 ": out = Double(b[0])
    case "ui16": out = Double(big)
    case "ui32": out = Double(UInt32(big) << 16 | UInt32(b[2]) << 8 | UInt32(b[3]))
    case "fpe2": out = Double(big) / 4
    // Signed fixed point: the last hex digit is the number of fraction bits.
    case let t where t.hasPrefix("sp"):
      guard let bits = t.last?.hexDigitValue else { return nil }
      out = Double(Int16(bitPattern: big)) / Double(1 << bits)
    default: return nil
    }
    return out.isFinite ? out : nil
  }

  private func format(of key: String) -> (size: UInt32, type: UInt32)? {
    if let known = formats[key] { return known }
    let info = call(key, command: 9, size: 0)?.withUnsafeBytes { raw -> (size: UInt32, type: UInt32) in
      (raw.load(fromByteOffset: 28, as: UInt32.self), raw.load(fromByteOffset: 32, as: UInt32.self))
    }
    let usable = info.flatMap { $0.size > 0 && $0.size <= 32 ? $0 : nil }
    formats[key] = .some(usable)
    return usable
  }

  /// One request. The 80-byte C struct is filled by position: key at 0, data size at 28, data type at 32, result at 40,
  /// command at 42, the value itself from 48.
  private func call(_ key: String, command: UInt8, size: UInt32) -> [UInt8]? {
    var input = [UInt8](repeating: 0, count: 80)
    var output = input
    var outputSize = output.count
    input.withUnsafeMutableBytes { raw in
      raw.storeBytes(of: key.utf8.reduce(UInt32(0)) { $0 << 8 | UInt32($1) }, toByteOffset: 0, as: UInt32.self)
      raw.storeBytes(of: size, toByteOffset: 28, as: UInt32.self)
      raw[42] = command
    }
    let result = IOConnectCallStructMethod(connection, 2, input, input.count, &output, &outputSize)
    return result == KERN_SUCCESS && output[40] == 0 ? output : nil
  }
}

private typealias Sensor = (key: String, name: String, group: String)

/// The same key means different cores on different chips, so the list depends on the chip.
private func knownSensors() -> [Sensor] {
  func numbered(_ keys: String, _ name: String, _ group: String) -> [Sensor] {
    keys.split(separator: " ").enumerated().map { (String($1), "\(name) sensor \($0 + 1)", group) }
  }
  func cores(_ e: String = "", _ m: String = "", _ p: String = "") -> [Sensor] {
    numbered(p, hasSuperCores ? "Super core" : "Performance core", "cpu")
      + numbered(m, "Performance core", "cpu") + numbered(e, "Efficiency core", "cpu")
  }
  func gpu(_ keys: String) -> [Sensor] { numbered(keys, "GPU", "gpu") }
  func memory(_ keys: String) -> [Sensor] { numbered(keys, "Memory", "memory") }

  let shared: [Sensor] = [
    ("TaLP", "Airflow left", "other"), ("TaRF", "Airflow right", "other"), ("TA0P", "Ambient", "other"),
    ("TW0P", "Wi-Fi", "other"), ("TL0P", "Display", "other"), ("Tm0P", "Mainboard", "other"),
    ("TTLD", "Thunderbolt left", "other"), ("TTRD", "Thunderbolt right", "other"),
  ]
  let brand = sysctlString("machdep.cpu.brand_string") ?? ""
  let chip = brand.split(separator: " ").dropFirst().first.map(String.init) ?? ""
  let big = brand.hasSuffix("Pro") || brand.hasSuffix("Max") || brand.hasSuffix("Ultra")
  guard brand.hasPrefix("Apple") else {
    return shared + [
      ("TCAD", "CPU package", "cpu"), ("TC0P", "CPU proximity", "cpu"), ("TC0D", "CPU diode", "cpu"),
      ("TC0F", "CPU diode filtered", "cpu"), ("TCGC", "Intel graphics", "gpu"), ("TG0D", "GPU diode", "gpu"),
      ("TGDD", "AMD Radeon", "gpu"), ("TG0P", "GPU proximity", "gpu"), ("TB1T", "Battery", "battery"),
      ("Th1H", "Heatpipe 1", "other"), ("Th2H", "Heatpipe 2", "other"),
    ] + (0..<10).map { ("TC\($0)c", "CPU core \($0 + 1)", "cpu") }
  }
  switch chip {
  case "M1":
    return cores("Tp09 Tp0T", "", "Tp01 Tp05 Tp0D Tp0H Tp0L Tp0P Tp0X Tp0b") + gpu("Tg05 Tg0D Tg0L Tg0T")
      + memory("Tm02 Tm06 Tm08 Tm09") + shared
  case "M2":
    return cores("Tp1h Tp1t Tp1p Tp1l", "", "Tp01 Tp05 Tp09 Tp0D Tp0X Tp0b Tp0f Tp0j") + gpu("Tg0f Tg0j") + shared
  case "M3":
    return cores("Te05 Te0L Te0P Te0S", "", "Tf04 Tf09 Tf0A Tf0B Tf0D Tf0E Tf44 Tf49 Tf4A Tf4B Tf4D Tf4E")
      + gpu("Tf14 Tf18 Tf19 Tf1A Tf24 Tf28 Tf29 Tf2A") + shared
  case "M4":
    return cores("Te05 Te0S Te09 Te0H", "", "Tp01 Tp05 Tp09 Tp0D Tp0V Tp0Y Tp0b Tp0e")
      + gpu((big ? "Tg1U Tg1k" : "Tg0G Tg0H") + " Tg0K Tg0L Tg0d Tg0e Tg0j Tg0k") + memory("Tm0p Tm1p Tm2p") + shared
  case "M5":
    let rest = "Tp0O Tp0R Tp0U Tp0X Tp0a Tp0d Tp0g Tp0j Tp0m Tp0p Tp0u Tp0y"
    return cores(big ? "" : rest, big ? rest : "", "Tp00 Tp04 Tp08 Tp0C Tp0G Tp0K")
      + gpu("Tg0U Tg0X Tg0d Tg0g Tg0j Tg1Y Tg1c Tg1g") + shared
  case "M6":
    return cores(
      "Te07 Te08 Te09 Te0c Te0h Te0i", "Tp0m Tp0L Tp0I Tp0d Tp0E Tp0G Tp0b Tp05", "Tp0j Tp0g Tp09 Tp07")
      + gpu("Tg1e Tg0d Tg0c Tg0b Tg1c Tg1d Tg07 Tg1f Tg09 Tg0a Tg1g Tg1h") + shared
  case "A18":
    return cores("Te05 Te0S", "", "Tp05 Tp0D") + gpu("Tg05 Tg0D Tg0L Tg0e") + shared
  default: return shared
  }
}
