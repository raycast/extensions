import AppKit

enum Workspace {
    static func capture(store: Store, only: [String]) throws -> (layout: Layout, unavailable: Int) {
        let filter = Set(only)
        let current: Layout
        let unavailable: Int
        if store.simulated {
            current = try store.loadActive() ?? Demo.live
            unavailable = 0
        } else {
            let inventory = try Inventory.capture(saving: true, only: filter.isEmpty ? nil : filter)
            current = inventory.layout
            unavailable = inventory.unavailable.count
        }
        let windows = current.windows.filter { filter.isEmpty || filter.contains($0.bundle) }
        let apps = current.apps.filter { filter.isEmpty || filter.contains($0) }
        let used = Set(windows.map(\.display))
        let saved = Layout(screens: current.screens.filter { used.contains($0.id) }, windows: windows, apps: apps)
        if let missing = only.first(where: { !saved.bundles.contains($0) }) {
            throw RerackError("Cannot save \(missing). Check Window Access and open the app first.")
        }
        guard !saved.bundles.isEmpty else {
            throw RerackError("No accessible windows. Open an app and check Window Access.")
        }
        guard saved.windows.count <= 64 else {
            throw RerackError("A layout can contain up to 64 windows. Try saving fewer windows.")
        }
        try saved.validate()
        return (saved, unavailable)
    }

    static func restore(
        store: Store, name: String, layout: Layout?, preview: Bool, json: Bool,
        simulatedLaunch: @escaping (String) -> LaunchRequest = { _ in LaunchRequest(.succeeded) }
    ) throws -> CommandResult {
        let session = try Session(store: store, name: name, layout: layout, simulatedLaunch: simulatedLaunch)
        if preview { return try session.preview().result(json: json) }
        return try session.apply()
    }
}

struct Preview: Encodable {
    let name: String
    let displays: [Screen]
    var moves: [Slot] = []
    var unchanged = 0
    var reopen: [String] = []
    var skipped: [String] = []

    func result(json: Bool) throws -> CommandResult {
        let code = skipped.isEmpty ? 0 : 3
        if json { return CommandResult(code: code, output: try encodeJSON(self)) }
        var lines = ["\(name) · \(moves.count) to move, \(unchanged) in place, \(skipped.count) skipped"]
        lines += reopen.map { "  Would reopen \($0)" }
        lines += moves.map { describe($0, screens: displays) }
        lines += skipped.map { "  Cannot reach \($0)" }
        return CommandResult(code: code, output: lines.joined(separator: "\n"))
    }
}

extension Inventory {
    static func simulated(_ layout: Layout) -> Inventory {
        let desktop = Desktop(key: "demo", display: "Main", index: 0, total: 1, active: true, normal: [], all: [])
        let windows = layout.windows.enumerated().map { Observed(pid: 0, number: UInt32($0.offset + 1), slot: $0.element) }
        return Inventory(desktops: [desktop], screens: layout.screens, windows: windows, apps: layout.apps)
    }

    // Some snapshots only have display coordinates. Resolve those on the
    // currently active desktop for the display, never on a guessed Space.
    func resolve(_ layout: Layout) throws -> Layout {
        if layout.workspace { return layout }
        let windows = try layout.windows.map { slot in
            let active = desktops.filter { $0.active && ($0.display == slot.display || $0.display == "Main") }
            guard active.count == 1, let desktop = active.first else {
                throw RerackError("Cannot find the active desktop for a saved display.")
            }
            var local = slot
            local.space = desktop.key
            return local
        }
        return Layout(screens: layout.screens, windows: windows, apps: layout.apps)
    }
}

// One command owns one session. Preview and apply use precisely the same
// planning and eligibility checks. Only apply can launch apps or move windows.
private final class Session {
    let store: Store
    let name: String
    let saved: Layout
    let undo: Journal?
    let initial: Inventory
    var current: Inventory
    var history: Journal
    let simulatedLaunch: (String) -> LaunchRequest
    var launches = [String: LaunchRequest.Status]()
    var completed = Set<Int>()
    var moved = 0
    var reopened = 0

    init(store: Store, name: String, layout: Layout?, simulatedLaunch: @escaping (String) -> LaunchRequest) throws {
        self.store = store
        self.name = name
        self.simulatedLaunch = simulatedLaunch
        let target: Layout
        if let layout {
            undo = nil
            target = layout
        } else {
            let history = try store.loadJournal()
            undo = history
            target = history.after
        }
        if store.simulated {
            initial = .simulated(try store.loadActive() ?? Demo.live)
        } else {
            guard Thread.isMainThread else { throw RerackError("Run Rerack on the main thread.") }
            initial = try Inventory.capture(only: target.bundles)
        }
        current = initial
        saved = try initial.resolve(target)
        let empty = Layout(screens: initial.screens, windows: [], apps: [])
        history = Journal(before: empty, after: empty, keys: [])
    }

