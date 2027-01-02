import AppKit

struct Observed {
    let pid: pid_t
    let number: UInt32
    let slot: Slot

    // Resolve the handle only on the active desktop. Never infer ownership
    // from a frame or use a cached AX element after a desktop switch.
    func handle() -> LiveWindow? {
        guard let app = NSRunningApplication(processIdentifier: pid), app.bundleIdentifier == slot.bundle,
              !app.isHidden, !app.isTerminated, canControl(slot.bundle),
              let window = Windows.candidates(pid)?.first(where: { Spaces.number($0.element) == number }),
              window.minimized == slot.minimized, window.frame.near(slot.frame),
              let desktops = try? Spaces.desktops(includeWindows: true),
              let desktop = Inventory.uniqueSpace(number, in: desktops), desktop.key == slot.space,
              desktop.active, window.minimized || desktop.normal.contains(number) else { return nil }
        return window
    }
}

struct Inventory {
    let desktops: [Desktop]
    let screens: [Screen]
    var windows: [Observed] = []
    var apps: [String] = []
    var unavailable = Set<String>()
    var hidden = Set<String>()

    var active: [String] { desktops.filter(\.active).map(\.key) }
    var layout: Layout { Layout(screens: screens, windows: windows.map(\.slot), apps: apps) }

    static func uniqueSpace(_ number: UInt32, in desktops: [Desktop]) -> Desktop? {
        let owners = desktops.filter { $0.all.contains(number) }
        return owners.count == 1 ? owners.first : nil
    }

    enum Surface {
        case window(Desktop), lastFrame(Desktop), helper, ambiguous
    }

    static func classify(_ number: UInt32, desktops: [Desktop], standard: Bool?, minimized: Bool,
                         hidden: Bool) -> Surface {
        guard let desktop = uniqueSpace(number, in: desktops) else {
            // Some apps keep invisible helper surfaces on zero or all Spaces
            // alongside their last real, closed window.
            if standard == true || desktops.contains(where: { $0.normal.contains(number) }) {
                return .ambiguous
            }
            return .helper
        }
        if hidden || (!minimized && !desktop.normal.contains(number)) { return .lastFrame(desktop) }
        // Exclude transient panels on the current desktop. Elsewhere,
        // AXWindows can be empty even when standard windows exist.
        if desktop.active && standard == false { return .ambiguous }
        return .window(desktop)
    }

    static func displays() throws -> [Screen] {
        let screens = NSScreen.screens
        guard let primary = screens.first else { throw RerackError("No displays connected.") }
        return try screens.map { screen in
            guard let number = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? UInt32,
                  let uuid = CGDisplayCreateUUIDFromDisplayID(number)?.takeRetainedValue()
            else { throw RerackError("Unable to identify a display.") }
            let visible = screen.visibleFrame
            let area = CGRect(x: visible.minX, y: primary.frame.maxY - visible.maxY,
                              width: visible.width, height: visible.height)
            return Screen(id: CFUUIDCreateString(nil, uuid) as String, area: area)
        }
    }

    static func displayID(for frame: CGRect, on screens: [Screen]) -> String? {
        let overlaps = screens.compactMap { screen -> (String, CGFloat)? in
            let overlap = screen.area.intersection(frame)
            guard !overlap.isEmpty else { return nil }
            return (screen.id, overlap.width * overlap.height)
        }
        return overlaps.max(by: { $0.1 < $1.1 })?.0
    }

    static func capture(saving: Bool = false, only: Set<String>? = nil) throws -> Inventory {
        let desktops = try Spaces.desktops(includeWindows: true)
        let screens = try displays()
        guard let rows = CGWindowListCopyWindowInfo(.excludeDesktopElements, kCGNullWindowID) as? [[String: Any]]
        else { throw RerackError("Could not read the current windows.") }

        var inventory = Inventory(desktops: desktops, screens: screens)
        for app in NSWorkspace.shared.runningApplications where app.activationPolicy == .regular && !app.isTerminated {
            guard let bundle = app.bundleIdentifier, Windows.validApp(bundle),
                  only?.contains(bundle) ?? true else { continue }
            let pid = app.processIdentifier
            guard canControl(bundle) else {
                inventory.unavailable.insert(bundle)
                continue
            }
            if app.isHidden { inventory.hidden.insert(bundle) }
            let candidates = Windows.candidates(pid)
            if candidates == nil { inventory.unavailable.insert(bundle) }
            let standard = Set((candidates ?? []).compactMap { Spaces.number($0.element) })
            let dock = Set((candidates ?? []).filter(\.minimized).compactMap { Spaces.number($0.element) })
            var closed: [Observed] = []
            let before = inventory.windows.count
            var ambiguous = false
            // WindowServer sees off-Space windows omitted by AXWindows.
            // Inspect numeric geometry only. Do not fetch any window titles.
            for row in rows {
                guard row[kCGWindowOwnerPID as String] as? pid_t == pid,
                      row[kCGWindowLayer as String] as? Int == 0,
                      let number = row[kCGWindowNumber as String] as? UInt32,
                      let bounds = row[kCGWindowBounds as String] as? NSDictionary,
                      let frame = CGRect(dictionaryRepresentation: bounds), frame.isUsable,
                      frame.width >= 96, frame.height >= 70 else { continue }
                let surface = classify(number, desktops: desktops,
                                       standard: candidates == nil ? nil : standard.contains(number),
                                       minimized: dock.contains(number), hidden: app.isHidden)
                let desktop: Desktop
                switch surface {
                case .window(let owner), .lastFrame(let owner): desktop = owner
                case .ambiguous:
                    ambiguous = true
                    continue
                case .helper: continue
                }
                // An unplugged monitor can strand a window offscreen. Keep it
                // available to match and move, never save it as a new target.
                let display = displayID(for: frame, on: screens)
                if display == nil && saving {
                    if case .window = surface { ambiguous = true }
                    continue
                }
                let slot = Slot(bundle: bundle, space: desktop.key, display: display ?? "",
                                frame: frame, minimized: dock.contains(number))
                let window = Observed(pid: pid, number: number, slot: slot)
                if case .lastFrame = surface {
                    closed.append(window)
                } else {
                    inventory.windows.append(window)
                }
            }
            // Even when another window is present, an ambiguous surface
            // blocks requesting a duplicate. Verified matches can still move.
            if ambiguous && (!saving || inventory.windows.count == before) {
                inventory.unavailable.insert(bundle)
            }
            guard inventory.windows.count == before else { continue }
            if !saving {
                // An app-only target can finish launching without creating an AX window.
                // Never use this as a match for a saved window or its last known frame.
                if app.isFinishedLaunching && !app.isHidden && !inventory.apps.contains(bundle) {
                    inventory.apps.append(bundle)
                }
                continue
            }
            guard !inventory.unavailable.contains(bundle) else { continue }
            // Slack can preserve one last rectangle after the red close button.
            if closed.count == 1 && bundle != "com.apple.finder" && bundle != "com.google.Chrome" {
                inventory.windows.append(closed[0])
            } else if bundle != "com.apple.finder", !inventory.apps.contains(bundle), candidates?.isEmpty == true {
                inventory.apps.append(bundle)
            }
        }
        inventory.apps.removeAll { id in inventory.windows.contains { $0.slot.bundle == id } }
        return inventory
    }
}
