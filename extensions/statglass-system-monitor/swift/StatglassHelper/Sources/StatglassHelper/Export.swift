import CoreGraphics
import Darwin
import Foundation
import RaycastSwiftMacros

/// One frame, for hosts where streaming does not work.
@raycast func sampleOnce(processLimit: Int) -> String {
  let collector = Collector(processLimit: processLimit)
  usleep(400_000)
  return encode(collector.next())
}

/// Prints one JSON line per tick, then exits. The tick limit means a forgotten stream always ends by itself.
@raycast func streamSamples(intervalMs: Int, ticks: Int, processLimit: Int) -> String {
  let collector = Collector(processLimit: processLimit)
  let parent = getppid()
  let interval = Double(max(250, intervalMs)) / 1000
  // Rates need something to compare with, so the first frame waits a moment instead of reporting nothing.
  usleep(250_000)
  let start = Date().timeIntervalSince1970
  for tick in 0..<max(1, min(ticks, 600)) {
    // The launcher quit, so nobody is reading.
    if getppid() != parent { break }
    autoreleasepool { writeLine(encode(collector.next())) }
    let wait = start + Double(tick + 1) * interval - Date().timeIntervalSince1970
    if wait > 0 && tick + 1 < ticks { usleep(UInt32(wait * 1_000_000)) }
  }
  return "done"
}

/// Reads every source once per tick, and the slow ones less often.
final class Collector {
  private let processLimit: Int
  private let temperatures = TemperatureReader()
  private let smc = SMC()
  private let report = EnergyReport()
  private let processes = ProcessReader()
  private var tick = 0

  init(processLimit: Int) {
    self.processLimit = max(0, min(processLimit, 2000))
    if self.processLimit > 0 { _ = processes.read(limit: self.processLimit) }
    _ = report.read()
  }

  func next() -> Frame {
    defer { tick += 1 }
    let slow = tick % 10 == 0
    var frame = Frame(time: Date().timeIntervalSince1970 * 1000)
    if slow {
      frame.host = readHost()
      frame.volumes = readVolumes()
      frame.health = readDiskHealth()
    }
    frame.cores = readCores()
    frame.load = readLoad()
    frame.memory = readMemory()
    frame.disks = readDisks()
    frame.network = readNetwork()
    frame.battery = readBattery()

    let energy = report.read()
    frame.mhz = energy.mhz
    frame.watts = energy.watts
    if frame.watts.dram == nil { frame.watts.dram = smc.memoryWatts() }
    frame.watts.system = smc.systemWatts() ?? frame.battery?.systemWatts
    frame.gpus = readGpus(active: energy.gpuUsage, mhz: energy.gpuMhz, framesPerSecond: energy.framesPerSecond)

    // Sensors and the process list cost more than everything else together, so they take turns.
    if tick == 0 || tick % 2 == 1 {
      var named = smc.temperatures()
      if !named.contains(where: { $0.group == "cpu" }), let die = temperatures.hottestDie() {
        named.insert(Temperature(name: "Chip (hottest)", group: "cpu", celsius: die), at: 0)
      }
      frame.temperatures = named + temperatures.read()
      frame.fans = smc.fans()
    }
    if processLimit > 0 && tick % 2 == 0 { frame.processes = processes.read(limit: processLimit) }
    return frame
  }
}

func encode(_ frame: Frame) -> String {
  let encoder = JSONEncoder()
  encoder.nonConformingFloatEncodingStrategy = .convertToString(positiveInfinity: "", negativeInfinity: "", nan: "")
  guard let data = try? encoder.encode(frame) else { return "{}" }
  return String(decoding: data, as: UTF8.self)
}

/// `print` buffers when stdout is a pipe, so write straight to the descriptor. A closed pipe ends the process (SIGPIPE).
///
/// Tinycast stops reading when a command closes but keeps the pipe open, so a full pipe would hold this process forever.
/// The alarm ends it when nobody has read for ten seconds.
private func writeLine(_ line: String) {
  let bytes = Array((line + "\n").utf8)
  var sent = 0
  alarm(10)
  defer { alarm(0) }
  while sent < bytes.count {
    let n = bytes[sent...].withUnsafeBytes { write(STDOUT_FILENO, $0.baseAddress, $0.count) }
    if n <= 0 { exit(0) }
    sent += n
  }
}

/// Prints "1" when the user starts scrolling and "0" once it stops, for at most `seconds`. Launchers do not report this.
/// It reads only how long ago the last scroll was, which macOS allows without a permission.
@raycast func watchScroll(seconds: Int) -> String {
  let parent = getppid()
  let end = Date().timeIntervalSince1970 + Double(max(1, min(seconds, 60)))
  var last: Bool?
  while Date().timeIntervalSince1970 < end && getppid() == parent {
    let since = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .scrollWheel)
    // The gliding after a swipe sends events too, so this lasts until the content stands still.
    let scrolling = since >= 0 && since < 0.15
    if scrolling != last { writeLine(scrolling ? "1" : "0") }
    last = scrolling
    usleep(20_000)
  }
  return "done"
}
