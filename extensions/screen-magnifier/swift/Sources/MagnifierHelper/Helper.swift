// Entry points for the Raycast command. `launchMagnifier` starts this same
// executable again as a detached process running `runMagnifier`, which shows the
// lens until the command stops it with SIGTERM. While the lens runs, it listens
// for the close, zoom and copy hotkeys it was given.

import AppKit
import Carbon.HIToolbox
import RaycastSwiftMacros

struct LaunchResult: Encodable {
    /// "started", "no-permission" or "failed".
    let status: String
    let pid: Int32
}

@raycast func launchMagnifier(args: [String]) throws -> LaunchResult {
    guard let executable = Bundle.main.executablePath else { return LaunchResult(status: "failed", pid: 0) }
    // Arguments of an exported function are passed as JSON, one per argv entry.
    let encoded = String(decoding: try JSONEncoder().encode(args), as: UTF8.self)
    let arguments = [executable, "runMagnifier", encoded]
    var argv: [UnsafeMutablePointer<CChar>?] = arguments.map { strdup($0) }
    argv.append(nil)
    defer { argv.forEach { free($0) } }

    var attributes: posix_spawnattr_t?
    var fileActions: posix_spawn_file_actions_t?
    posix_spawnattr_init(&attributes)
    posix_spawn_file_actions_init(&fileActions)
    defer {
        posix_spawnattr_destroy(&attributes)
        posix_spawn_file_actions_destroy(&fileActions)
    }
    // New session so the lens outlives this process.
    posix_spawnattr_setflags(&attributes, Int16(POSIX_SPAWN_SETSID))
    for fd in [STDIN_FILENO, STDOUT_FILENO, STDERR_FILENO] {
        posix_spawn_file_actions_addopen(&fileActions, fd, "/dev/null", fd == STDIN_FILENO ? O_RDONLY : O_WRONLY, 0)
    }

    var pid: pid_t = 0
    guard posix_spawn(&pid, executable, &fileActions, &attributes, argv, environ) == 0 else {
        return LaunchResult(status: "failed", pid: 0)
    }

    // The lens exits straight away when it can't capture the screen; otherwise it keeps running.
    let deadline = Date().addingTimeInterval(0.8)
    var status: Int32 = 0
    while Date() < deadline {
        if waitpid(pid, &status, WNOHANG) == pid {
            let exitCode = (status >> 8) & 0xFF
            return LaunchResult(status: exitCode == 2 ? "no-permission" : "failed", pid: 0)
        }
        usleep(50_000)
    }
    return LaunchResult(status: "started", pid: pid)
}

/// Shows the lens. Never returns; exit code 2 means Screen Recording permission is missing.
@raycast func runMagnifier(args: [String]) {
    if !CGPreflightScreenCaptureAccess() {
        CGRequestScreenCaptureAccess()
        exit(2)
    }

    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)

    let options = Options(args)
    let magnifier = Magnifier(options: options)
    activeMagnifier = magnifier
    magnifier.start()
    registerHotKeys(options)

    app.run()
    exit(0)
}

/// Formats each color (extended linear sRGB as [r, g, b]) with each template, for Recent Colors.
@raycast func formatColors(colors: [[Double]], templates: [String]) -> [[String]] {
    colors.map { rgb in
        let color = SampledColor(r: rgb[0], g: rgb[1], b: rgb[2])
        return templates.map { color.formatted($0) }
    }
}

/// Removes the color copied at `date` from Recent Colors.
@raycast func removeFromHistory(file: String, date: Double) throws {
    try updateHistory(file: file) { $0.removeAll { $0.date == date } }
}

/// Doesn't read the file first, so it also resets a history that can't be read.
@raycast func clearHistory(file: String) throws {
    try withHistoryLock(file: file) { try Data("[]".utf8).write(to: URL(fileURLWithPath: file), options: .atomic) }
}

/// Read by the hotkey handler, which is a C callback and can't capture context.
var activeMagnifier: Magnifier?

// Global hotkeys need no extra permissions. They only exist while the lens
// runs, so the keys behave normally again once it closes.
enum HotKey: UInt32 { case close = 1, zoomIn, zoomOut, toggleCopy }

func registerHotKeys(_ options: Options) {
    var keys: [(HotKey, Int, Int)] = []
    switch options.closeKey {
    case "escape": keys.append((.close, kVK_Escape, 0))
    case "opt-escape": keys.append((.close, kVK_Escape, optionKey))
    default: break
    }
    let zoomModifiers = ["opt": optionKey, "ctrl": controlKey, "ctrl-opt": controlKey | optionKey, "cmd": cmdKey]
    if let modifiers = zoomModifiers[options.zoomKeys] {
        keys += [(.zoomIn, kVK_ANSI_Equal, modifiers), (.zoomOut, kVK_ANSI_Minus, modifiers)]
    }
    let copyModifiers = ["ctrl-opt": controlKey | optionKey, "ctrl": controlKey, "shift-cmd": shiftKey | cmdKey]
    if let modifiers = copyModifiers[options.copyKey] {
        keys.append((.toggleCopy, kVK_ANSI_C, modifiers))
    }
    guard !keys.isEmpty else { return }

    var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
    InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
        var id = EventHotKeyID()
        GetEventParameter(
            event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
            nil, MemoryLayout<EventHotKeyID>.size, nil, &id
        )
        switch HotKey(rawValue: id.id) {
        case .close: exit(0)
        case .zoomIn: activeMagnifier?.stepZoom(up: true)
        case .zoomOut: activeMagnifier?.stepZoom(up: false)
        case .toggleCopy: activeMagnifier?.toggleCopy()
        case nil: break
        }
        return noErr
    }, 1, &spec, nil, nil)

    for (key, code, modifiers) in keys {
        var ref: EventHotKeyRef?
        let id = EventHotKeyID(signature: OSType(0x4D41_474E), id: key.rawValue) // "MAGN"
        RegisterEventHotKey(UInt32(code), UInt32(modifiers), id, GetApplicationEventTarget(), 0, &ref)
    }
}
