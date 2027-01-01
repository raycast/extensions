import AppKit

// Both the terminal executable and Raycast call this entry point. Keep flag
// parsing, permission requests and the boundary between simulation and live use here.
public enum Rerack {
    public static func run(_ arguments: [String]) -> CommandResult {
        do {
            return try execute(Arguments(arguments))
        } catch let error as RerackError {
            return CommandResult(code: error.code, error: error.message)
        } catch {
            return CommandResult(code: 1, error: "Could not read or write Rerack data. Check the files and their permissions.")
        }
    }

    private static func execute(_ args: Arguments) throws -> CommandResult {
        switch args.action {
        case .help: return CommandResult(output: Arguments.help)
        case .version: return CommandResult(output: "rerack 0.1.0")
        case .demo: return CommandResult(output: try Demo.preview())
        default: break
        }

        let simulated: Bool
        switch ProcessInfo.processInfo.environment["RERACK_DEMO"] ?? "0" {
        case "1": simulated = true
        case "0": simulated = false
        default: throw RerackError("Set RERACK_DEMO to 1 for simulation or 0 for live use.")
        }

        let writing: Bool
        switch args.action {
        case .apps, .allow:
            return CommandResult(output: try permissions(args, simulated: simulated))
        case .save, .delete:
            if simulated && Demo.names.contains(args.name) {
                throw RerackError("Built-in demo layouts are read-only.")
            }
            writing = true
        case .restore, .undo: writing = !args.preview
        default: writing = false
        }
        let store = try Store(simulated: simulated, writing: writing)
        func load(_ name: String) throws -> Layout {
            if simulated, let builtin = Demo.layout(name) { return builtin }
            return try store.load(name)
        }

        switch args.action {
        case .list:
            var names = try store.names()
            if simulated { names += Demo.names }
            names.sort()
            if args.details {
                // A single unreadable layout should not hide the rest of the list.
                let details = names.map { LayoutInfo(name: $0, layout: try? load($0)) }
                return CommandResult(output: try encodeJSON(details))
            }
            if args.json { return CommandResult(output: try encodeJSON(names)) }
            return CommandResult(output: names.isEmpty ? "No layouts yet. Try 'rerack save code'." : names.joined(separator: "\n"))
        case .show:
            let layout = try load(args.name)
            if args.json { return CommandResult(output: try encodeJSON(layout)) }
            var lines = [args.name]
            lines += layout.windows.map { describe($0, screens: layout.screens) }
            lines += layout.apps.map { "  \($0) (reopen app)" }
            return CommandResult(output: lines.joined(separator: "\n"))
        case .save:
            if !args.overwrite, try store.names().contains(args.name) {
                throw RerackError("'\(args.name)' already exists. Choose a different name or replace the saved layout.")
            }
            let (layout, unavailable) = try Workspace.capture(store: store, only: args.apps)
            try store.save(layout, named: args.name, overwrite: args.overwrite)
            let windows = layout.windows.count == 1 ? "1 window" : "\(layout.windows.count) windows"
            let screens = layout.screens.count == 1 ? "1 display" : "\(layout.screens.count) displays"
            var summary = "Saved '\(args.name)' · \(windows) on \(screens)"
            if !layout.apps.isEmpty {
                summary += layout.apps.count == 1 ? " · 1 app to reopen" : " · \(layout.apps.count) apps to reopen"
            }
            if unavailable > 0 { summary += " · \(unavailable) unavailable · Check Window Access" }
            return CommandResult(output: summary)
        case .delete:
            try store.delete(args.name)
            return CommandResult(output: "Deleted '\(args.name)'.")
        case .restore, .undo:
            let undo = args.action == .undo
            return try Workspace.restore(store: store, name: undo ? "undo" : args.name,
                                         layout: undo ? nil : load(args.name), preview: args.preview, json: args.json)
        default:
            throw RerackError("Unknown command. See 'rerack --help'.")
        }
    }
}

private struct LayoutInfo: Encodable {
    let name: String
    let windows: Int
    let displays: Int
    let apps: Int
    let unavailable: Bool

    init(name: String, layout: Layout?) {
        self.name = name
        windows = layout?.windows.count ?? 0
        displays = layout?.screens.count ?? 0
        apps = layout?.apps.count ?? 0
        unavailable = layout == nil
    }
}

func describe(_ slot: Slot, screens: [Screen]) -> String {
    func points(_ value: CGFloat) -> String {
        let text = String(Double(value))
        return text.hasSuffix(".0") ? String(text.dropLast(2)) : text
    }
    var display = slot.display
    if display.count == 36, let area = screens.first(where: { $0.id == display })?.area {
        display = "\(points(area.width)) × \(points(area.height)) display [\(display.prefix(6))]"
    }
    let frame = slot.frame
    let size = "\(points(frame.width)) × \(points(frame.height))"
    let state = slot.minimized ? "  (minimized)" : ""
    return "  \(slot.bundle) → \(display)  \(size) at (\(points(frame.minX)), \(points(frame.minY)))\(state)"
}

private struct AccessInfo: Encodable {
    let bundle: String
    let allowed: Bool
    let hidden: Bool
    let status: String

    var description: String {
        let access = allowed ? "allowed" : "needs access"
        return "\(bundle)  \(access)" + (status.isEmpty ? "" : " (\(status))")
    }
}

private func windowStatus(_ app: NSRunningApplication) -> String {
    guard let windows = Windows.candidates(app.processIdentifier) else { return "Window list unavailable" }
    let minimized = windows.filter(\.minimized).count
    if minimized > 0 { return "\(minimized) minimized" }
    return windows.isEmpty ? "No window on this desktop" : ""
}

private func permissions(_ args: Arguments, simulated: Bool) throws -> String {
    var apps: [String: NSRunningApplication] = [:]
    let bundles: [String]
    if simulated {
        bundles = Demo.live.windows.map(\.bundle)
    } else {
        for app in NSWorkspace.shared.runningApplications where app.activationPolicy == .regular && !app.isTerminated {
            guard let bundle = app.bundleIdentifier, Windows.validApp(bundle) else { continue }
            apps[bundle] = app
        }
        bundles = apps.keys.sorted() + [Spaces.missionHost]
    }

    if args.action == .allow {
        guard bundles.contains(args.name) else {
            throw RerackError("Open the app first, then refresh the list of running apps.")
        }
        if simulated || canControl(args.name) { return "Window access is available for \(args.name)." }
        let scope: String
        if #available(macOS 27.3, *) { scope = args.name } else { scope = "all apps on this macOS version" }
        _ = canControl(args.name, prompt: true)
        return "Requesting window control for \(scope). Check Privacy & Security, then refresh the app list."
    }

    let rows = bundles.map { bundle in
        let app = apps[bundle]
        let hidden = app?.isHidden ?? false
        let allowed = simulated || canControl(bundle)
        var status = ""
        if !simulated && bundle == Spaces.missionHost { status = "Mission Control" }
        else if hidden { status = "Hidden" }
        else if allowed, let app { status = windowStatus(app) }
        return AccessInfo(bundle: bundle, allowed: allowed, hidden: hidden, status: status)
    }
    return try args.json ? encodeJSON(rows) : rows.map(\.description).joined(separator: "\n")
}
