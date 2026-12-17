// Adapted from Protectionless by Stephen Robles (MIT License): https://github.com/stephenrobles/Protectionless

import AppKit
import ApplicationServices

/// Finds the System & App Protection Override icon in the menu bar through the Accessibility API.
///
/// macOS shows it in one of three forms:
/// - a Live Activity pill among the menu bar items, hosted by MenuBarAgent;
/// - on a MacBook with a Dynamic Island, that activity in the black capsule around the camera or a bubble beside it.
///   macOS draws that area over every window, whatever its level or space, so it can be found but not covered;
/// - with its Live Activity turned off, a plain stack symbol: a status item of AXVisualSupportAgent itself.
enum IconFinder {
    struct Icon: Equatable {
        enum Form: Equatable { case pill, island, symbol }
        var form: Form
        /// In global coordinates with a top-left origin, like every rectangle here.
        var frame: CGRect
        /// How much empty menu bar there is on each side of it.
        var spaceBefore: CGFloat = 0, spaceAfter: CGFloat = 0
        /// Where the empty stretch before every menu bar item ends, if this is known.
        var itemsStart: CGFloat?
        /// The window level it is drawn at.
        var level: Int
        /// The plain symbol's slot in the menu bar: the space it takes, margins included.
        var slot: CGRect?
        /// Where the unbroken row of items just before the icon starts, if there is one.
        var rowStart: CGFloat?
    }

    private static let menuBarAgentID = "com.apple.MenuBarAgent"
    private static let systemAgentID = "com.apple.accessibility.AXVisualSupportAgent"
    private static let pillPrefix = "live-activity-pill-"
    private static let englishLabel = "System & App Protection Override"

    /// The agent that owns the plain symbol. `PROTECTION_ICON_HIDER_DEBUG_AGENT` can point this at a stand-in app for testing.
    private static let agentID: String = ProcessInfo.processInfo.environment["PROTECTION_ICON_HIDER_DEBUG_AGENT"] ?? systemAgentID

    /// The symbol's accessibility labels in the Mac's own language, read from the agent.
    private static let symbolLabels: Set<String> = {
        let path = "/System/Library/PrivateFrameworks/UniversalAccess.framework/Versions/A/Resources/AXVisualSupportAgent.app"
        guard let bundle = Bundle(path: path) else { return [] }
        return Set(["liveActivity.a11y.symbol", "menuExtra.a11y.recentActivity"].compactMap { key in
            let label = bundle.localizedString(forKey: key, value: nil, table: nil)
            return label == key ? nil : label
        })
    }()

