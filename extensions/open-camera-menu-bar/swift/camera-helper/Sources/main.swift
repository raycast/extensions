import AppKit
import Foundation

/// Standalone camera preview window with optional grid lines.
/// Usage: OpenCameraHelper --config <path> --pid <path>
/// Runs until its window is closed or it receives SIGTERM.
/// SIGUSR1 brings the window to the front.

struct Config: Decodable {
    var vertical: Bool = false
    var horizontal: Bool = false
    var mirror: Bool = true

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        vertical = try c.decodeIfPresent(Bool.self, forKey: .vertical) ?? false
        horizontal = try c.decodeIfPresent(Bool.self, forKey: .horizontal) ?? false
        mirror = try c.decodeIfPresent(Bool.self, forKey: .mirror) ?? true
    }

    enum CodingKeys: String, CodingKey { case vertical, horizontal, mirror }
}

var configPath: String?
var pidPath: String?

var argIndex = 1
while argIndex < CommandLine.arguments.count {
    let next = argIndex + 1 < CommandLine.arguments.count ? CommandLine.arguments[argIndex + 1] : nil
    switch CommandLine.arguments[argIndex] {
    case "--config": configPath = next; argIndex += 1
    case "--pid": pidPath = next; argIndex += 1
    default: break
    }
    argIndex += 1
}

var config = Config()
if let configPath, let data = FileManager.default.contents(atPath: configPath) {
    if let decoded = try? JSONDecoder().decode(Config.self, from: data) {
        config = decoded
    } else {
        FileHandle.standardError.write(Data("OpenCameraHelper: could not parse config, using defaults\n".utf8))
    }
}

let ownPid = ProcessInfo.processInfo.processIdentifier

// Single instance: if another helper is already running, focus it and leave.
if let pidPath,
   let text = try? String(contentsOfFile: pidPath, encoding: .utf8),
   let existing = Int32(text.trimmingCharacters(in: .whitespacesAndNewlines)),
   existing != ownPid, existing > 0, kill(existing, 0) == 0 {
    kill(existing, SIGUSR1)
    exit(0)
}
if let pidPath {
    try? String(ownPid).write(toFile: pidPath, atomically: true, encoding: .utf8)
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    let controller: CameraWindowController
    let pidPath: String?

    init(config: Config, pidPath: String?) {
        controller = CameraWindowController(config: config)
        self.pidPath = pidPath
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        controller.show()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        controller.stop()
        guard let pidPath,
              let text = try? String(contentsOfFile: pidPath, encoding: .utf8),
              Int32(text.trimmingCharacters(in: .whitespacesAndNewlines)) == ProcessInfo.processInfo.processIdentifier
        else { return }
        try? FileManager.default.removeItem(atPath: pidPath)
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = AppDelegate(config: config, pidPath: pidPath)
app.delegate = delegate

func onSignal(_ sig: Int32, _ handler: @escaping () -> Void) -> DispatchSourceSignal {
    signal(sig, SIG_IGN)
    let source = DispatchSource.makeSignalSource(signal: sig, queue: .main)
    source.setEventHandler(handler: handler)
    source.resume()
    return source
}

let signalSources = [
    onSignal(SIGTERM) { NSApp.terminate(nil) },
    onSignal(SIGINT) { NSApp.terminate(nil) },
    onSignal(SIGUSR1) { delegate.controller.bringToFront() },
]

app.run()
