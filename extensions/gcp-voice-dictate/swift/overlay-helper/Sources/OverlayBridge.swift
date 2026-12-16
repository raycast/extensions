import AppKit
import Darwin
import Foundation
import RaycastSwiftMacros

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
    private var termSignalSource: DispatchSourceSignal?

    func applicationDidFinishLaunching(_ notification: Notification) {
        signal(SIGPIPE, SIG_IGN)

        guard acquireSingleInstanceLock() else {
            NSApp.terminate(nil)
            return
        }

        NSApp.setActivationPolicy(.accessory)
        observeTerminationSignal()

        let sessionController = SessionController()
        let server = UnixSocketServer(socketPath: AppPaths.socketPath)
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
        termSignalSource?.cancel()
        termSignalSource = nil
        controller?.cancelSession()
        socketServer?.stop()
        releaseSingleInstanceLock()
        logHelper("Overlay worker terminated")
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