    /// Every form of the icon that is on screen, or nil when the menu bar didn't answer in time.
    static func icons() -> [Icon]? {
        // "x y width height": pretend the icon is there, to test its cover.
        if let test = debugRect("PROTECTION_ICON_HIDER_DEBUG_PILL") {
            return [Icon(form: .pill, frame: test, spaceBefore: 16, spaceAfter: 8, itemsStart: test.minX - 62, level: 1400)]
        }
        let windows = screenWindows()
        // Full-screen apps and auto-hide take the menu bar off screen, but its items keep reporting a position.
        let bars = windows.filter { $0.level == Int(CGWindowLevelForKey(.mainMenuWindow)) }
        func isInBar(_ frame: CGRect) -> Bool { bars.contains { $0.frame.contains(CGPoint(x: frame.midX, y: frame.midY)) } }
        func level(at frame: CGRect) -> Int {
            // The window server draws some of the menu bar itself. Leave out its topmost windows: the privacy dots
            // and the pointer.
            windows.filter { isSystem($0) && $0.level < topmostLevel && $0.frame.height < 200 && $0.frame.intersects(frame) }
                .map(\.level).max() ?? 0
        }

        let windowsOfAgent = agentWindows()
        let items = statusItems(of: menuBarAgentID)
        // There is always at least a clock or Control Center, so nothing at all means no answer.
        guard !items.isEmpty else { return nil }
        // Activities around the camera have a window of their own. They are also listed with the menu bar items.
        func isIsland(_ window: AXUIElement) -> Bool { string(window, kAXIdentifierAttribute) == "ax-center-hud-window" }
        let island = windowsOfAgent.filter(isIsland).flatMap { find(in: $0, depth: 0) }.compactMap { frame($0) }
        let pills = items.filter { isIcon($0) }.compactMap { frame($0) }
            .filter { pill in isInBar(pill) && !island.contains { $0.intersects(pill) } }.map { frame in
            // The menu bar's own window holds a slot for every item, whichever app it belongs to.
            let slots = barSlots(windowsOfAgent.filter { !isIsland($0) }).filter { $0.minY <= frame.midY && $0.maxY >= frame.midY }
            let before = slots.map(\.maxX).filter { $0 <= frame.minX + 1 }.max()
            let after = slots.map(\.minX).filter { $0 >= frame.maxX - 1 }.min()
            return Icon(form: .pill, frame: frame, spaceBefore: before.map { frame.minX - $0 } ?? .infinity,
                        spaceAfter: after.map { $0 - frame.maxX } ?? 0, itemsStart: slots.map(\.minX).min(), level: level(at: frame))
        }
        let barWindows = windowsOfAgent.filter { !isIsland($0) }
        func symbol(at frame: CGRect) -> Icon {
            // Status items touch each other: the empty bar is in the gaps between their slots and in their own margins.
            // Only this menu bar's slots: with several displays, the others can be at the same X.
            let slots = barSlots(barWindows).filter { $0.minY <= frame.midY && $0.maxY >= frame.midY }
            let before = slots.map(\.maxX).filter { $0 <= frame.minX + 1 }.max()
            let after = slots.map(\.minX).filter { $0 >= frame.maxX - 1 }.min()
            var icon = Icon(form: .symbol, frame: frame, spaceBefore: before.map { max(0, frame.minX - $0) } ?? 0,
                            spaceAfter: after.map { max(0, $0 - frame.maxX) } ?? 0, level: level(at: frame))
            // The items right before it, up to the first stretch of empty bar: shown moved over it, they close the gap.
            if let slot = slots.filter({ $0.minX <= frame.midX && $0.maxX >= frame.midX && $0.width < 60 }).min(by: { $0.width < $1.width }) {
                icon.slot = slot
                var start = slot.minX
                for other in slots.sorted(by: { $0.maxX > $1.maxX }) where other.maxX <= slot.minX + 1 {
                    guard other.maxX >= start - 14 else { break }
                    start = min(start, other.minX)
                }
                if start < slot.minX - 1 { icon.rowStart = start }
            }
            return icon
        }
        // The agent's status item only reports where it is in the active menu bar.
        var symbols = statusItems(of: agentID).filter {
            let labels = labels($0)
            return labels.isEmpty || labels.contains(where: { isLabel($0) })
        }.compactMap { frame($0) }.filter { isInBar($0) }.map(symbol(at:))
        // Every display has a menu bar of its own, with a copy of each item: find the agent's slot in the others.
        if !symbols.isEmpty {
            let agentPIDs = Set(NSRunningApplication.runningApplications(withBundleIdentifier: agentID).map(\.processIdentifier))
            var seen = symbols.map(\.frame)
            for slot in barWindows.flatMap({ children($0) }) {
                guard let box = frame(slot), box.width < 60, isInBar(box),
                      children(slot).contains(where: { agentPIDs.contains(pid(of: $0)) }),
                      !seen.contains(where: { $0.intersects(box) }) else { continue }
                // The glyph is centred in its slot, about as wide, and 24 points tall at most.
                let height = min(24, max(16, box.height - 6))
                let glyph = CGRect(x: box.minX - 1, y: box.midY - height / 2, width: box.width + 1.5, height: height)
                seen.append(glyph)
                symbols.append(symbol(at: glyph))
            }
        }
        return pills + symbols + island.map { Icon(form: .island, frame: $0, level: level(at: $0)) }
    }

    static func debugRect(_ key: String) -> CGRect? {
        guard let n = ProcessInfo.processInfo.environment[key]?.split(separator: " ").compactMap({ Double($0) }), n.count == 4 else { return nil }
        return CGRect(x: n[0], y: n[1], width: n[2], height: n[3])
    }

    private static func pid(of element: AXUIElement) -> pid_t {
        var pid: pid_t = 0
        return AXUIElementGetPid(element, &pid) == .success ? pid : 0
    }

    /// The slot of every item in the menu bar, once each.
    private static func barSlots(_ windows: [AXUIElement]) -> [CGRect] {
        var seen = Set<String>()
        return windows.flatMap { children($0) }.compactMap { frame($0) }.filter { frame in
            frame.width < 600 && seen.insert("\(frame.minX) \(frame.minY) \(frame.width) \(frame.height)").inserted
        }
    }

