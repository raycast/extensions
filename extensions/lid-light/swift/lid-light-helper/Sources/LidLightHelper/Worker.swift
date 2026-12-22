import AppKit
import RaycastSwiftMacros

private enum RaycastHost {
    @MainActor
    static func processIdentifier() throws -> pid_t {
        let identifiers = ["com.raycast.macos", "com.raycast.macos.beta", "com.raycast.macos.debug"]
        for identifier in identifiers {
            if let app = NSRunningApplication.runningApplications(withBundleIdentifier: identifier)
                .first(where: { !$0.isTerminated }) {
                return app.processIdentifier
            }
        }
        throw CommandError("Raycast must be running to start Lid Light.")
    }
}

/// The extension's entry point spawns the same executable built by Raycast's Swift plugin.
@raycast
func startLidLightWorker() async throws {
    let hostPID = try await MainActor.run { try RaycastHost.processIdentifier() }
    let worker = Process()
    worker.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
    worker.arguments = ["runLidLightWorker", String(hostPID)]
    worker.standardInput = FileHandle.nullDevice
    worker.standardOutput = FileHandle.nullDevice
    worker.standardError = FileHandle.nullDevice
    try worker.run()
}

/// An identifier for the current Raycast session, used to suspend automatic resume after Stop Helper.
@raycast
func raycastSession() async throws -> Int32 {
    try await MainActor.run { try RaycastHost.processIdentifier() }
}

/// The worker has no Dock or menu-bar item and terminates when its owning Raycast process exits.
@raycast
func runLidLightWorker(hostPID: Int32) async {
    await MainActor.run {
        let app = NSApplication.shared
        let delegate = HelperDelegate(hostPID: hostPID)
        app.delegate = delegate
        app.setActivationPolicy(.accessory)
        withExtendedLifetime(delegate) { app.run() }
    }
}

/// Restores clamshell sleep if the worker unexpectedly exits while holding a sleep override.
@raycast
func guardLidSleep(pid: Int32) async {
    await LidSleep.runGuard(for: pid)
}

@MainActor
private final class HelperDelegate: NSObject, NSApplicationDelegate {
    private let hostPID: pid_t
    private let executable = CommandLine.arguments[0]
    private var executableIdentity: FileIdentity?
    private var server: LocalServer?
    private var service: LidLightService?
    private var hostExit: DispatchSourceProcess?
    private var installationTimer: Timer?
    private var signalSources: [DispatchSourceSignal] = []

    init(hostPID: pid_t) {
        self.hostPID = hostPID
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard kill(hostPID, 0) == 0,
              let identity = FileIdentity(path: executable) else {
            NSApp.terminate(nil)
            return
        }
        executableIdentity = identity
        let source = DispatchSource.makeProcessSource(identifier: hostPID, eventMask: .exit, queue: .main)
        source.setEventHandler { MainActor.assumeIsolated { NSApp.terminate(nil) } }
        source.resume()
        hostExit = source
        // Also stop if Raycast uninstalls or replaces the extension binary.
        installationTimer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                if FileIdentity(path: self.executable) != self.executableIdentity {
                    NSApp.terminate(nil)
                }
            }
        }
        signalSources = [SIGTERM, SIGINT, SIGHUP].map { number in
            signal(number, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: number, queue: .main)
            source.setEventHandler { MainActor.assumeIsolated { NSApp.terminate(nil) } }
            source.resume()
            return source
        }
        // Close the race between checking the host and subscribing to its exit.
        guard kill(hostPID, 0) == 0 else {
            NSApp.terminate(nil)
            return
        }
        do {
            let service = LidLightService()
            server = try LocalServer(directory: "/tmp/raycast-lid-light-\(getuid())") { [service] data in
                await service.reply(to: data)
            }
            self.service = service
            service.observeOriginal()
            service.start()
        } catch {
            NSLog("Lid Light worker couldn't start: %@", error.localizedDescription)
            NSApp.terminate(nil)
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        installationTimer?.invalidate()
        hostExit?.cancel()
        signalSources.forEach { $0.cancel() }
        service?.stop()
    }
}

private struct FileIdentity: Equatable {
    let device: dev_t
    let inode: ino_t

    init?(path: String) {
        var info = stat()
        guard stat(path, &info) == 0 else { return nil }
        device = info.st_dev
        inode = info.st_ino
    }
}
