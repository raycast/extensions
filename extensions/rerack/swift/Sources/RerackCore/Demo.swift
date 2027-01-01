import Foundation

// The CLI demo and the extension tests use the same synthetic windows.
enum Demo {
    static let names = ["code", "review"]
    private static let laptop = Screen(id: "laptop", area: CGRect(x: -1440, y: 460, width: 1440, height: 900))
    private static let monitor = Screen(id: "monitor", area: CGRect(x: 0, y: 28, width: 2560, height: 1400))

    private static func window(_ app: String, on display: Screen, frame: CGRect? = nil) -> Slot {
        Slot(bundle: "demo.\(app)", space: "demo", display: display.id, frame: frame ?? display.area, minimized: false)
    }

    static var live: Layout {
        let windows = ["Terminal", "Agent", "Slack", "Chrome", "Safari"].enumerated().map { index, app in
            window(app, on: monitor, frame: CGRect(x: 60 + index * 174, y: 96, width: 960, height: 830))
        }
        return Layout(screens: [laptop, monitor], windows: windows, apps: [])
    }

    static func layout(_ name: String) -> Layout? {
        let windows: [Slot]
        switch name {
        case "code":
            windows = [window("Terminal", on: laptop), window("Agent", on: monitor)]
        case "review":
            let (left, right) = monitor.area.divided(atDistance: monitor.area.width / 2, from: .minXEdge)
            windows = [
                window("Slack", on: laptop),
                window("Safari", on: monitor, frame: left),
                window("Chrome", on: monitor, frame: right)
            ]
        default:
            return nil
        }
        return Layout(screens: [laptop, monitor], windows: windows, apps: [])
    }

    static func preview() throws -> String {
        var lines = ["Rerack demo · simulated windows only"]
        let current = live
        for name in names {
            guard let saved = layout(name) else { throw RerackError("Missing demo layout.") }
            let plan = try Planner.plan(saved, screens: current.screens, live: current.windows)
            lines.append("\nrerack \(name)")
            lines += plan.map { describe($0.target, screens: current.screens) }
        }
        return lines.joined(separator: "\n")
    }
}