    func refresh() throws {
        if store.simulated { return }
        current = try Inventory.capture(only: saved.bundles)
        guard Set(initial.screens.map(\.id)) == Set(current.screens.map(\.id)),
              initial.screens.allSatisfy({ current.screens.contains($0) }) else {
            throw RerackError("Displays changed during restore. Check your monitors and try again.")
        }
    }

    func plan() throws -> [Placement] {
        if let undo { return try undo.plan(in: current, simulated: store.simulated) }
        return try Planner.plan(saved, screens: current.screens, live: current.layout.windows)
    }

    func reachable(_ key: String) -> Bool {
        guard let desktop = current.desktops.first(where: { $0.key == key }) else { return false }
        return desktop.active || (!store.simulated && canControl(Spaces.missionHost))
    }

    // A windowless process may have been running before the request.
    // Only a confirmed reopen makes that process count as restored.
    func appRestored(_ bundle: String) -> Bool {
        current.windows.contains { $0.slot.bundle == bundle } ||
            (launches[bundle] == .succeeded && current.apps.contains(bundle))
    }

    func supportsNewWindow(_ bundle: String) -> Bool {
        bundle == (store.simulated ? "demo.Chrome" : "com.google.Chrome")
    }

    func canReopen(_ bundle: String, planned: Int = 0) -> Bool {
        guard undo == nil, launches[bundle] == nil, !current.unavailable.contains(bundle) else { return false }
        guard store.simulated ? Demo.live.bundles.contains(bundle) : canControl(bundle) else { return false }
        let existing = current.windows.filter { $0.slot.bundle == bundle }.count
        // Only Chrome accepts a separate request per missing window. Count
        // windows on other desktops too so we never create duplicates.
        if existing + planned == 0 { return true }
        return supportsNewWindow(bundle) && existing + planned < saved.windows.filter { $0.bundle == bundle }.count
    }

    func preview() throws -> Preview {
        var result = Preview(name: name, displays: current.screens)
        for placement in try plan() {
            let slot = placement.target
            if placement.inPlace { result.unchanged += 1 }
            else if !reachable(slot.space) { result.skipped.append(slot.bundle) }
            else if placement.match != nil { result.moves.append(slot) }
            else {
                // One launch may restore several windows. Count that request
                // once and verify the individual slots after launch.
                let planned = result.reopen.filter { $0 == slot.bundle }.count
                if planned > 0 && !supportsNewWindow(slot.bundle) { continue }
                if canReopen(slot.bundle, planned: planned) {
                    result.reopen.append(slot.bundle)
                } else {
                    result.skipped.append(slot.bundle)
                }
            }
        }
        for app in saved.apps {
            if appRestored(app) { result.unchanged += 1 }
            else if canReopen(app) { result.reopen.append(app) }
            else { result.skipped.append(app) }
        }
        return result
    }

    func apply() throws -> CommandResult {
        let before = try preview() // Validate every required display before changing anything.
        if undo != nil {
            for (index, item) in try plan().enumerated() where item.inPlace {
                completed.insert(index)
            }
        }
        if !before.moves.isEmpty || !before.reopen.isEmpty {
            guard !initial.active.isEmpty else { throw RerackError("Exit full screen before restoring.") }
            try applyChanges()
            try refresh()
        }
        var skipped: [String]
        if let undo {
            if !completed.isEmpty {
                if let pending = undo.remaining(excluding: completed) { try store.saveJournal(pending) }
                else { try store.deleteJournal() }
            }
            skipped = undo.after.windows.indices.filter { !completed.contains($0) }.map { undo.after.windows[$0].bundle }
        } else {
            // Verify against fresh WindowServer metadata after returning to the
            // starting desktop. A successful AX call alone is not sufficient.
            skipped = try plan().filter { !$0.inPlace }.map { $0.target.bundle }
            skipped += saved.apps.filter { !appRestored($0) }
        }
        var errors = skipped.map { bundle in
            saved.apps.contains(bundle) ? "Could not reopen \(bundle)." : "Could not restore \(bundle) on its saved desktop."
        }
        if Set(current.active) != Set(initial.active) { errors.append("Could not return to your original desktop.") }
        let summary = "\(name) · \(reopened) reopened, \(moved) moved, \(before.unchanged) in place, \(skipped.count) skipped"
        return CommandResult(code: errors.isEmpty ? 0 : 3, output: summary, error: errors.joined(separator: "\n"))
    }

