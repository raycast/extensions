import AppKit
import ApplicationServices

struct Desktop {
    let key: String
    let display: String
    // Mission Control includes full-screen thumbnails in this ordering.
    let index: Int
    let total: Int
    let active: Bool
    let normal: Set<UInt32>
    let all: Set<UInt32>
}

enum Spaces {
    // AXWindows may omit windows on other desktops. Resolve read-only system
    // metadata at runtime so an OS change cannot prevent the helper loading.
    private typealias Connection = @convention(c) () -> Int32
    private typealias Managed = @convention(c) (Int32) -> Unmanaged<CFArray>?
    private typealias Windows = @convention(c) (
        Int32, UInt32, CFArray, UInt32, UnsafeMutablePointer<UInt64>, UnsafeMutablePointer<UInt64>
    ) -> Unmanaged<CFArray>?
    private typealias Number = @convention(c) (AXUIElement, UnsafeMutablePointer<UInt32>) -> Int32

    private static func resolve<T>(_ name: String, as type: T.Type) -> T? {
        guard let address = dlsym(UnsafeMutableRawPointer(bitPattern: -2), name) else { return nil }
        return unsafeBitCast(address, to: T.self)
    }

    private static let connection = resolve("CGSMainConnectionID", as: Connection.self)
    private static let managed = resolve("CGSCopyManagedDisplaySpaces", as: Managed.self)
    private static let windows = resolve("CGSCopyWindowsWithOptionsAndTags", as: Windows.self)
    private static let windowNumber = resolve("_AXUIElementGetWindow", as: Number.self)

    static func number(_ element: AXUIElement) -> UInt32? {
        var id: UInt32 = 0
        guard windowNumber?(element, &id) == 0, id > 0 else { return nil }
        return id
    }

    private static func ids(_ cid: Int32, _ space: UInt64, options: UInt32) throws -> Set<UInt32> {
        var set: UInt64 = 0, clear: UInt64 = 0
        let query = [NSNumber(value: space)] as CFArray
        guard let list = windows?(cid, 0, query, options, &set, &clear)?.takeRetainedValue(),
              let numbers = list as? [UInt32], !numbers.contains(0) else {
            throw RerackError("Cannot verify which windows belong to each desktop.")
        }
        return Set(numbers)
    }

    static func desktops(includeWindows: Bool = false) throws -> [Desktop] {
        let unavailable = RerackError("Cannot read the current macOS desktop arrangement.")
        guard let cid = connection?(), let list = managed?(cid)?.takeRetainedValue(),
              let groups = list as? [[String: Any]], !includeWindows || windowNumber != nil
        else { throw unavailable }

        // A partial inventory can make a window shared by multiple Spaces
        // look unique. Reject it rather than positioning the wrong window.
        var result: [Desktop] = []
        var keys = Set<String>()
        for group in groups {
            guard let display = group["Display Identifier"] as? String,
                  let current = group["Current Space"] as? [String: Any],
                  let active = current["ManagedSpaceID"] as? UInt64,
                  let rows = group["Spaces"] as? [[String: Any]], !rows.isEmpty
            else { throw unavailable }
            for (index, row) in rows.enumerated() {
                guard let kind = row["type"] as? Int else { throw unavailable }
                guard kind == 0 else { continue }
                guard let id = row["ManagedSpaceID"] as? UInt64, id > 0 else { throw unavailable }
                let uuid = row["uuid"] as? String ?? ""
                let key = UUID(uuidString: uuid) == nil ? "space-\(id)" : uuid
                guard keys.insert(key).inserted else { throw unavailable }
                result.append(Desktop(
                    key: key, display: display, index: index, total: rows.count, active: id == active,
                    normal: includeWindows ? try ids(cid, id, options: 2) : [],
                    all: includeWindows ? try ids(cid, id, options: 7) : []
                ))
            }
        }
        guard !result.isEmpty else { throw unavailable }
        return result
    }

    static var missionHost: String {
        if #available(macOS 27, *) { return "com.apple.WindowManager" }
        return "com.apple.dock"
    }

    private static func screenID(_ display: String) -> CGDirectDisplayID? {
        if display == "Main" || display.isEmpty { return CGMainDisplayID() }
        let matches = NSScreen.screens.compactMap { screen -> CGDirectDisplayID? in
            guard let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? UInt32,
                  let uuid = CGDisplayCreateUUIDFromDisplayID(id)?.takeRetainedValue(),
                  CFUUIDCreateString(nil, uuid) as String == display else { return nil }
            return id
        }
        return matches.count == 1 ? matches.first : nil
    }

