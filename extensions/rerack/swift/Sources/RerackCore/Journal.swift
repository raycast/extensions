import Foundation

struct WindowKey: Codable, Hashable {
    let pid: pid_t
    let number: UInt32
}

extension Observed {
    var key: WindowKey { WindowKey(pid: pid, number: number) }
}

struct Journal: Codable {
    var before: Layout
    var after: Layout
    var keys: [WindowKey]

    func validate() throws {
        try before.validate(allowOffscreen: true)
        try after.validate()
        guard before.apps.isEmpty, after.apps.isEmpty, before.workspace == after.workspace,
              before.screens == after.screens, before.windows.count == after.windows.count,
              keys.isEmpty || keys.count == before.windows.count,
              Set(keys).count == keys.count, keys.allSatisfy({ $0.pid > 0 && $0.number > 0 }),
              zip(before.windows, after.windows).allSatisfy({ $0.bundle == $1.bundle && $0.space == $1.space })
        else { throw RerackError("Invalid undo history.", code: 1) }
    }

    // Only undo the same window, still in its recorded state. Synthetic
    // desktops have no system window numbers and use unique geometry instead.
    func plan(in current: Inventory, simulated: Bool) throws -> [Placement] {
        try validate()
        guard simulated ? keys.isEmpty : keys.count == before.windows.count else {
            throw RerackError("Cannot verify the original windows for this undo.")
        }
        guard before.screens.allSatisfy({ old in
            current.screens.contains { $0.id == old.id && $0.area.near(old.area) }
        }) else { throw RerackError("The display arrangement changed. Reconnect your displays before undoing.") }

        var used = Set<Int>()
        return after.windows.indices.map { i in
            let expected = after.windows[i]
            var move = Placement(target: before.windows[i])
            let candidates = current.windows.indices.filter { j in
                let window = current.windows[j]
                guard !used.contains(j), simulated || keys[i] == window.key else { return false }
                if after.workspace { return expected.matches(window.slot) }
                var local = window.slot
                guard current.active.contains(local.space) else { return false }
                local.space = ""
                return expected.matches(local)
            }
            if candidates.count == 1, let j = candidates.first {
                used.insert(j)
                var goal = before.windows[i]
                goal.space = current.windows[j].slot.space
                move = Placement(target: goal, match: j, inPlace: goal.matches(current.windows[j].slot))
            }
            return move
        }
    }

    func remaining(excluding completed: Set<Int>) -> Journal? {
        let indexes = before.windows.indices.filter { !completed.contains($0) }
        if indexes.isEmpty { return nil }
        var pending = self
        pending.before.windows = indexes.map { before.windows[$0] }
        pending.after.windows = indexes.map { after.windows[$0] }
        pending.keys = keys.isEmpty ? [] : indexes.map { keys[$0] }
        return pending
    }
}
