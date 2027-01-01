import Foundation

struct Screen: Codable, Equatable {
    let id: String
    let area: CGRect
}

struct Slot: Codable, Equatable {
    let bundle: String
    var space: String
    var display: String
    var frame: CGRect
    var minimized: Bool

    func matches(_ other: Slot) -> Bool {
        bundle == other.bundle && space == other.space && display == other.display
            && minimized == other.minimized && frame.near(other.frame)
    }
}

struct Layout: Codable {
    let screens: [Screen]
    var windows: [Slot]
    let apps: [String]
    let workspace: Bool

    init(screens: [Screen], windows: [Slot], apps: [String], workspace: Bool = true) {
        self.screens = screens
        self.windows = windows
        self.apps = apps
        self.workspace = workspace
    }

    var bundles: Set<String> { Set(windows.map(\.bundle) + apps) }

    func validate(allowOffscreen: Bool = false) throws {
        func identifier(_ value: String) -> Bool {
            value.utf8.count <= 255 && !value.contains("..")
                && value.range(of: #"\A[a-zA-Z0-9][a-zA-Z0-9_.-]*\z"#, options: .regularExpression) != nil
        }
        let ids = Set(screens.map(\.id))
        guard screens.count <= 16, screens.count == ids.count,
              screens.allSatisfy({ identifier($0.id) && $0.area.isUsable }),
              windows.count <= 64, apps.count <= 128, !bundles.isEmpty,
              bundles.allSatisfy(Windows.validApp), Set(apps).count == apps.count,
              windows.allSatisfy({ slot in
                  !apps.contains(slot.bundle) && (workspace ? identifier(slot.space) : slot.space.isEmpty)
                      && slot.frame.isUsable && ((allowOffscreen && slot.display.isEmpty) ||
                          screens.contains { $0.id == slot.display && $0.area.intersects(slot.frame) })
              }) else { throw RerackError("Invalid layout or unsupported window arrangement.", code: 1) }
    }
}

extension CGRect {
    var isUsable: Bool {
        abs(origin.x) <= 1_000_000 && abs(origin.y) <= 1_000_000
            && size.width > 0 && size.width <= 100_000 && size.height > 0 && size.height <= 100_000
    }

    func near(_ other: CGRect) -> Bool {
        abs(minX - other.minX) <= 2 && abs(minY - other.minY) <= 2
            && abs(width - other.width) <= 2 && abs(height - other.height) <= 2
    }

    func projected(from old: CGRect, to new: CGRect) -> CGRect {
        // Preserve deliberately overhanging windows when the screen is unchanged.
        if old == new { return self }
        func x(_ value: CGFloat) -> CGFloat { ((value - old.minX) * new.width / old.width).rounded() }
        func y(_ value: CGFloat) -> CGFloat { ((value - old.minY) * new.height / old.height).rounded() }
        let w = min(new.width, max(1, x(maxX) - x(minX)))
        let h = min(new.height, max(1, y(maxY) - y(minY)))
        return CGRect(x: new.minX + min(max(0, x(minX)), new.width - w),
                      y: new.minY + min(max(0, y(minY)), new.height - h), width: w, height: h)
    }
}

struct Placement {
    let target: Slot
    var match: Int?
    var inPlace = false
}

enum Planner {
    // All coordinates are global Accessibility points. A matching rectangle
    // on a different Space is never evidence that this window is present.
    static func plan(_ layout: Layout, screens: [Screen], live: [Slot]) throws -> [Placement] {
        try layout.validate()
        var placements = try layout.windows.map { slot -> Placement in
            guard let saved = layout.screens.first(where: { $0.id == slot.display }),
                  let screen = screens.first(where: { $0.id == slot.display }), screen.area.isUsable
            else { throw RerackError("Reconnect the saved displays before restoring.") }
            var target = slot
            target.minimized = false
            target.frame = slot.frame.projected(from: saved.area, to: screen.area)
            return Placement(target: target)
        }

        // Match closest pairs first so a missing left-hand browser window
        // does not steal the right-hand window from its own slot.
        var pairs: [(goal: Int, window: Int, distance: CGFloat)] = []
        for (i, placement) in placements.enumerated() {
            let slot = placement.target
            for (j, current) in live.enumerated() where current.bundle == slot.bundle && current.space == slot.space {
                let a = slot.frame, b = current.frame
                let distance = abs(a.minX - b.minX) + abs(a.minY - b.minY)
                    + abs(a.width - b.width) + abs(a.height - b.height)
                pairs.append((i, j, distance))
            }
        }
        var used = Set<Int>()
        for pair in pairs.sorted(by: { $0.distance < $1.distance }) {
            guard placements[pair.goal].match == nil, used.insert(pair.window).inserted else { continue }
            let window = live[pair.window]
            let target = placements[pair.goal].target
            placements[pair.goal].match = pair.window
            placements[pair.goal].inPlace = !window.minimized && window.display == target.display
                && window.frame.near(target.frame)
        }
        return placements
    }
}
