import AppKit
import ApplicationServices
import Darwin

/// The files the hider and the extension share, in a folder of the extension's support directory.
struct HiderFiles {
    let directory: URL

    init(supportPath: String) {
        directory = URL(fileURLWithPath: supportPath, isDirectory: true).appendingPathComponent("hider", isDirectory: true)
    }

    init(directory: String) {
        self.directory = URL(fileURLWithPath: directory, isDirectory: true)
    }

    var lock: URL { directory.appendingPathComponent("hider.lock") }
    var pid: URL { directory.appendingPathComponent("hider.pid") }
    var status: URL { directory.appendingPathComponent("status.json") }
    var log: URL { directory.appendingPathComponent("hider.log") }
    var config: URL { directory.appendingPathComponent("config.json") }
    /// Written by Show Protection Icon: no hider may run while it exists, whoever starts one.
    var stopped: URL { directory.appendingPathComponent("stopped") }
    var isStopped: Bool { FileManager.default.fileExists(atPath: stopped.path) }

    func prepare() throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }
}

/// What the extension writes for the hider to read.
struct HiderConfig: Codable {
    /// Move the items before the plain symbol over it, so no gap is left. On unless turned off.
    var closeGap: Bool?
}

/// What the hider writes for the extension to read.
struct HiderStatusFile: Codable {
    var pid: Int32
    var status: Hider.Status
    var startedAt: Double
    var updatedAt: Double
    /// False until the hider has looked at the menu bar once.
    var settled: Bool?
}

struct HiderError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

// MARK: - The background process

/// The long-running process that keeps the covers on screen. It is this same executable, started again by
/// `HiderProcess.start` in a session of its own so that it outlives the Raycast command that started it.
@MainActor
enum HiderDaemon {
    private static var hider: Hider?
    private static var heartbeat: Timer?
    private static var signalSources: [DispatchSourceSignal] = []
    private static var lockFD: Int32 = -1
    private static var startedAt = Date()
    private static var raycastMissingSince: Date?
    private static var executableIdentity: FileIdentity?