    private static func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
        return value
    }

    private static func matches(_ element: AXUIElement, _ screen: CGDirectDisplayID) -> Bool {
        if let id = attribute(element, "AXDisplayID") { return id as? UInt32 == screen }
        // Older versions expose only the frame of the whole display group.
        var origin = CGPoint.zero
        var size = CGSize.zero
        guard let position = attribute(element, kAXPositionAttribute),
              let dimensions = attribute(element, kAXSizeAttribute),
              CFGetTypeID(position) == AXValueGetTypeID(), CFGetTypeID(dimensions) == AXValueGetTypeID(),
              AXValueGetValue(position as! AXValue, .cgPoint, &origin),
              AXValueGetValue(dimensions as! AXValue, .cgSize, &size) else { return false }
        let frame = CGDisplayBounds(screen)
        return abs(origin.x - frame.minX) <= 2 && abs(origin.y - frame.minY) <= 2
            && abs(size.width - frame.width) <= 2 && abs(size.height - frame.height) <= 2
    }

    private static func children(_ element: AXUIElement) -> [AXUIElement]? {
        guard let rows = attribute(element, kAXChildrenAttribute) as? [CFTypeRef],
              rows.count <= 256, rows.allSatisfy({ CFGetTypeID($0) == AXUIElementGetTypeID() })
        else { return nil }
        return rows.map { $0 as! AXUIElement }
    }

    // Resolve only by stable AX identifiers and physical display. No window
    // titles, localized labels, screen coordinates or simulated keystrokes.
    private static func group(_ parent: AXUIElement, _ name: String, screen: CGDirectDisplayID? = nil) -> AXUIElement? {
        guard let rows = children(parent) else { return nil }
        var found: AXUIElement?
        for child in rows {
            AXUIElementSetMessagingTimeout(child, 0.15)
            guard attribute(child, kAXIdentifierAttribute) as? String == name else { continue }
            if let screen, !matches(child, screen) { continue }
            guard found == nil else { return nil }
            found = child
        }
        return found
    }

    private static func toggleMissionControl() -> Bool {
        let url = URL(fileURLWithPath: "/System/Applications/Mission Control.app")
        guard Bundle(url: url)?.bundleIdentifier == "com.apple.exposelauncher" else { return false }
        let config = NSWorkspace.OpenConfiguration()
        config.promptsUserIfNeeded = false
        NSWorkspace.shared.openApplication(at: url, configuration: config, completionHandler: nil)
        return true
    }

    private static func pause(_ seconds: TimeInterval) {
        RunLoop.main.run(until: Date(timeIntervalSinceNow: seconds))
    }

    static func select(_ key: String, wake: Bool = false) -> Bool {
        func target() -> Desktop? { try? desktops().first { $0.key == key } }
        guard let desktop = target() else { return false }
        if desktop.active { return true }
        guard desktop.total <= 256, canControl(missionHost),
              let screen = screenID(desktop.display), screen != 0 else { return false }
        let hosts = NSRunningApplication.runningApplications(withBundleIdentifier: missionHost).filter { !$0.isTerminated }
        guard hosts.count == 1, let pid = hosts.first?.processIdentifier, pid > 0 else { return false }
        let owner = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(owner, 0.2)
        func displayGroup() -> AXUIElement? {
            guard let root = missionHost == "com.apple.dock" ? group(owner, "mc") : owner else { return nil }
            return group(root, "mc.display", screen: screen)
        }

        guard displayGroup() == nil, toggleMissionControl() else { return false }
        var selected = false
        defer {
            // After a successful press the previous AX tree can linger as
            // the animation finishes. Toggling then could reopen the overview.
            if !selected, displayGroup() != nil { _ = toggleMissionControl() }
        }
        // Wait for Mission Control's entry animation before pressing a button.
        pause(0.4)
        let deadline = ProcessInfo.processInfo.systemUptime + 2
        while ProcessInfo.processInfo.systemUptime < deadline {
            pause(0.05)
            guard let display = displayGroup(), let bar = group(display, "mc.spaces"),
                  let list = group(bar, "mc.spaces.list"), let buttons = children(list),
                  buttons.count == desktop.total, buttons.indices.contains(desktop.index) else { continue }
            let button = buttons[desktop.index]
            AXUIElementSetMessagingTimeout(button, 0.4)
            guard attribute(button, kAXRoleAttribute) as? String == kAXButtonRole,
                  let current = target(), current.display == desktop.display,
                  current.total == desktop.total, current.index == desktop.index else { return false }
            // AXPress can lose its reply as the thumbnail disappears. Verify
            // the active desktop instead. Wake Dock windows immediately.
            AXUIElementPerformAction(button, kAXPressAction as CFString)
            let limit = ProcessInfo.processInfo.systemUptime + 3
            while ProcessInfo.processInfo.systemUptime < limit {
                pause(0.05)
                guard target()?.active == true else { continue }
                if !wake {
                    pause(0.45)
                    guard target()?.active == true else { continue }
                }
                selected = true
                return true
            }
            return false
        }
        return false
    }
}
