import AppKit
import Darwin
import FocusCore
import Foundation

@MainActor
final class DaemonIPC {
    let supportURL: URL
    let requestsURL: URL
    let repliesURL: URL
    let eventsURL: URL
    let artCacheURL: URL
    let sessionFileURL: URL
    let healthFileURL: URL
    let lockFileURL: URL
    let pendingFileURL: URL

    private var lockFD: Int32 = -1
    private var dirFD: Int32 = -1
    private var dirSource: DispatchSourceFileSystemObject?
    private var scanTimer: DispatchSourceTimer?
    private let encoder = FocusWire.makeEncoder()
    private let decoder = FocusWire.makeDecoder()

    private var wakePending = false
    private let wakeURL = URL(string: "raycast://extensions/aesadde/deep-work-focus/focus-api")!

    init(supportPath: String) throws {
        self.supportURL = URL(fileURLWithPath: supportPath, isDirectory: true)
        self.requestsURL = supportURL.appendingPathComponent("requests", isDirectory: true)
        self.repliesURL = supportURL.appendingPathComponent("replies", isDirectory: true)
        self.eventsURL = supportURL.appendingPathComponent("events", isDirectory: true)
        self.artCacheURL = supportURL.appendingPathComponent("art-cache", isDirectory: true)
        self.sessionFileURL = supportURL.appendingPathComponent("session.json")
        self.healthFileURL = supportURL.appendingPathComponent("health.json")
        self.lockFileURL = supportURL.appendingPathComponent("engine.lock")
        self.pendingFileURL = supportURL.appendingPathComponent("pending-event.json")

        try ensurePrivateDirectory(supportURL)
        try ensurePrivateDirectory(requestsURL)
        try ensurePrivateDirectory(repliesURL)
        try ensurePrivateDirectory(eventsURL)
        try ensurePrivateDirectory(artCacheURL)
    }

    func acquireExclusiveLock() -> Bool {
        if lockFD >= 0 {
            return true
        }
        let path = lockFileURL.path
        let fd = open(path, O_CREAT | O_RDWR | O_NOFOLLOW | O_CLOEXEC, S_IRUSR | S_IWUSR)
        guard fd >= 0 else {
            return false
        }
        if flock(fd, LOCK_EX | LOCK_NB) != 0 {
            close(fd)
            return false
        }
        let pidStr = "\(ProcessInfo.processInfo.processIdentifier)\n"
        _ = ftruncate(fd, 0)
        _ = pidStr.withCString { ptr in
            write(fd, ptr, strlen(ptr))
        }
        _ = fsync(fd)
        lockFD = fd
        return true
    }

    func releaseLock() {
        if lockFD >= 0 {
            _ = flock(lockFD, LOCK_UN)
            close(lockFD)
            lockFD = -1
        }
    }

    func ensurePrivateDirectory(_ url: URL) throws {
        var st = stat()
        if lstat(url.path, &st) == 0 {
            if (st.st_mode & S_IFMT) == S_IFLNK {
                throw NSError(domain: "DeepWorkFocusIPC", code: 1, userInfo: [NSLocalizedDescriptionKey: "Refusing symlink directory: \(url.path)"])
            }
            if (st.st_mode & S_IFMT) != S_IFDIR {
                throw NSError(domain: "DeepWorkFocusIPC", code: 2, userInfo: [NSLocalizedDescriptionKey: "Path is not directory: \(url.path)"])
            }
            _ = chmod(url.path, S_IRWXU)
            return
        }
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        _ = chmod(url.path, S_IRWXU)
    }

