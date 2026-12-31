import Foundation
import Darwin
import RaycastSwiftMacros

@_silgen_name("responsibility_get_pid_responsible_for_pid")
private func responsibility_get_pid_responsible_for_pid(_ pid: pid_t) -> pid_t

struct MacProcessMetric: Codable, Sendable {
  let pid: Int32
  let memKiB: Int?
  let responsiblePid: Int32?
}

private func physicalFootprintKiB(_ pid: pid_t) -> Int? {
  var info = rusage_info_v4()
  let status = withUnsafeMutablePointer(to: &info) { pointer in
    pointer.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { rusagePointer in
      proc_pid_rusage(pid, RUSAGE_INFO_V4, rusagePointer)
    }
  }
  guard status == 0, info.ri_phys_footprint > 0 else {
    return nil
  }
  return Int((info.ri_phys_footprint + 512) / 1024)
}

@raycast func getMacProcessMetrics(pids: [Int32]) -> [MacProcessMetric] {
  pids.map { pid in
    let responsible = responsibility_get_pid_responsible_for_pid(pid)
    return MacProcessMetric(
      pid: pid,
      memKiB: physicalFootprintKiB(pid),
      responsiblePid: responsible > 1 ? responsible : nil
    )
  }
}
