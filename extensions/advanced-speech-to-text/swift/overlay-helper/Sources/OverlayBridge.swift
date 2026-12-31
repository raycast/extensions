import AppKit
import Darwin
import Foundation
import RaycastSwiftMacros

struct DictationHistoryItem: Codable, Identifiable {
    var id: String
    var createdAt: String
    var durationMs: Int
    var cleanText: String
    var rawText: String
    var cleanupStyle: String
    var languageCode: String
    var wordCount: Int
}

private enum OverlayWorkerError: LocalizedError {
    case encodingFailed

    var errorDescription: String? {
        "Unable to encode arguments for the Glass Overlay helper."
    }
}

final class OverlayAppDelegate: NSObject, NSApplicationDelegate {
    private var controller: SessionController?
    private var socketServer: UnixSocketServer?
    private var lockDescriptor: Int32 = -1
    private var loadedSecret: String?
    private var termSignalSource: DispatchSourceSignal?
    private var workspaceTerminationObserver: NSObjectProtocol?
    private var hostWatchdogTimer: Timer?

    func applicationDidFinishLaunching(_ notification: Notification) {
        signal(SIGPIPE, SIG_IGN)

        guard acquireSingleInstanceLock() else {
            NSApp.terminate(nil)
            return
        }

        NSApp.setActivationPolicy(.accessory)
        observeTerminationSignal()
        observeRaycastHostLifecycle()

        let ipcSecret: String
        do {
            try AppPaths.ensureVerifiedPrivateDirectory(at: AppPaths.baseDir)
            ipcSecret = try IPCAuthenticator.loadSecret(from: AppPaths.ipcSecretURL)
            self.loadedSecret = ipcSecret
        } catch {
            logHelper("Refusing to start UnixSocketServer due to IPC auth setup error: \(error.localizedDescription)")
            releaseSingleInstanceLock()
            NSApp.terminate(nil)
            return
        }

        let sessionController = SessionController()
        let server = UnixSocketServer(socketPath: AppPaths.socketPath, expectedSecret: ipcSecret)
        server.onCommand = { [weak sessionController] cmd, reply in
            sessionController?.handleIPC(cmd, reply: reply)
        }

        self.controller = sessionController
        self.socketServer = server

        do {
            try server.start()
            logHelper("Overlay worker started (pid=\(ProcessInfo.processInfo.processIdentifier))")
        } catch {
            logHelper("Failed to start UnixSocketServer: \(error.localizedDescription)")
            releaseSingleInstanceLock()
            NSApp.terminate(nil)
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        hostWatchdogTimer?.invalidate()
        hostWatchdogTimer = nil
        if let obs = workspaceTerminationObserver {
            NSWorkspace.shared.notificationCenter.removeObserver(obs)
            workspaceTerminationObserver = nil
        }
        termSignalSource?.cancel()
        termSignalSource = nil
        controller?.cancelSession(terminateWhenIdle: false)
        socketServer?.stop()
        if let expected = loadedSecret,
           let onDisk = try? String(contentsOf: AppPaths.ipcSecretURL, encoding: .utf8)
               .trimmingCharacters(in: .whitespacesAndNewlines),
           onDisk.lowercased() == expected {
            try? FileManager.default.removeItem(at: AppPaths.ipcSecretURL)
        }
        releaseSingleInstanceLock()
        logHelper("Overlay worker terminated")
    }

    private static func isRaycastRunning() -> Bool {
        NSWorkspace.shared.runningApplications.contains { app in
            guard let bundleId = app.bundleIdentifier else { return false }
            return bundleId == "com.raycast.macos" || bundleId.hasPrefix("com.raycast.macos.")
        }
    }

    private func observeRaycastHostLifecycle() {
        workspaceTerminationObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didTerminateApplicationNotification,
            object: nil,
            queue: nil
        ) { notification in
            guard
                let app = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
                let bundleId = app.bundleIdentifier,
                bundleId == "com.raycast.macos" || bundleId.hasPrefix("com.raycast.macos.")
            else {
                return
            }
            runOnMainRunLoop {
                if !Self.isRaycastRunning() {
                    logHelper("Raycast host terminated — exiting overlay helper")
                    NSApplication.shared.terminate(nil)
                }
            }
        }

        let timer = Timer(timeInterval: 5.0, repeats: true) { _ in
            if !Self.isRaycastRunning() {
                logHelper("Raycast host no longer running — exiting overlay helper")
                NSApplication.shared.terminate(nil)
            }
        }
        RunLoop.main.add(timer, forMode: .common)
        hostWatchdogTimer = timer
    }

    private func acquireSingleInstanceLock() -> Bool {
        AppPaths.ensureBaseDir()
        let lockPath = AppPaths.workerLockURL.path
        let fd = open(lockPath, O_RDWR | O_CREAT, S_IRUSR | S_IWUSR)
        guard fd >= 0 else { return false }
        guard flock(fd, LOCK_EX | LOCK_NB) == 0 else {
            close(fd)
            return false
        }

        lockDescriptor = fd
        _ = ftruncate(fd, 0)
        let pidLine = "\(getpid())\n"
        pidLine.withCString { ptr in
            _ = write(fd, ptr, strlen(ptr))
        }
        _ = fsync(fd)
        return true
    }

    private func releaseSingleInstanceLock() {
        guard lockDescriptor >= 0 else { return }
        _ = ftruncate(lockDescriptor, 0)
        _ = flock(lockDescriptor, LOCK_UN)
        close(lockDescriptor)
        lockDescriptor = -1
    }

