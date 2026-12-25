import Foundation

struct CounterError: Error, CustomStringConvertible {
    let description: String

    init(_ description: String) {
        self.description = description
    }
}

/// Makes sure that only one counter runs, and tells the extension which one that is.
/// macOS releases the lock when its owner ends, even after a crash.
enum Lock {
    struct Owner {
        let pid: pid_t
        /// Which build of the helper it runs, so that an updated extension replaces it.
        let build: String
    }

    static func path(for database: String) -> String {
        URL(fileURLWithPath: database).deletingLastPathComponent().appendingPathComponent("counter.lock").path
    }

    /// Takes the lock until this process ends. Returns nil if another counter has it.
    static func take(_ path: String) -> Int32? {
        let file = open(path, O_RDWR | O_CREAT, S_IRUSR | S_IWUSR)
        guard file >= 0 else { return nil }
        for _ in 0..<10 { // `owner(of:)` can hold it for an instant
            if flock(file, LOCK_EX | LOCK_NB) == 0 {
                ftruncate(file, 0)
                return file
            }
            usleep(100_000)
        }
        close(file)
        return nil
    }

    /// Signs the lock. Done only once the counter is really counting.
    static func sign(_ file: Int32) {
        let text = "\(getpid()) \(currentBuild())"
        _ = text.withCString { pwrite(file, $0, strlen($0), 0) }
    }

    /// The counter that is running now, if there is one and it is counting.
    static func owner(of path: String) -> Owner? {
        let file = open(path, O_RDONLY)
        guard file >= 0 else { return nil }
        defer { close(file) }
        if flock(file, LOCK_SH | LOCK_NB) == 0 { return nil } // nobody has it
        var bytes = [UInt8](repeating: 0, count: 128)
        let length = pread(file, &bytes, bytes.count, 0)
        guard length > 0 else { return nil }
        let parts = String(decoding: bytes[0..<length], as: UTF8.self).split(separator: " ")
        guard parts.count == 2, let pid = pid_t(String(parts[0])), pid > 1 else { return nil }
        return Owner(pid: pid, build: String(parts[1]))
    }

    static func currentBuild() -> String {
        var info = stat()
        guard stat(CommandLine.arguments[0], &info) == 0 else { return "unknown" }
        return "\(info.st_size)-\(info.st_mtimespec.tv_sec)"
    }
}
