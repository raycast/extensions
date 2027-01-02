import AppKit
import Darwin
import Foundation
import RaycastSwiftMacros

struct Config {
    var vertical: Bool
    var horizontal: Bool
    var mirror: Bool
}

private enum CameraHelperError: LocalizedError {
    case invalidArgument

    var errorDescription: String? {
        "Unable to encode the camera window options."
    }
}

/// Posted by a second worker so the worker that owns the window brings it to the front.
private let focusNotification = Notification.Name("com.raycast.open-camera-menu-bar.focus-camera")

private final class CameraAppDelegate: NSObject, NSApplicationDelegate {
    private let config: Config
    private let lockURL: URL
    private var lockDescriptor: Int32 = -1
    private var controller: CameraWindowController?
    private var signalSources: [DispatchSourceSignal] = []

    init(config: Config, lockURL: URL) {
        self.config = config
        self.lockURL = lockURL
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Single instance: the lock is held for as long as the window is open.
        guard acquireLock() else {
            DistributedNotificationCenter.default().postNotificationName(
                focusNotification, object: nil, userInfo: nil, deliverImmediately: true
            )
            NSApp.terminate(nil)
            return
        }

        NSApp.setActivationPolicy(.accessory)
        observeTerminationSignals()
        DistributedNotificationCenter.default().addObserver(
            self, selector: #selector(focusRequested), name: focusNotification, object: nil
        )

        let controller = CameraWindowController(config: config)
        self.controller = controller
        controller.show()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        signalSources.forEach { $0.cancel() }
        controller?.stop()
        releaseLock()
    }

    @objc private func focusRequested() {
        controller?.bringToFront()
    }

    private func acquireLock() -> Bool {
        let descriptor = open(lockURL.path, O_RDWR | O_CREAT, S_IRUSR | S_IWUSR)
        guard descriptor >= 0 else { return false }
        guard flock(descriptor, LOCK_EX | LOCK_NB) == 0 else {
            close(descriptor)
            return false
        }
        lockDescriptor = descriptor
        return true
    }

    private func releaseLock() {
        guard lockDescriptor >= 0 else { return }
        _ = flock(lockDescriptor, LOCK_UN)
        close(lockDescriptor)
        lockDescriptor = -1
    }

    private func observeTerminationSignals() {
        for sig in [SIGTERM, SIGINT] {
            signal(sig, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: sig, queue: .main)
            source.setEventHandler { NSApp.terminate(nil) }
            source.resume()
            signalSources.append(source)
        }
    }
}

/// Opens the camera window, or brings it to the front when it is already open.
/// Starts a detached worker and returns, so the Raycast command can finish.
@raycast
func openCamera(vertical: Bool, horizontal: Bool, mirror: Bool, lockPath: String) throws {
    let encoder = JSONEncoder()
    func argument<T: Encodable>(_ value: T) throws -> String {
        guard let text = String(data: try encoder.encode(value), encoding: .utf8) else {
            throw CameraHelperError.invalidArgument
        }
        return text
    }

    let worker = Process()
    worker.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
    worker.arguments = [
        "runCameraWorker",
        try argument(vertical),
        try argument(horizontal),
        try argument(mirror),
        try argument(lockPath),
    ]
    worker.standardInput = FileHandle.nullDevice
    worker.standardOutput = FileHandle.nullDevice
    worker.standardError = FileHandle.nullDevice
    try worker.run()
}

/// Runs the camera window until it is closed.
/// Deliberately synchronous: started from an async context, the app's run loop would sit inside
/// a main-queue job, and nothing dispatched to the main queue (signals, capture callbacks) would run.
@raycast
func runCameraWorker(vertical: Bool, horizontal: Bool, mirror: Bool, lockPath: String) {
    let application = NSApplication.shared
    let delegate = CameraAppDelegate(
        config: Config(vertical: vertical, horizontal: horizontal, mirror: mirror),
        lockURL: URL(fileURLWithPath: lockPath)
    )
    application.delegate = delegate
    application.run()
}
