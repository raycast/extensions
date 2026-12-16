import AppKit
import Darwin
import Foundation

final class OverlayAppDelegate: NSObject, NSApplicationDelegate {
    private let controller = SessionController()
    private let socketServer = UnixSocketServer(socketPath: AppPaths.socketPath)

    func applicationDidFinishLaunching(_ notification: Notification) {
        signal(SIGPIPE, SIG_IGN)
        NSApp.setActivationPolicy(.accessory)

        socketServer.onCommand = { [weak self] cmd, reply in
            self?.controller.handleIPC(cmd, reply: reply)
        }

        do {
            try socketServer.start()
            logHelper("GCPVoiceOverlay started (pid=\(ProcessInfo.processInfo.processIdentifier))")
        } catch {
            logHelper("Failed to start UnixSocketServer: \(error.localizedDescription)")
            NSApp.terminate(nil)
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        controller.cancelSession()
        socketServer.stop()
        logHelper("GCPVoiceOverlay terminated")
    }
}

@main
struct OverlayAppEntry {
    static func main() {
        AppPaths.configureFromArguments()
        let app = NSApplication.shared
        let delegate = OverlayAppDelegate()
        app.delegate = delegate
        app.run()
    }
}
