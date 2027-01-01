import Darwin
import Foundation

/// Lists processes. macOS lets us measure our own user's processes exactly; the rest come from `ps`, which may read them all.
final class ProcessReader {
  private struct Counters {
    let cpu: UInt64
    let read: UInt64
    let write: UInt64
    let start: UInt64
  }

  private var previous: (time: UInt64, processes: [Int32: Counters], gpu: [UInt64: (pid: Int32, time: UInt64)])?
  private var paths: [Int32: (start: UInt64, path: String)] = [:]
  private let tickToNs: Double = {
    var base = mach_timebase_info_data_t()
    mach_timebase_info(&base)
    return Double(base.numer) / Double(base.denom)
  }()

  /// The busiest and the biggest processes, at most `limit`. Nil when `ps` could not run.
  func read(limit: Int) -> [ProcessRow]? {
    guard let listed = list() else { return nil }
    let now = clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)
    let gpuNow = readGpuClients()
    var counters: [Int32: Counters] = [:]
    let before = previous
    let ns = before.map { Double(now - $0.time) } ?? 0

    var gpu: [Int32: Double] = [:]
    if let before, ns > 0 {
      for (id, client) in gpuNow {
        guard let old = before.gpu[id], old.pid == client.pid, client.time >= old.time else { continue }
        gpu[client.pid, default: 0] += Double(client.time - old.time) / ns * 100
      }
    }

    var rows: [ProcessRow] = []
    for p in listed {
      var row = ProcessRow(pid: p.pid, ppid: p.ppid, name: p.name, user: p.user, cpu: p.cpu, memory: p.rss)
      row.gpu = gpu[p.pid]
      if let usage = usage(p.pid) {
        let c = Counters(
          cpu: usage.ri_user_time + usage.ri_system_time, read: usage.ri_diskio_bytesread,
          write: usage.ri_diskio_byteswritten, start: usage.ri_proc_start_abstime)
        counters[p.pid] = c
        var cpu = p.cpu
        // The start time guards against a reused process ID.
        if let old = before?.processes[p.pid], old.start == c.start, ns > 0, c.cpu >= old.cpu {
          cpu = Double(c.cpu - old.cpu) * tickToNs / ns * 100
          if c.read >= old.read { row.diskRead = Double(c.read - old.read) / ns * 1e9 }
          if c.write >= old.write { row.diskWrite = Double(c.write - old.write) / ns * 1e9 }
        }
        // The footprint is what Activity Monitor calls Memory.
        row = ProcessRow(
          pid: p.pid, ppid: p.ppid, name: p.name, user: p.user, cpu: cpu, memory: usage.ri_phys_footprint, gpu: row.gpu,
          diskRead: row.diskRead, diskWrite: row.diskWrite)
      }
      rows.append(row)
    }
    previous = (now, counters, gpuNow)

    var top = pick(rows, limit)
    for i in top.indices { top[i].path = path(top[i].pid, start: counters[top[i].pid]?.start ?? 0) }
    return top
  }

  /// Takes turns between the orders a list can be sorted by, so the top of each one is always there.
  private func pick(_ rows: [ProcessRow], _ limit: Int) -> [ProcessRow] {
    guard rows.count > limit else { return rows.sorted { $0.cpu > $1.cpu } }
    let disk = { (r: ProcessRow) in (r.diskRead ?? 0) + (r.diskWrite ?? 0) }
    let orders = [
      rows.sorted { $0.cpu > $1.cpu }, rows.sorted { $0.memory > $1.memory }, rows.sorted { ($0.gpu ?? 0) > ($1.gpu ?? 0) },
      rows.sorted { disk($0) > disk($1) },
    ]
    var seen = Set<Int32>()
    var out: [ProcessRow] = []
    for place in rows.indices {
      for order in orders where out.count < limit && seen.insert(order[place].pid).inserted { out.append(order[place]) }
      if out.count >= limit { break }
    }
    return out.sorted { $0.cpu > $1.cpu }
  }

  private func usage(_ pid: Int32) -> rusage_info_v4? {
    var info = rusage_info_v4()
    let result = withUnsafeMutablePointer(to: &info) {
      $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V4, $0) }
    }
    return result == 0 ? info : nil
  }

  private func path(_ pid: Int32, start: UInt64) -> String? {
    if start != 0, let known = paths[pid], known.start == start { return known.path }
    var buffer = [UInt8](repeating: 0, count: 4 * Int(MAXPATHLEN))
    let length = proc_pidpath(pid, &buffer, UInt32(buffer.count))
    guard length > 0 else { return nil }
    let path = String(decoding: buffer.prefix(Int(length)), as: UTF8.self)
    if start != 0 { paths[pid] = (start, path) }
    return path
  }

  private typealias Listed = (pid: Int32, ppid: Int32, cpu: Double, rss: UInt64, user: String, name: String)

  private func list() -> [Listed]? {
    let ps = Process()
    let pipe = Pipe()
    ps.executableURL = URL(fileURLWithPath: "/bin/ps")
    ps.arguments = ["-Aceo", "pid=,ppid=,pcpu=,rss=,user=,comm="]
    // A fixed locale: some write the CPU figure with a comma.
    ps.environment = ["LC_ALL": "C"]
    ps.standardOutput = pipe
    ps.standardError = FileHandle.nullDevice
    guard (try? ps.run()) != nil else { return nil }
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    ps.waitUntilExit()
    return String(decoding: data, as: UTF8.self).split(separator: "\n").compactMap { line in
      let f = line.split(separator: " ", maxSplits: 5, omittingEmptySubsequences: true)
      guard f.count == 6, let pid = Int32(f[0]), let ppid = Int32(f[1]), let cpu = Double(f[2]), let rss = UInt64(f[3]),
        pid != ps.processIdentifier
      else { return nil }
      return (pid, ppid, cpu, rss * 1024, String(f[4]), f[5].trimmingCharacters(in: .whitespaces))
    }
  }
}