    private func applyChanges() throws {
        defer {
            if !store.simulated {
                for key in initial.active { _ = Spaces.select(key) }
            }
        }
        for bundle in saved.apps where !appRestored(bundle) {
            _ = try reopen(bundle, in: nil)
        }
        var visited = Set<String>()
        for key in saved.windows.map(\.space) where visited.insert(key).inserted {
            try refresh()
            let pending = try plan()
            let work = pending.indices.filter { i in
                let item = pending[i]
                return !item.inPlace && item.target.space == key &&
                    (item.match != nil || canReopen(item.target.bundle))
            }
            guard !work.isEmpty else { continue }
            let wake = work.contains { i in
                guard let match = pending[i].match else { return true }
                return current.windows[match].slot.minimized
            }
            if !store.simulated && !Spaces.select(key, wake: wake) { continue }
            for index in work {
                try refresh()
                guard current.active.contains(key) else { break }
                let item = try plan()[index]
                guard !item.inPlace, item.match != nil || pending[index].match == nil else { continue }
                // A new Chrome window can land exactly on top of an existing
                // one. Bind the new identity to the missing slot before moving.
                guard let match = try item.match ?? reopen(item.target.bundle, in: key),
                      current.active.contains(key), !current.windows[match].slot.matches(item.target) else { continue }
                if try place(match, at: item.target) {
                    completed.insert(index)
                    moved += 1
                }
            }
        }
    }

    private func reopen(_ bundle: String, in key: String?) throws -> Int? {
        guard canReopen(bundle), key.map({ current.active.contains($0) }) ?? true else { return nil }
        let existing = Set(current.windows.map(\.key))
        let request: LaunchRequest
        if store.simulated {
            request = simulatedLaunch(bundle)
            // A simulated app-only process may stay windowless on reopen.
            if request.status == .succeeded && !current.apps.contains(bundle) {
                guard let slot = Demo.live.windows.first(where: { $0.bundle == bundle }) else { return nil }
                current.windows.append(Observed(pid: 0, number: UInt32(current.windows.count + 1), slot: slot))
                try store.saveActive(current.layout)
            }
        } else if current.hidden.contains(bundle) {
            let running = NSRunningApplication.runningApplications(withBundleIdentifier: bundle)
            guard running.count == 1, running.first?.unhide() == true else { return nil }
            request = LaunchRequest(.succeeded)
        } else {
            guard let launch = Windows.reopen(bundle) else { return nil }
            request = launch
        }
        let deadline = ProcessInfo.processInfo.systemUptime + 6
        repeat {
            if !store.simulated { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2)) }
            // Snapshot the result here so a callback after timeout cannot
            // silently turn a skipped app into a success during final verification.
            let status = request.status
            launches[bundle] = status
            // Chrome can hand a new window off to another process. For a
            // saved window, keep checking the actual window on its Space.
            if key == nil && status == .failed { return nil }
            try refresh()
            if let key {
                guard current.active.contains(key) else { return nil }
                if let index = current.windows.firstIndex(where: {
                    $0.slot.bundle == bundle && $0.slot.space == key && !existing.contains($0.key)
                }) {
                    if supportsNewWindow(bundle) { launches.removeValue(forKey: bundle) }
                    reopened += 1
                    return index
                }
            } else if appRestored(bundle) {
                reopened += 1
                return nil
            }
        } while !store.simulated && ProcessInfo.processInfo.systemUptime < deadline
        return nil
    }

    private func place(_ match: Int, at target: Slot) throws -> Bool {
        let window = current.windows[match]
        let handle = store.simulated ? nil : window.handle()
        guard store.simulated || handle != nil else { return false }
        if undo == nil {
            // Persist each intended move first so a crash leaves a usable undo.
            if !store.simulated {
                guard !history.keys.contains(window.key) else { return false }
                history.keys.append(window.key)
            }
            history.before.windows.append(window.slot)
            history.after.windows.append(target)
            try store.saveJournal(history)
        }
        if store.simulated {
            current.windows[match] = Observed(pid: window.pid, number: window.number, slot: target)
            try store.saveActive(current.layout)
            return true
        }
        guard let handle else { return false }
        let success = Windows.move(handle, to: target.frame, minimized: target.minimized)
        if !success && undo == nil {
            // An app may enforce its own minimum size or resize increments.
            // Retain the actual final rectangle for a strictly matched undo.
            try refresh()
            if let actual = current.windows.first(where: { $0.key == window.key })?.slot,
               actual.space == target.space, !actual.display.isEmpty {
                history.after.windows[history.after.windows.count - 1] = actual
                try store.saveJournal(history)
            }
        }
        return success
    }
}