    private func observeTerminationSignal() {
        signal(SIGTERM, SIG_IGN)
        let source = DispatchSource.makeSignalSource(signal: SIGTERM, queue: DispatchQueue.global(qos: .utility))
        source.setEventHandler {
            runOnMainRunLoop {
                NSApplication.shared.terminate(nil)
            }
        }
        source.resume()
        termSignalSource = source
    }
}

@raycast
func startOverlayWorker(supportDir: String, socketPath: String) throws {
    let encoder = JSONEncoder()
    guard
        let encodedSupportDir = String(data: try encoder.encode(supportDir), encoding: .utf8),
        let encodedSocketPath = String(data: try encoder.encode(socketPath), encoding: .utf8)
    else {
        throw OverlayWorkerError.encodingFailed
    }

    let worker = Process()
    worker.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
    worker.arguments = ["runOverlayWorker", encodedSupportDir, encodedSocketPath]
    worker.standardInput = FileHandle.nullDevice
    worker.standardOutput = FileHandle.nullDevice
    worker.standardError = FileHandle.nullDevice
    try worker.run()
}

private func isVerifiedOverlayWorkerProcess(pid: pid_t) -> Bool {
    guard pid > 1, pid != getpid() else {
        return false
    }
    var buffer = [CChar](repeating: 0, count: Int(MAXPATHLEN) * 4)
    let ret = proc_pidpath(pid, &buffer, UInt32(buffer.count))
    guard ret > 0 else {
        return false
    }
    let targetPath = URL(fileURLWithPath: String(cString: buffer)).standardizedFileURL.path
    let selfPath = URL(fileURLWithPath: CommandLine.arguments[0]).standardizedFileURL.path
    return targetPath == selfPath || targetPath.hasSuffix("/compiled_raycast_swift/overlay-helper")
}

@raycast
func stopOverlayWorker(supportDir: String) {
    let baseDir = URL(fileURLWithPath: supportDir, isDirectory: true)
    let lockURL = baseDir.appendingPathComponent("worker.lock")
    guard FileManager.default.fileExists(atPath: lockURL.path) else {
        return
    }

    let fd = open(lockURL.path, O_RDWR, S_IRUSR | S_IWUSR)
    guard fd >= 0 else {
        return
    }
    defer {
        close(fd)
    }

    // 1. Non-blocking flock check: if we acquire LOCK_EX immediately, no live worker holds the lock (any saved PID is stale)
    if flock(fd, LOCK_EX | LOCK_NB) == 0 {
        _ = ftruncate(fd, 0)
        _ = flock(fd, LOCK_UN)
        return
    }

    // 2. A live process actively holds worker.lock — read its PID and verify its executable identity via proc_pidpath
    let rawPid = (try? String(contentsOf: lockURL, encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    guard let pidVal = Int32(rawPid), isVerifiedOverlayWorkerProcess(pid: pidVal) else {
        return
    }

    // Give graceful socket quit up to ~400ms to release the lock first
    for _ in 0..<8 {
        usleep(50_000)
        if flock(fd, LOCK_EX | LOCK_NB) == 0 {
            _ = ftruncate(fd, 0)
            _ = flock(fd, LOCK_UN)
            return
        }
    }

    // Re-verify executable identity immediately before sending SIGTERM
    if isVerifiedOverlayWorkerProcess(pid: pidVal) {
        _ = kill(pidVal, SIGTERM)
    }

    for _ in 0..<18 {
        usleep(50_000)
        if flock(fd, LOCK_EX | LOCK_NB) == 0 {
            _ = ftruncate(fd, 0)
            _ = flock(fd, LOCK_UN)
            return
        }
    }

    // Escalate to SIGKILL only if the verified overlay-helper process still holds worker.lock
    if isVerifiedOverlayWorkerProcess(pid: pidVal) {
        _ = kill(pidVal, SIGKILL)
    }

    for _ in 0..<20 {
        usleep(50_000)
        if flock(fd, LOCK_EX | LOCK_NB) == 0 {
            _ = ftruncate(fd, 0)
            _ = flock(fd, LOCK_UN)
            return
        }
    }
}

@raycast
func runOverlayWorker(supportDir: String, socketPath: String) async {
    await MainActor.run {
        AppPaths.configure(supportDir: supportDir, socketPath: socketPath)
        let app = NSApplication.shared
        let delegate = OverlayAppDelegate()
        withExtendedLifetime(delegate) {
            app.delegate = delegate
            app.run()
        }
    }
}

@raycast
func readHistoryEntries(supportDir: String) throws -> [DictationHistoryItem] {
    let dir = URL(fileURLWithPath: supportDir, isDirectory: true)
    return try HistoryStore.readAll(in: dir)
}

@raycast
func updateHistoryEntry(
    supportDir: String,
    id: String,
    cleanText: String,
    cleanupStyle: String?
) throws -> [DictationHistoryItem] {
    let dir = URL(fileURLWithPath: supportDir, isDirectory: true)
    return try HistoryStore.updateCleanText(id: id, newCleanText: cleanText, cleanupStyle: cleanupStyle, in: dir)
}

@raycast
func deleteHistoryEntry(supportDir: String, id: String) throws -> [DictationHistoryItem] {
    let dir = URL(fileURLWithPath: supportDir, isDirectory: true)
    return try HistoryStore.deleteItem(id: id, in: dir)
}

@raycast
func clearHistoryEntries(supportDir: String) throws {
    let dir = URL(fileURLWithPath: supportDir, isDirectory: true)
    try HistoryStore.clearAll(in: dir)
}

@raycast
func resetOverlayPosition() {
    UserDefaults.standard.removeObject(forKey: "GlassOverlayOriginX")
    UserDefaults.standard.removeObject(forKey: "GlassOverlayOriginY")
}