    static func run(files: HiderFiles) -> Never {
        do { try files.prepare() } catch {
            fail("Could not create \(files.directory.path): \(error.localizedDescription)")
        }
        // Only one hider at a time. The lock is released by the system when this process ends, however it ends.
        lockFD = open(files.lock.path, O_CREAT | O_RDWR | O_CLOEXEC, S_IRUSR | S_IWUSR)
        guard lockFD >= 0 else { fail("Could not open the lock file.") }
        guard flock(lockFD, LOCK_EX | LOCK_NB) == 0 else { exit(EXIT_SUCCESS) }
        // Show Protection Icon ran after whatever started this one.
        if files.isStopped { exit(EXIT_SUCCESS) }
        try? "\(getpid())".write(to: files.pid, atomically: true, encoding: .utf8)
        executableIdentity = Bundle.main.executablePath.flatMap(FileIdentity.init(path:))

        for sig in [SIGTERM, SIGINT, SIGHUP] {
            signal(sig, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: sig, queue: .main)
            // No `assumeIsolated` here: Swift 6.3 fails to type-check it around a function that never returns.
            source.setEventHandler { quit(files: files) }
            source.resume()
            signalSources.append(source)
        }

        // `kill -USR1 <pid>` writes diagnostics.txt next to the status, for troubleshooting.
        signal(SIGUSR1, SIG_IGN)
        let diagnose = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .main)
        diagnose.setEventHandler {
            MainActor.assumeIsolated {
                try? IconFinder.diagnostics().write(to: files.directory.appendingPathComponent("diagnostics.txt"), atomically: true, encoding: .utf8)
            }
        }
        diagnose.resume()
        signalSources.append(diagnose)

        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)

        readConfig(files: files)
        let hider = Hider()
        hider.onChange = { _ in writeStatus(files: files) }
        self.hider = hider
        hider.start()
        writeStatus(files: files)

        let timer = Timer(timeInterval: 2, repeats: true) { _ in
            MainActor.assumeIsolated { tick(files: files) }
        }
        timer.tolerance = 0.5
        RunLoop.main.add(timer, forMode: .common)
        heartbeat = timer

        app.run()
        quit(files: files)
    }

    private static func tick(files: HiderFiles) {
        if files.isStopped { quit(files: files) }
        readConfig(files: files)
        writeStatus(files: files)
        // The extension was updated: hand over to the new copy. Removed: stop.
        if let identity = executableIdentity, let path = Bundle.main.executablePath, identity != FileIdentity(path: path) {
            relaunch(executable: path, files: files)
        }
        // The covers belong to Raycast's extension, so they go when Raycast does.
        let raycastIsRunning = NSWorkspace.shared.runningApplications.contains {
            $0.bundleIdentifier?.hasPrefix("com.raycast.macos") == true
        }
        if raycastIsRunning {
            raycastMissingSince = nil
        } else if let since = raycastMissingSince {
            if Date().timeIntervalSince(since) > 30 { quit(files: files) }
        } else {
            raycastMissingSince = Date()
        }
    }

    private static func relaunch(executable: String, files: HiderFiles) -> Never {
        guard FileIdentity(path: executable) != nil else { quit(files: files) }
        // Let the new copy take the lock. If another one takes it first, the new copy steps aside.
        flock(lockFD, LOCK_UN)
        close(lockFD)
        _ = try? HiderProcess.spawn(executable: executable, files: files)
        exit(EXIT_SUCCESS)
    }

    /// The extension's preferences, written by its commands.
    private static func readConfig(files: HiderFiles) {
        guard let data = try? Data(contentsOf: files.config),
              let config = try? JSONDecoder().decode(HiderConfig.self, from: data) else { return }
        CoverWindow.closesGap = config.closeGap ?? true
    }

    private static func writeStatus(files: HiderFiles) {
        guard let hider else { return }
        let file = HiderStatusFile(pid: getpid(), status: hider.status,
                                   startedAt: startedAt.timeIntervalSince1970 * 1000,
                                   updatedAt: Date().timeIntervalSince1970 * 1000, settled: hider.hasAnswered)
        guard let data = try? JSONEncoder().encode(file) else { return }
        try? data.write(to: files.status, options: .atomic)
    }

    nonisolated private static func quit(files: HiderFiles) -> Never {
        try? FileManager.default.removeItem(at: files.status)
        try? FileManager.default.removeItem(at: files.pid)
        exit(EXIT_SUCCESS)
    }

    private static func fail(_ message: String) -> Never {
        FileHandle.standardError.write(Data((message + "\n").utf8))
        exit(EXIT_FAILURE)
    }
}

/// Tells a file apart from the one that replaces it.
struct FileIdentity: Equatable {
    let inode: UInt64
    let modified: Int

    init?(path: String) {
        var info = stat()
        guard stat(path, &info) == 0 else { return nil }
        inode = UInt64(info.st_ino)
        modified = info.st_mtimespec.tv_sec
    }
}

// MARK: - Managing the background process from a Raycast command