    nonisolated func readDataNoFollow(at url: URL) throws -> Data {
        let fd = open(url.path, O_RDONLY | O_NONBLOCK | O_NOFOLLOW | O_CLOEXEC)
        guard fd >= 0 else {
            throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
        }
        defer { close(fd) }

        var st = stat()
        guard fstat(fd, &st) == 0, (st.st_mode & S_IFMT) == S_IFREG else {
            throw NSError(domain: "DeepWorkFocusIPC", code: 3, userInfo: [NSLocalizedDescriptionKey: "Not a regular file"])
        }
        let maxBytes = 10 * 1024 * 1024
        guard st.st_size >= 0 && st.st_size <= maxBytes else {
            throw NSError(domain: "DeepWorkFocusIPC", code: 4, userInfo: [NSLocalizedDescriptionKey: "File too large"])
        }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 8192)
        while true {
            let n = read(fd, &buffer, buffer.count)
            if n < 0 {
                if errno == EINTR { continue }
                throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
            }
            if n == 0 { break }
            data.append(buffer, count: n)
        }
        return data
    }

    nonisolated func writeAtomicPrivate(_ data: Data, to url: URL) throws {
        let dir = url.deletingLastPathComponent()
        let tempName = ".\(url.lastPathComponent).tmp.\(UUID().uuidString)"
        let tempURL = dir.appendingPathComponent(tempName)

        let fd = open(tempURL.path, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, S_IRUSR | S_IWUSR)
        guard fd >= 0 else {
            throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
        }

        do {
            try data.withUnsafeBytes { rawBuf in
                guard let base = rawBuf.baseAddress else { return }
                var written = 0
                while written < rawBuf.count {
                    let n = write(fd, base.advanced(by: written), rawBuf.count - written)
                    if n < 0 {
                        if errno == EINTR { continue }
                        throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
                    }
                    written += n
                }
            }
            if fsync(fd) != 0 {
                throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
            }
            close(fd)
        } catch {
            close(fd)
            _ = unlink(tempURL.path)
            throw error
        }

        if rename(tempURL.path, url.path) != 0 {
            let err = Int(errno)
            _ = unlink(tempURL.path)
            throw NSError(domain: NSPOSIXErrorDomain, code: err)
        }
    }

    func readSession() -> FocusState? {
        guard let data = try? readDataNoFollow(at: sessionFileURL),
              let decoded = try? decoder.decode(FocusState.self, from: data),
              let valid = try? decoded.validated()
        else {
            return nil
        }
        return valid
    }

    func writeHealth(sessionId: String, now: Int64) {
        let health = FocusHealth(id: sessionId, pid: ProcessInfo.processInfo.processIdentifier, at: now)
        if let data = try? encoder.encode(health) {
            try? writeAtomicPrivate(data, to: healthFileURL)
        }
    }

    /// Persist state and optional durable event via write-ahead pending-event.json record.
    func publishTransition(state: FocusState, event: FocusEventV1?) throws {
        let pending = PendingPublication(v: 1, state: state, event: event)
        let pendingData = try encoder.encode(pending)
        try writeAtomicPrivate(pendingData, to: pendingFileURL)

        try finalizePublication(pending)
    }

    private func readOptional(_ url: URL) throws -> Data? {
        do { return try readDataNoFollow(at: url) }
        catch let error as NSError where error.domain == NSPOSIXErrorDomain && error.code == ENOENT { return nil }
    }

    func replayPendingPublicationIfNeeded() throws {
        // An unreadable or newer snapshot must never be mistaken for idle.
        let current = try readOptional(sessionFileURL).map {
            try decoder.decode(FocusState.self, from: $0).validated()
        }
        guard let data = try readOptional(pendingFileURL) else { return }
        let pending = try decoder.decode(PendingPublication.self, from: data)
        guard pending.v == 1 else { throw FocusWireError.unsupportedVersion(pending.v) }
        let next = try pending.state.validated()
        if let current {
            guard current.id == next.id ? current.rev <= next.rev : current.phase.isTerminal && next.rev == 1
            else { throw FocusWireError.invalidField("pending.state") }
        }
        if let event = try pending.event?.validated() {
            guard event.sessionId == next.id, event.rev == next.rev else {
                throw FocusWireError.invalidField("pending.event")
            }
        }
        try finalizePublication(pending)
    }

    private func finalizePublication(_ pending: PendingPublication) throws {
        let stateData = try encoder.encode(pending.state)
        try writeAtomicPrivate(stateData, to: sessionFileURL)

        if let event = pending.event {
            let eventURL = eventsURL.appendingPathComponent("\(event.eventId).json")
            let eventData = try encoder.encode(event)
            try writeAtomicPrivate(eventData, to: eventURL)
            scheduleRaycastWake()
        }

        guard unlink(pendingFileURL.path) == 0 else { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno)) }
    }

    func hasReply(requestId: String) -> Bool {
        guard FocusWire.isValidUUID(requestId) else { return false }
        let url = repliesURL.appendingPathComponent("\(requestId).json")
        var st = stat()
        return lstat(url.path, &st) == 0 && (st.st_mode & S_IFMT) == S_IFREG
    }

    func writeAck(_ ack: FocusAck) {
        guard FocusWire.isValidUUID(ack.requestId) else { return }
        let url = repliesURL.appendingPathComponent("\(ack.requestId).json")
        if let data = try? encoder.encode(ack) {
            try? writeAtomicPrivate(data, to: url)
        }
    }

    func readRequest(requestId: String) -> Result<FocusRequestV1, FocusFailure> {
        guard FocusWire.isValidUUID(requestId) else {
            return .failure(.invalid)
        }
        let url = requestsURL.appendingPathComponent("\(requestId).json")
        guard let data = try? readDataNoFollow(at: url) else {
            return .failure(.invalid)
        }
        do {
            let decoded = try decoder.decode(FocusRequestV1.self, from: data)
            let valid = try decoded.validated()
            guard valid.requestId == requestId else {
                return .failure(.invalid)
            }
            return .success(valid)
        } catch {
            return .failure(.invalid)
        }
    }

    func unlinkRequest(requestId: String) {
        guard FocusWire.isValidUUID(requestId) else { return }
        let url = requestsURL.appendingPathComponent("\(requestId).json")
        _ = unlink(url.path)
    }

    func pruneOldReplies(maxAgeMs: Int64 = 24 * 60 * 60 * 1000) {
        let cutoff = Date().addingTimeInterval(-Double(maxAgeMs) / 1000.0)
        guard let entries = try? FileManager.default.contentsOfDirectory(
            at: repliesURL,
            includingPropertiesForKeys: [.contentModificationDateKey],
            options: [.skipsHiddenFiles]
        ) else {
            return
        }
        for url in entries where url.pathExtension == "json" {
            let values = try? url.resourceValues(forKeys: [.contentModificationDateKey])
            if let mod = values?.contentModificationDate, mod < cutoff {
                _ = unlink(url.path)
            }
        }
    }

    func startWatchingRequests(onScan: @escaping @MainActor @Sendable () -> Void) {
        stopWatchingRequests()
        let fd = open(requestsURL.path, O_EVTONLY | O_NOFOLLOW | O_CLOEXEC)
        if fd >= 0 {
            dirFD = fd
            let source = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: [.write, .rename, .extend], queue: .main)
            source.setEventHandler {
                Task { @MainActor in onScan() }
            }
            source.setCancelHandler { [fd] in
                close(fd)
            }
            source.resume()
            dirSource = source
        }

        let timer = DispatchSource.makeTimerSource(queue: .main)
        timer.schedule(deadline: .now() + .milliseconds(250), repeating: .milliseconds(250), leeway: .milliseconds(50))
        timer.setEventHandler {
            Task { @MainActor in onScan() }
        }
        timer.resume()
        scanTimer = timer

        Task { @MainActor in onScan() }
    }

    func stopWatchingRequests() {
        scanTimer?.cancel()
        scanTimer = nil
        dirSource?.cancel()
        dirSource = nil
        dirFD = -1
    }

    /// Scans `requests/` in creation-time order (tie by UUID), returning candidate filenames (UUID stems).
    func listPendingRequestIds() -> [String] {
        guard let urls = try? FileManager.default.contentsOfDirectory(
            at: requestsURL,
            includingPropertiesForKeys: [.creationDateKey, .contentModificationDateKey],
            options: [.skipsHiddenFiles]
        ) else {
            return []
        }

        var items: [(id: String, createdAt: TimeInterval)] = []
        for url in urls where url.pathExtension == "json" {
            let stem = url.deletingPathExtension().lastPathComponent
            guard FocusWire.isValidUUID(stem) else { continue }
            let vals = try? url.resourceValues(forKeys: [.creationDateKey, .contentModificationDateKey])
            let ts = vals?.creationDate?.timeIntervalSince1970 ?? vals?.contentModificationDate?.timeIntervalSince1970 ?? 0
            items.append((id: stem, createdAt: ts))
        }

        items.sort { lhs, rhs in
            if lhs.createdAt != rhs.createdAt {
                return lhs.createdAt < rhs.createdAt
            }
            return lhs.id < rhs.id
        }
        return items.map(\.id)
    }

    func scheduleRaycastWake() {
        if wakePending { return }
        wakePending = true
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(150)) { [weak self] in
            guard let self else { return }
            self.wakePending = false
            self.triggerRaycastWakeNow()
        }
    }

    func triggerRaycastWakeNow() {
        guard ProcessInfo.processInfo.environment["DEEP_WORK_FOCUS_TEST_DISABLE_WAKE"] != "1" else { return }
        let config = NSWorkspace.OpenConfiguration()
        config.activates = false
        config.hides = false
        NSWorkspace.shared.open(wakeURL, configuration: config) { _, _ in }
    }
}
