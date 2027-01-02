import ApplicationServices
import Foundation
import RaycastSwiftMacros

/// Makes sure the counter runs. Does nothing if it already does, so it's safe to call often.
/// - Returns: "running" or "needs-permission".
@raycast
func startCounter(database: String, marker: String, askForPermission: Bool) throws -> String {
    guard CGPreflightListenEventAccess() || AXIsProcessTrusted() else {
        if askForPermission { CGRequestListenEventAccess() }
        return "needs-permission"
    }

    let lock = Lock.path(for: database)
    if let owner = Lock.owner(of: lock) {
        if owner.build == Lock.currentBuild() { return "running" }
        try stop(owner, lock) // left over from before an update
    }

    let errors = URL(fileURLWithPath: marker).deletingLastPathComponent().appendingPathComponent("counter-error.txt")
    FileManager.default.createFile(atPath: errors.path, contents: nil)

    let encoder = JSONEncoder()
    let arguments = try [
        encoder.encode(database), encoder.encode(marker), encoder.encode(Int(raycastProcess())),
    ].map { String(decoding: $0, as: UTF8.self) }
    let worker = Process()
    worker.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
    worker.arguments = ["runCounter"] + arguments
    worker.standardInput = FileHandle.nullDevice
    worker.standardOutput = FileHandle.nullDevice
    worker.standardError = try FileHandle(forWritingTo: errors)
    try worker.run()

    for _ in 0..<50 {
        if Lock.owner(of: lock) != nil { return "running" }
        if !worker.isRunning { break }
        usleep(100_000)
    }
    if Lock.owner(of: lock) != nil { return "running" } // another command was quicker
    if worker.isRunning { worker.terminate() }
    let reason = (try? String(contentsOf: errors, encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
    throw CounterError(reason.flatMap { $0.isEmpty ? nil : $0 } ?? "The counter didn't start")
}

@raycast
func stopCounter(database: String) throws {
    let lock = Lock.path(for: database)
    if let owner = Lock.owner(of: lock) { try stop(owner, lock) }
}

/// The counter itself. `startCounter` runs this in a process of its own, which ends when Raycast
/// quits, when counting is switched off, or when the extension is removed.
@raycast
func runCounter(database: String, marker: String, raycast: Int) throws {
    guard let lock = Lock.take(Lock.path(for: database)) else { return }
    try blockNetwork()
    let counter = try Counter(database: database, marker: marker, raycast: pid_t(raycast))
    try counter.run { Lock.sign(lock) }
}

private func stop(_ owner: Lock.Owner, _ lock: String) throws {
    kill(owner.pid, SIGTERM)
    for _ in 0..<50 {
        if Lock.owner(of: lock)?.pid != owner.pid { return }
        usleep(100_000)
    }
    throw CounterError("The running counter didn't stop")
}

/// Raycast starts the process that starts this one, so it is the last parent before launchd.
private func raycastProcess() -> pid_t {
    var process = getppid()
    while let next = parent(of: process), next > 1 { process = next }
    return process
}

private func parent(of process: pid_t) -> pid_t? {
    var info = kinfo_proc()
    var size = MemoryLayout<kinfo_proc>.stride
    var name = [CTL_KERN, KERN_PROC, KERN_PROC_PID, process]
    guard sysctl(&name, u_int(name.count), &info, &size, nil, 0) == 0, size > 0 else { return nil }
    return info.kp_eproc.e_ppid
}
