import Foundation

/// What one tick sends. `src/parsers/helper.ts` reads it, so a change here needs one there.
/// A nil field is left out of the JSON: it means "could not be read" or "not due this tick".
struct Frame: Encodable {
  var time: Double
  var host: Host?
  var cores: [Core] = []
  var mhz: [String: Double] = [:]
  var load: [Double]?
  var memory: Memory?
  var volumes: [Volume]?
  var disks: [Disk]?
  var health: [DiskHealth]?
  var network: [Interface]?
  var gpus: [Gpu] = []
  var battery: Battery?
  var watts = Watts()
  var temperatures: [Temperature]?
  var fans: [Fan]?
  var processes: [ProcessRow]?

  init(time: Double) { self.time = time }
}

struct Host: Encodable {
  let version: String
  let hostname: String?
  let chip: String?
  let model: String?
  let kernel: String?
  let arch: String
  let bootAt: Double?
}

struct Core: Encodable {
  let user: UInt64
  let system: UInt64
  let idle: UInt64
  let cluster: String?
}

struct Memory: Encodable {
  let total: UInt64
  let app: UInt64
  let wired: UInt64
  let compressed: UInt64
  let cached: UInt64
  let pressure: Int?
  let swapUsed: UInt64?
  let swapTotal: UInt64?
}

struct Volume: Encodable {
  let mount: String
  let name: String
  let format: String?
  let device: String?
  let total: Int64
  let available: Int64
  let network: Bool
  let image: Bool
  /// Mounted read-only, so being full is not a problem. Never set for "/", which is a sealed snapshot on every Mac.
  let readOnly: Bool
}

struct Disk: Encodable {
  let device: String
  let read: UInt64
  let write: UInt64
  let virtual: Bool
}

struct DiskHealth: Encodable {
  let device: String
  let model: String?
  let celsius: Int?
  let lifePercent: Int
  let sparePercent: Int
  let read: Double
  let written: Double
  let powerCycles: UInt64
  let powerOnHours: UInt64
  let unsafeShutdowns: UInt64
  let mediaErrors: UInt64
  let warning: Int
}

struct Interface: Encodable {
  let name: String
  let rx: UInt64
  let tx: UInt64
}

struct Gpu: Encodable {
  let name: String?
  let cores: Int?
  let usage: Double?
  let renderer: Double?
  let tiler: Double?
  let memoryUsed: UInt64?
  let mhz: Double?
  let fps: Double?
}

struct Battery: Encodable {
  let percent: Double
  let charging: Bool
  let onAc: Bool
  let minutesToEmpty: Int?
  let minutesToFull: Int?
  let cycles: Int?
  let healthPercent: Double?
  let celsius: Double?
  let watts: Double?
  let adapterWatts: Double?
  let systemWatts: Double?
}

struct Watts: Encodable {
  var system: Double?
  var cpu: Double?
  var gpu: Double?
  var ane: Double?
  var dram: Double?
}

struct Temperature: Encodable {
  let name: String
  let group: String
  let celsius: Double
}

struct Fan: Encodable {
  let name: String
  let rpm: Double
  let min: Double?
  let max: Double?
}

struct ProcessRow: Encodable {
  let pid: Int32
  let ppid: Int32
  let name: String
  let user: String
  let cpu: Double
  let memory: UInt64
  var gpu: Double?
  var diskRead: Double?
  var diskWrite: Double?
  var path: String?
}