    /// Clicks the menu bar item at `point`, the way a click there would. Used for items the cover shows moved.
    /// A right click asks for the item's menu, which is what most items show on a right click.
    static func press(at point: CGPoint, secondary: Bool) {
        var candidates: [AXUIElement] = statusItems(of: menuBarAgentID)
        // The menu bar's slots say which apps own the items there, so only those apps are asked.
        var owners = Set<pid_t>()
        for window in agentWindows() {
            for slot in children(window) where frame(slot)?.contains(point) == true {
                candidates.append(slot)
                for owner in children(slot) {
                    var pid: pid_t = 0
                    if AXUIElementGetPid(owner, &pid) == .success { owners.insert(pid) }
                }
            }
        }
        for pid in owners {
            let app = AXUIElementCreateApplication(pid)
            AXUIElementSetMessagingTimeout(app, 0.25)
            if let bar = value(app, kAXExtrasMenuBarAttribute), CFGetTypeID(bar) == AXUIElementGetTypeID() {
                candidates += children(bar as! AXUIElement)
            }
        }
        let hits = candidates.compactMap { element in frame(element).map { (element, $0) } }.filter { $0.1.contains(point) }
        guard let target = hits.min(by: { $0.1.width * $0.1.height < $1.1.width * $1.1.height })?.0 else { return }
        if secondary, AXUIElementPerformAction(target, kAXShowMenuAction as CFString) == .success { return }
        AXUIElementPerformAction(target, kAXPressAction as CFString)
    }

    // MARK: - Matching

    private static func isIcon(_ element: AXUIElement) -> Bool {
        string(element, kAXIdentifierAttribute) == pillPrefix + systemAgentID || labels(element).contains(where: { isLabel($0) })
    }

    private static func isLabel(_ label: String) -> Bool { symbolLabels.contains(label) || label.hasPrefix(englishLabel) }

    private static func labels(_ element: AXUIElement) -> [String] {
        [kAXDescriptionAttribute, kAXTitleAttribute].compactMap { string(element, $0) }.filter { !$0.isEmpty }
    }

    /// The outermost matching elements inside `element`.
    private static func find(in element: AXUIElement, depth: Int) -> [AXUIElement] {
        if isIcon(element) { return [element] }
        guard depth < 8, !belongsToAnotherApp(element) else { return [] }
        return children(element).flatMap { find(in: $0, depth: depth + 1) }
    }

    /// The menu bar's window holds other apps' status items, and through them those apps' entire menus. Never go in.
    private static func belongsToAnotherApp(_ element: AXUIElement) -> Bool {
        [kAXApplicationRole, kAXMenuBarRole, kAXMenuRole].contains(string(element, kAXRoleAttribute) ?? "")
    }

    // MARK: - Reading the screen

    private struct Window { var owner: String, level: Int, frame: CGRect }

    private static let topmostLevel = Int(CGWindowLevelForKey(.maximumWindow)) - 1

    private static func isSystem(_ window: Window) -> Bool { ["MenuBarAgent", "Window Server"].contains(window.owner) }

    private static func screenWindows() -> [Window] {
        let windows = CGWindowListCopyWindowInfo(.optionOnScreenOnly, kCGNullWindowID) as? [[String: Any]] ?? []
        return windows.compactMap { window in
            guard let level = window[kCGWindowLayer as String] as? Int,
                  let bounds = window[kCGWindowBounds as String] as? NSDictionary,
                  let frame = CGRect(dictionaryRepresentation: bounds) else { return nil }
            return Window(owner: window[kCGWindowOwnerName as String] as? String ?? "", level: level, frame: frame)
        }
    }

    private static func menuBarAgents() -> [AXUIElement] {
        NSRunningApplication.runningApplications(withBundleIdentifier: menuBarAgentID).map { element(for: $0) }
    }

    private static func element(for app: NSRunningApplication) -> AXUIElement {
        let element = AXUIElementCreateApplication(app.processIdentifier)
        AXUIElementSetMessagingTimeout(element, 0.25)
        return element
    }

    /// MenuBarAgent's windows: the menu bar's items and, on some Macs, the capsule around the camera.
    private static func agentWindows() -> [AXUIElement] {
        menuBarAgents().flatMap { value($0, kAXWindowsAttribute) as? [AXUIElement] ?? [] }
    }

