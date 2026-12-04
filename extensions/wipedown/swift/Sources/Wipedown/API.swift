// The functions TypeScript calls (through `import { … } from "swift:../../swift"`).
//
// Each call from TypeScript runs this binary once and waits for it to exit, but a clean has to keep
// running after the Raycast command returns. So `launchEngine` starts the same binary again as
// `runEngine`, detached and with its output discarded, and reports whether it stopped right away.

import AppKit
import ApplicationServices
import RaycastSwiftMacros

/// Whether Raycast (this process's responsible app) may install the input lock.
@raycast func hasAccessibility() -> Bool {
    AXIsProcessTrusted()
}

/// Starts a clean (or the theme browser) in its own process. Returns -1 once it is running, or the
/// engine's exit code if it stopped within 0.7 s (3 = another Wipedown is running, 1 = no access).
@raycast func launchEngine(arguments: [String]) async throws -> Int {
    let pid = try spawnSelf(["runEngine", json(arguments)])
    for _ in 0..<14 {
        try? await Task.sleep(nanoseconds: 50_000_000)
        var status: Int32 = 0
        if waitpid(pid, &status, WNOHANG) == pid {
            return (status & 0x7f) == 0 ? Int((status >> 8) & 0xff) : 1
        }
    }
    return -1
}

/// The engine process. Only started by `launchEngine`; runs until the clean ends, then exits.
///
/// The generated entry point calls this from a job on the main dispatch queue. Running the AppKit
/// loop right there would block that queue, and the signal handlers and timers scheduled on it
/// would never fire. A run-loop block starts the loop outside of any dispatch job instead.
@raycast func runEngine(arguments: [String]) async {
    CFRunLoopPerformBlock(CFRunLoopGetMain(), CFRunLoopMode.commonModes.rawValue) {
        engineMain(arguments)
    }
    CFRunLoopWakeUp(CFRunLoopGetMain())
    while true {
        try? await Task.sleep(nanoseconds: 86_400 * 1_000_000_000)
    }
}

// MARK: - spawning

private let executablePath = URL(fileURLWithPath: Bundle.main.executablePath ?? CommandLine.arguments[0])
    .resolvingSymlinksInPath().path

/// The generated entry point decodes every argument after the function name as JSON.
private func json(_ value: [String]) -> String {
    String(decoding: (try? JSONEncoder().encode(value)) ?? Data("[]".utf8), as: UTF8.self)
}

private struct SpawnError: LocalizedError {
    let code: Int32
    var errorDescription: String? { "Could not start the Wipedown engine (\(String(cString: strerror(code))))." }
}

/// Own session, so it outlives this call, and stdio on /dev/null, so the caller (which reads this
/// process's output until the pipe closes) isn't kept waiting. The child inherits Raycast as its
/// responsible process, so it uses Raycast's Accessibility permission.
private func spawnSelf(_ arguments: [String]) throws -> pid_t {
    var attributes: posix_spawnattr_t?
    posix_spawnattr_init(&attributes)
    defer { posix_spawnattr_destroy(&attributes) }
    posix_spawnattr_setflags(&attributes, Int16(POSIX_SPAWN_SETSID | POSIX_SPAWN_CLOEXEC_DEFAULT))

    var actions: posix_spawn_file_actions_t?
    posix_spawn_file_actions_init(&actions)
    defer { posix_spawn_file_actions_destroy(&actions) }
    posix_spawn_file_actions_addopen(&actions, 0, "/dev/null", O_RDONLY, 0)
    posix_spawn_file_actions_addopen(&actions, 1, "/dev/null", O_WRONLY, 0)
    posix_spawn_file_actions_addopen(&actions, 2, "/dev/null", O_WRONLY, 0)

    var argv: [UnsafeMutablePointer<CChar>?] = ([executablePath] + arguments).map { strdup($0) } + [nil]
    defer { argv.forEach { free($0) } }

    var pid: pid_t = 0
    let result = posix_spawn(&pid, executablePath, &actions, &attributes, &argv, environ)
    guard result == 0 else { throw SpawnError(code: result) }
    return pid
}