enum HiderProcess {
    /// The pid of the hider, or nil when none is running.
    static func runningPID(files: HiderFiles) -> Int32? {
        let fd = open(files.lock.path, O_RDWR | O_CLOEXEC)
        guard fd >= 0 else { return nil }
        defer { close(fd) }
        if flock(fd, LOCK_EX | LOCK_NB) == 0 {
            flock(fd, LOCK_UN)
            return nil
        }
        guard errno == EWOULDBLOCK else { return nil }
        let text = (try? String(contentsOf: files.pid, encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.flatMap { Int32($0) } ?? -1
    }

    static func readStatus(files: HiderFiles) -> HiderStatusFile? {
        guard let data = try? Data(contentsOf: files.status) else { return nil }
        return try? JSONDecoder().decode(HiderStatusFile.self, from: data)
    }

    /// Starts the hider if it isn't running, and waits until it is.
    static func start(files: HiderFiles) throws {
        try files.prepare()
        // Show Protection Icon wins over a background start that was already on its way.
        if files.isStopped { return }
        if runningPID(files: files) != nil { return }
        guard let executable = Bundle.main.executablePath else { throw HiderError(message: "Could not find the hider executable.") }

        let pid = try spawn(executable: executable, files: files)

        // Wait for it to take the lock and look at the menu bar once, or to fail.
        let deadline = Date().addingTimeInterval(5)
        while Date() < deadline {
            if let running = runningPID(files: files) {
                let settle = Date().addingTimeInterval(3)
                while Date() < settle, readStatus(files: files).map({ $0.pid != running || $0.settled != true }) ?? true {
                    usleep(50_000)
                }
                return
            }
            var status: Int32 = 0
            if waitpid(pid, &status, WNOHANG) == pid {
                // Another hider won the race, which is fine.
                if runningPID(files: files) != nil { return }
                let log = (try? String(contentsOf: files.log, encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                throw HiderError(message: log.isEmpty ? "The hider stopped right after starting." : log)
            }
            usleep(50_000)
        }
        throw HiderError(message: "The hider took too long to start.")
    }

    /// Starts `runHider` from `executable` in a session of its own, so that it outlives the process that starts it.
    /// macOS still counts it as part of Raycast for Accessibility access.
    @discardableResult
    static func spawn(executable: String, files: HiderFiles) throws -> pid_t {
        // The generated entry point reads the function name, then each argument as JSON.
        let directoryArgument = String(decoding: try JSONEncoder().encode(files.directory.path), as: UTF8.self)
        let arguments = [executable, "runHider", directoryArgument]

        var actions: posix_spawn_file_actions_t?
        posix_spawn_file_actions_init(&actions)
        defer { posix_spawn_file_actions_destroy(&actions) }
        posix_spawn_file_actions_addopen(&actions, 0, "/dev/null", O_RDONLY, 0)
        posix_spawn_file_actions_addopen(&actions, 1, files.log.path, O_WRONLY | O_CREAT | O_TRUNC, S_IRUSR | S_IWUSR)
        posix_spawn_file_actions_adddup2(&actions, 1, 2)

        var attributes: posix_spawnattr_t?
        posix_spawnattr_init(&attributes)
        defer { posix_spawnattr_destroy(&attributes) }
        // A session of its own, so it outlives the command, and none of Raycast's open files.
        posix_spawnattr_setflags(&attributes, Int16(POSIX_SPAWN_SETSID | POSIX_SPAWN_CLOEXEC_DEFAULT | POSIX_SPAWN_SETSIGDEF | POSIX_SPAWN_SETSIGMASK))
        var noSignals = sigset_t()
        sigemptyset(&noSignals)
        posix_spawnattr_setsigmask(&attributes, &noSignals)
        var allSignals = sigset_t()
        sigfillset(&allSignals)
        posix_spawnattr_setsigdefault(&attributes, &allSignals)

        let argv: [UnsafeMutablePointer<CChar>?] = arguments.map { strdup($0) } + [nil]
        defer { argv.forEach { free($0) } }
        var pid: pid_t = 0
        let result = posix_spawn(&pid, executable, &actions, &attributes, argv, environ)
        guard result == 0 else { throw HiderError(message: "Could not start the hider: \(String(cString: strerror(result)))") }
        return pid
    }

    /// Stops the hider, if one is running.
    static func stop(files: HiderFiles) throws {
        guard let pid = runningPID(files: files) else { return }
        guard pid > 1 else { throw HiderError(message: "The hider is running, but its process ID is unknown.") }
        kill(pid, SIGTERM)
        for _ in 0..<40 {
            if runningPID(files: files) == nil { return }
            usleep(50_000)
        }
        kill(pid, SIGKILL)
        for _ in 0..<20 {
            if runningPID(files: files) == nil { return }
            usleep(50_000)
        }
        throw HiderError(message: "The hider did not stop.")
    }
}