    private static func children(_ element: AXUIElement) -> [AXUIElement] {
        value(element, kAXChildrenAttribute) as? [AXUIElement] ?? []
    }

    private static func statusItems(of bundleID: String) -> [AXUIElement] {
        NSRunningApplication.runningApplications(withBundleIdentifier: bundleID).flatMap { app -> [AXUIElement] in
            guard let bar = value(element(for: app), kAXExtrasMenuBarAttribute), CFGetTypeID(bar) == AXUIElementGetTypeID() else { return [] }
            return children(bar as! AXUIElement)
        }
    }

    private static func value(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
        var value: CFTypeRef?
        return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
    }

    private static func string(_ element: AXUIElement, _ name: String) -> String? { value(element, name) as? String }

    private static func frame(_ element: AXUIElement) -> CGRect? {
        guard let value = value(element, "AXFrame"), CFGetTypeID(value) == AXValueGetTypeID() else { return nil }
        var rect = CGRect.zero
        guard AXValueGetValue(value as! AXValue, .cgRect, &rect), rect.width > 0, rect.height > 0 else { return nil }
        return rect
    }


    // MARK: - Diagnostics

    /// Where macOS puts the icon on this Mac, for support. Everything that belongs to another app is left out.
    static func diagnostics() -> String {
        func text(_ r: CGRect) -> String { String(format: "(%.1f, %.1f, %.1f x %.1f)", r.minX, r.minY, r.width, r.height) }
        var lines: [String] = []
        for screen in NSScreen.screens {
            lines.append("Screen \(text(screen.frame)) scale \(screen.backingScaleFactor) safe top \(screen.safeAreaInsets.top)"
                + " left \(screen.auxiliaryTopLeftArea.map(text) ?? "-") right \(screen.auxiliaryTopRightArea.map(text) ?? "-")")
        }
        lines.append("\nMenu bar windows")
        for window in screenWindows() where isSystem(window) && window.frame.minY < 60 && window.frame.height < 200 {
            lines.append("  \(window.owner) level \(window.level) \(text(window.frame))")
        }
        // Only identifiers known to be the system's own are printed; an app's can name the app.
        func describe(_ element: AXUIElement, depth: Int) {
            let isWindow = string(element, kAXRoleAttribute) == kAXWindowRole
            let found = isIcon(element)
            if isWindow || found {
                let id = string(element, kAXIdentifierAttribute)
                let known = id.map { $0 == "ax-center-hud-window" || $0 == pillPrefix + systemAgentID } ?? false
                lines.append(String(repeating: "  ", count: depth + 1) + "\(isWindow ? "Window" : "ICON") id \(known ? id! : id == nil ? "-" : "(other)") \(frame(element).map(text) ?? "-")")
            }
            guard depth < 8, !belongsToAnotherApp(element) else { return }
            children(element).prefix(60).forEach { describe($0, depth: depth + 1) }
        }
        lines.append("\nMenuBarAgent windows")
        agentWindows().forEach { describe($0, depth: 0) }
        lines.append("\nMenuBarAgent items")
        statusItems(of: menuBarAgentID).forEach { describe($0, depth: 0) }
        lines.append("\nAXVisualSupportAgent items")
        statusItems(of: agentID).forEach { describe($0, depth: 0) }
        lines.append("\nSlots")
        for window in agentWindows() {
            let slots = children(window).compactMap { frame($0) }.filter { $0.width < 600 }.sorted { $0.minX < $1.minX }
            if !slots.isEmpty { lines.append("  " + slots.map(text).joined(separator: " ")) }
        }
        lines.append("\nFound")
        lines += (icons() ?? []).map {
            "  \($0.form) \(text($0.frame)) space \($0.spaceBefore) \($0.spaceAfter) level \($0.level)"
                + " slot \($0.slot.map(text) ?? "-") row from \($0.rowStart.map { String(format: "%.1f", $0) } ?? "-")"
        }
        lines.append("\nCovers")
        for window in screenWindows() where window.owner == ProcessInfo.processInfo.processName && window.level >= Int(CGWindowLevelForKey(.assistiveTechHighWindow)) {
            lines.append("  level \(window.level) \(text(window.frame))")
        }
        return lines.joined(separator: "\n")
    }
}
