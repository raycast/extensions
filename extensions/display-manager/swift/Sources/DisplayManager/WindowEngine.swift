import AppKit
@preconcurrency import ApplicationServices
import CoreGraphics
import Darwin
import Foundation
#if !ENGINE_TEST
import RaycastSwiftMacros
#endif

private struct Display {
    let number: Int
    let id: UInt32
    let uuid: String
    let name: String
    let bounds: CGRect
    let workArea: CGRect
    let primary: Bool
    let pixelWidth: Int
    let pixelHeight: Int
}

private struct DisplayInfo: Encodable {
    let number: Int
    let id: UInt32
    let uuid: String
    let name: String
    let primary: Bool
    let x: Double
    let y: Double
    let width: Double
    let height: Double
    let workX: Double
    let workY: Double
    let workWidth: Double
    let workHeight: Double
    let pixelWidth: Int
    let pixelHeight: Int
}

private struct VisibleWindow {
    let id: CGWindowID
    let pid: pid_t
    let frame: CGRect
}

private struct Candidate {
    let element: AXUIElement
    let windowID: CGWindowID
    let pid: pid_t
    let frame: CGRect
    let display: Display
    let app: String
    var needsHitValidation = false
}

private struct MoveResult: Encodable {
    var elapsedMs = 0
    var discoveryMs = 0
    var transferMs = 0
    var moved = 0
    var failed = 0
    var skipped = 0
    var constrained = 0
    var skipReasons: [String: Int] = [:]
    var details: [String] = []
    var appTimingsMs: [String: Int] = [:]

    mutating func skip(_ reason: String, count: Int = 1) {
        skipped += count
        skipReasons[reason, default: 0] += count
    }
}

private struct EngineError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

// Coordinates use logical points, with the primary display's top-left as the origin.
@MainActor private func displays() -> [Display] {
    let screens = NSScreen.screens
    guard let primary = screens.first else { return [] }
    let primaryID = CGMainDisplayID()
    let flipY = primary.frame.maxY
    let raw = screens.compactMap { screen -> (NSScreen, UInt32)? in
        guard let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber else { return nil }
        return (screen, id.uint32Value)
    }.sorted {
        if ($0.1 == primaryID) != ($1.1 == primaryID) { return $0.1 == primaryID }
        if $0.0.frame.minX != $1.0.frame.minX { return $0.0.frame.minX < $1.0.frame.minX }
        if $0.0.frame.maxY != $1.0.frame.maxY { return $0.0.frame.maxY > $1.0.frame.maxY }
        return $0.1 < $1.1
    }
    return raw.enumerated().map { index, item in
        let (screen, id) = item
        let visible = screen.visibleFrame
        let work = CGRect(x: visible.minX, y: flipY - visible.maxY, width: visible.width, height: visible.height)
        let frame = screen.frame
        let bounds = CGRect(x: frame.minX, y: flipY - frame.maxY, width: frame.width, height: frame.height)
        let mode = CGDisplayCopyDisplayMode(id)
        let uuid = CGDisplayCreateUUIDFromDisplayID(id).map { CFUUIDCreateString(nil, $0.takeRetainedValue()) as String } ?? ""
        return Display(number: index + 1, id: id, uuid: uuid, name: screen.localizedName, bounds: bounds,
                       workArea: work, primary: id == primaryID,
                       pixelWidth: mode?.pixelWidth ?? CGDisplayPixelsWide(id), pixelHeight: mode?.pixelHeight ?? CGDisplayPixelsHigh(id))
    }
}

private func readAttribute(_ element: AXUIElement, _ name: String) -> (value: CFTypeRef?, status: AXError) {
    var value: CFTypeRef?
    let status = AXUIElementCopyAttributeValue(element, name as CFString, &value)
    return (value, status)
}

private func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
    let result = readAttribute(element, name)
    return result.status == .success ? result.value : nil
}

private func boolAttribute(_ element: AXUIElement, _ name: String) -> Bool {
    (attribute(element, name) as? NSNumber)?.boolValue ?? false
}

private func elementAttribute(_ element: AXUIElement, _ name: String) -> AXUIElement? {
    guard let value = attribute(element, name), CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
    return (value as! AXUIElement)
}

private func frameOf(_ element: AXUIElement) -> CGRect? {
    guard let p = attribute(element, kAXPositionAttribute), CFGetTypeID(p) == AXValueGetTypeID(),
          let s = attribute(element, kAXSizeAttribute), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
    var point = CGPoint.zero
    var size = CGSize.zero
    guard AXValueGetValue(p as! AXValue, .cgPoint, &point),
          AXValueGetValue(s as! AXValue, .cgSize, &size) else { return nil }
    let frame = CGRect(origin: point, size: size)
    return validFrame(frame) ? frame : nil
}

private func canSet(_ element: AXUIElement, _ name: String) -> Bool {
    var flag: DarwinBoolean = false
    return AXUIElementIsAttributeSettable(element, name as CFString, &flag) == .success && flag.boolValue
}

private func setPosition(_ element: AXUIElement, _ point: CGPoint) -> Bool {
    var value = point
    guard let ax = AXValueCreate(.cgPoint, &value) else { return false }
    return AXUIElementSetAttributeValue(element, kAXPositionAttribute as CFString, ax) == .success
}

private func setSize(_ element: AXUIElement, _ size: CGSize) -> Bool {
    var value = size
    guard let ax = AXValueCreate(.cgSize, &value) else { return false }
    return AXUIElementSetAttributeValue(element, kAXSizeAttribute as CFString, ax) == .success
}

private func describeFrame(_ frame: CGRect?) -> String {
    guard let frame else { return "unavailable" }
    return "[x=\(frame.minX), y=\(frame.minY), w=\(frame.width), h=\(frame.height)]"
}

private func visibleWindows() throws -> [VisibleWindow] {
    guard let rows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
        throw EngineError(message: "Unable to enumerate on-screen windows.")
    }
    return rows.compactMap { row in
        guard (row[kCGWindowLayer as String] as? NSNumber)?.intValue == 0,
              let id = row[kCGWindowNumber as String] as? NSNumber,
              let pid = row[kCGWindowOwnerPID as String] as? NSNumber,
              let dictionary = row[kCGWindowBounds as String] as? [String: Any],
              let frame = CGRect(dictionaryRepresentation: dictionary as CFDictionary), validFrame(frame) else { return nil }
        return VisibleWindow(id: id.uint32Value, pid: pid.int32Value, frame: frame)
    }
}

private func owningDisplay(_ frame: CGRect, _ screens: [Display]) -> Display? {
    guard let screen = screens.max(by: { overlapArea(frame, $0.bounds) < overlapArea(frame, $1.bounds) }),
          overlapArea(frame, screen.bounds) > 0 else { return nil }
    return screen
}

private struct WindowHit {
    let element: AXUIElement
    let point: CGPoint
}

private func hitWindow(_ window: VisibleWindow, in visible: [VisibleWindow], screens: [Display],
                       allowed: [AXUIElement]) -> WindowHit? {
    guard let index = visible.firstIndex(where: { $0.id == window.id }),
          let screen = owningDisplay(window.frame, screens) else { return nil }
    let viewport = window.frame.intersection(screen.bounds)
    let regions = exposedRegions(of: viewport, behind: visible.prefix(index).map(\.frame))
    let system = AXUIElementCreateSystemWide()
    for region in regions.prefix(5) {
        let point = CGPoint(x: region.midX, y: region.midY)
        var hit: AXUIElement?
        guard AXUIElementCopyElementAtPosition(system, Float(point.x), Float(point.y), &hit) == .success,
              let hit else { continue }
        let windowElement = (attribute(hit, kAXRoleAttribute) as? String) == kAXWindowRole ? hit : elementAttribute(hit, kAXWindowAttribute)
        guard let windowElement else { continue }
        var pid: pid_t = 0
        guard AXUIElementGetPid(windowElement, &pid) == .success, pid == window.pid,
              allowed.contains(where: { CFEqual($0, windowElement) }) else { continue }
        return WindowHit(element: windowElement, point: point)
    }
    return nil
}

@MainActor private func candidates(_ screens: [Display], sources: Set<Int>, diagnostics: Bool = false, windowIDs: Set<CGWindowID>? = nil, onDeferred: ((CGWindowID, String) -> Void)? = nil, result: inout MoveResult) throws -> [Candidate] {
    let visible = try visibleWindows()
    var found: [Candidate] = []
    for app in NSWorkspace.shared.runningApplications where app.activationPolicy == .regular && !app.isHidden {
        if app.bundleIdentifier == "com.raycast.macos" || app.bundleIdentifier == "com.raycast.macos.beta" { continue }
        let matching = visible.filter { $0.pid == app.processIdentifier }
        let inScope = matching.filter { sources.contains(owningDisplay($0.frame, screens)?.number ?? 0) && (windowIDs?.contains($0.id) ?? true) }
        if inScope.isEmpty { continue }
        let application = AXUIElementCreateApplication(app.processIdentifier)
        AXUIElementSetMessagingTimeout(application, 0.75)
        var windowValue: CFTypeRef?
        let windowStatus = AXUIElementCopyAttributeValue(application, kAXWindowsAttribute as CFString, &windowValue)
        guard windowStatus == .success, let windows = windowValue as? [AXUIElement] else {
            result.skip("uninspectableApp", count: inScope.count)
            result.details.append("Could not inspect \(app.localizedName ?? "application"); AXWindows status=\(windowStatus.rawValue).")
            continue
        }
        // Same-process CG/AX frame matching limits the operation to on-screen windows.
        // A public exposed-point hit can disambiguate stacked identical frames.
        // Fully occluded records are deferred until earlier windows have moved.
        let snapshots = windows.compactMap { element -> (AXUIElement, CGRect)? in
            guard let frame = frameOf(element) else { return nil }
            return (element, frame)
        }
        for visibleWindow in inScope {
            let matches = snapshots.filter { framesMatch($0.1, visibleWindow.frame) }
            let unique = matches.count == 1 && matching.filter({ framesMatch($0.frame, matches[0].1) }).count == 1
            let hit = unique || matches.isEmpty ? nil : hitWindow(visibleWindow, in: visible, screens: screens,
                                                                   allowed: matches.map { $0.0 })
            guard let element = unique ? matches.first?.0 : hit?.element else {
                let reason = matches.isEmpty ? "noAccessibilityMatch" : "ambiguousAccessibilityMatch"
                if let onDeferred { onDeferred(visibleWindow.id, reason) } else { result.skip(reason) }
                if diagnostics {
                    func distance(_ frame: CGRect) -> CGFloat {
                        abs(frame.minX - visibleWindow.frame.minX) + abs(frame.minY - visibleWindow.frame.minY) +
                        abs(frame.width - visibleWindow.frame.width) + abs(frame.height - visibleWindow.frame.height)
                    }
                    let nearest = snapshots.min { distance($0.1) < distance($1.1) }?.1
                    let visibleIndex = visible.firstIndex(where: { $0.id == visibleWindow.id }) ?? 0
                    let viewport = visibleWindow.frame.intersection(owningDisplay(visibleWindow.frame, screens)?.bounds ?? visibleWindow.frame)
                    let exposed = exposedRegions(of: viewport, behind: visible.prefix(visibleIndex).map(\.frame))
                    let hit = hitWindow(visibleWindow, in: visible, screens: screens, allowed: windows)
                    let hitDescription = hit.map { "yes at [x=\($0.point.x), y=\($0.point.y)], AX \(describeFrame(frameOf($0.element)))" } ?? "no exposed association"
                    result.details.append("\(app.localizedName ?? "Application"): AX matches=\(matches.count), AX windows=\(snapshots.count); visible \(describeFrame(visibleWindow.frame)); nearest AX \(describeFrame(nearest)); exposed regions=\(exposed.count); public hit match=\(hitDescription).")
                }
                continue
            }
            let frame = visibleWindow.frame
            let role = readAttribute(element, kAXRoleAttribute)
            let subrole = readAttribute(element, kAXSubroleAttribute)
            guard role.status == .success, subrole.status == .success,
                  (role.value as? String) == kAXWindowRole,
                  (subrole.value as? String) == kAXStandardWindowSubrole else {
                let reason = role.status == .success && subrole.status == .success ? "nonstandardWindow" : "unreadableWindowRole"
                result.skip(reason)
                let modal = readAttribute(element, kAXModalAttribute)
                let modalDescription = (modal.value as? NSNumber).map { String($0.boolValue) } ?? "unavailable"
                result.details.append("\(app.localizedName ?? "Application"): skipped \(reason); role=\((role.value as? String) ?? "unavailable") (status=\(role.status.rawValue)), subrole=\((subrole.value as? String) ?? "unavailable") (status=\(subrole.status.rawValue)), modal=\(modalDescription) (status=\(modal.status.rawValue)), position settable=\(canSet(element, kAXPositionAttribute)); frame \(describeFrame(frame)).")
                continue
            }
            guard !boolAttribute(element, kAXMinimizedAttribute) else {
                result.skip("minimizedWindow")
                continue
            }
            guard !screens.contains(where: { isLikelyNativeFullscreen(frame, bounds: $0.bounds, workArea: $0.workArea) }) else {
                result.skip("likelyNativeFullscreen")
                result.details.append("\(app.localizedName ?? "Application"): likely-fullscreen geometry exclusion \(describeFrame(frame)).")
                continue
            }
            guard canSet(element, kAXPositionAttribute), let screen = owningDisplay(frame, screens) else {
                result.skip("notMovable")
                continue
            }
            guard !found.contains(where: { CFEqual($0.element, element) }) else {
                if let onDeferred { onDeferred(visibleWindow.id, "ambiguousAccessibilityMatch") }
                else { result.skip("ambiguousAccessibilityMatch") }
                continue
            }
            found.append(Candidate(element: element, windowID: visibleWindow.id, pid: app.processIdentifier,
                                   frame: frame, display: screen, app: app.localizedName ?? "Application", needsHitValidation: !unique))
        }
    }
    return found
}

@MainActor private func focusedDisplay(_ screens: [Display]) async throws -> Display {
    let system = AXUIElementCreateSystemWide()
    AXUIElementSetMessagingTimeout(system, 0.25)
    // Allow Raycast's closeMainWindow to restore the previous application.
    for _ in 0..<8 {
        if let app = elementAttribute(system, kAXFocusedApplicationAttribute) {
            var pid: pid_t = 0
            if AXUIElementGetPid(app, &pid) == .success,
               let running = NSRunningApplication(processIdentifier: pid),
               running.bundleIdentifier != "com.raycast.macos", running.bundleIdentifier != "com.raycast.macos.beta",
               let window = elementAttribute(app, kAXFocusedWindowAttribute), let frame = frameOf(window),
               let display = owningDisplay(frame, screens) { return display }
        }
        try await Task.sleep(for: .milliseconds(50))
    }
    throw EngineError(message: "No focused application window was found. Focus a window and retry, or use Move All Windows with display numbers.")
}

@MainActor private func requireAccessibility() throws {
    let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
    guard AXIsProcessTrustedWithOptions(options) else {
        throw EngineError(message: "Accessibility access is required. Enable the requesting app in System Settings > Privacy & Security > Accessibility, then retry.")
    }
}

private func operationLock(_ supportPath: String) throws -> Int32 {
    try FileManager.default.createDirectory(atPath: supportPath, withIntermediateDirectories: true)
    let fd = open((supportPath as NSString).appendingPathComponent("operation.lock"), O_CREAT | O_RDWR | O_NOFOLLOW, S_IRUSR | S_IWUSR)
    guard fd >= 0 else { throw EngineError(message: "Unable to open the window-operation lock.") }
    guard flock(fd, LOCK_EX | LOCK_NB) == 0 else {
        close(fd)
        throw EngineError(message: "Another window operation is running. Retry after it finishes.")
    }
    return fd
}

// The reference is immutable, used only inside this invocation, and dispatched
// serially within its owning app by WindowTransferSession. AX IPC may block, so
// it runs off the main actor while AppKit display access stays on the main actor.
private final class NativeWindowAccess: @unchecked Sendable {
    let element: AXUIElement
    init(_ element: AXUIElement) {
        self.element = element
        // Setters can finish after their IPC acknowledgment times out. Visible
        // geometry, not the status code, controls completion and bounded retry.
        AXUIElementSetMessagingTimeout(element, 0.5)
    }

    func position(_ point: CGPoint) -> Bool { setPosition(element, point) }
    func resize(_ size: CGSize) -> Bool { setSize(element, size) }
}

// Settling observations share a snapshot. First writes take a fresh snapshot
// after waiting their turn behind other setters and app batches.
@MainActor private final class NativeTransferAccess: WindowTransferAccess {
    private let windows: [CGWindowID: Candidate]
    private let workers: [CGWindowID: NativeWindowAccess]
    private let screens: [Display]
    private var visible: [CGWindowID: VisibleWindow] = [:]
    private(set) var appTimingsMs: [String: Int] = [:]

    init(windows: [Candidate], screens: [Display]) {
        self.windows = Dictionary(uniqueKeysWithValues: windows.map { ($0.windowID, $0) })
        self.workers = Dictionary(uniqueKeysWithValues: windows.map { ($0.windowID, NativeWindowAccess($0.element)) })
        self.screens = screens
    }

    private func measured<T>(_ id: UInt32, _ body: () async -> T) async -> T {
        let started = ProcessInfo.processInfo.systemUptime
        defer {
            let app = windows[id]?.app ?? "Application"
            appTimingsMs[app, default: 0] += Int((ProcessInfo.processInfo.systemUptime - started) * 1000)
        }
        return await body()
    }

    func configurationIsCurrent() -> Bool {
        let current = NSScreen.screens
        guard current.count == screens.count, let primary = current.first else { return false }
        let flipY = primary.frame.maxY
        for screen in current {
            guard let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber,
                  let expected = screens.first(where: { $0.id == id.uint32Value }) else { return false }
            func converted(_ rect: CGRect) -> CGRect {
                CGRect(x: rect.minX, y: flipY - rect.maxY, width: rect.width, height: rect.height)
            }
            guard expected.bounds == converted(screen.frame), expected.workArea == converted(screen.visibleFrame) else { return false }
        }
        return true
    }

    func refreshObservations() {
        visible = Dictionary(uniqueKeysWithValues: ((try? visibleWindows()) ?? []).map { ($0.id, $0) })
    }

    func observe(_ id: UInt32, beforeFirstWrite: Bool) async -> WindowObservation? {
        guard let window = windows[id] else { return nil }
        guard beforeFirstWrite else {
            return WindowObservation(visible: visible[id].flatMap { $0.pid == window.pid ? $0.frame : nil })
        }
        let current = (try? visibleWindows()) ?? []
        let visual = current.first(where: { $0.id == id && $0.pid == window.pid })?.frame
        if window.needsHitValidation {
            // Recompute current z-order immediately before the first write. The
            // hit must still return this exact live AX reference from a point
            // exposed by this specific CG record, with matching process identity.
            guard let record = current.first(where: { $0.id == id && $0.pid == window.pid }),
                  framesMatch(record.frame, window.frame),
                  hitWindow(record, in: current, screens: screens, allowed: [window.element]) != nil else {
                return WindowObservation(visible: visual, associationVerified: false)
            }
            // AX hit validation can block. Bounds captured before it are not a
            // fresh pre-write observation when the user moves a window meanwhile.
            let latest = (try? visibleWindows()) ?? []
            return WindowObservation(visible: latest.first(where: { $0.id == id && $0.pid == window.pid })?.frame)
        }
        return WindowObservation(visible: visual)
    }

    func position(_ id: UInt32, _ point: CGPoint) async -> Bool {
        guard let worker = workers[id] else { return false }
        return await measured(id) { await Task.detached(priority: .userInitiated) { worker.position(point) }.value }
    }

    func resize(_ id: UInt32, _ size: CGSize) async -> Bool {
        guard let worker = workers[id] else { return false }
        return await measured(id) { await Task.detached(priority: .userInitiated) { worker.resize(size) }.value }
    }
}

@MainActor private func runMove(mode: String, source: Int, destination: Int, relativePosition: Bool,
                                scaleSize: Bool, keepInside: Bool, supportPath: String) async throws -> String {
    let started = ProcessInfo.processInfo.systemUptime
    let lock = try operationLock(supportPath)
    defer { flock(lock, LOCK_UN); close(lock) }
    let screens = displays()
    guard screens.count >= 2 else { throw EngineError(message: "Connect at least two displays in extended mode.") }
    // Set the timeout for all AX objects in this short-lived helper process.
    AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), 0.25)
    try requireAccessibility()
    var routes: [Int: Display] = [:]
    func screen(_ number: Int) throws -> Display {
        guard let result = screens.first(where: { $0.number == number }) else {
            throw EngineError(message: "Display \(number) is not connected. Run List Displays.")
        }
        return result
    }
    switch mode {
    case "move", "swap":
        let from = try screen(source)
        let to = try screen(destination)
        guard from.id != to.id else { throw EngineError(message: "Choose two different displays.") }
        routes[from.number] = to
        if mode == "swap" { routes[to.number] = from }
    case "gather":
        let to = try screen(destination)
        for from in screens where from.id != to.id { routes[from.number] = to }
    case "next", "previous":
        let focused = try await focusedDisplay(screens)
        guard let index = screens.firstIndex(where: { $0.id == focused.id }) else { throw EngineError(message: "The focused display disconnected.") }
        let offset = mode == "next" ? 1 : screens.count - 1
        routes[focused.number] = screens[(index + offset) % screens.count]
    default:
        throw EngineError(message: "Unknown command.")
    }
    var result = MoveResult()
    // Keep original IDs and routes for every pass. A newly moved window must
    // never become a reverse-route source during Swap's later discovery passes.
    let original = Dictionary(uniqueKeysWithValues: try visibleWindows().filter {
        routes[owningDisplay($0.frame, screens)?.number ?? 0] != nil
    }.map { ($0.id, $0) })
    var pending = Set(original.keys)
    var associationRetries: [CGWindowID: Int] = [:]
    var passes = 0
    var discoverySeconds: TimeInterval = 0
    var transferSeconds: TimeInterval = 0
    while !pending.isEmpty {
        var deferred: [CGWindowID: String] = [:]
        let discoveryStarted = ProcessInfo.processInfo.systemUptime
        let discovered = try candidates(screens, sources: Set(routes.keys), windowIDs: pending,
            onDeferred: { deferred[$0] = $1 }, result: &result)
        let valid = discovered.filter { window in
            guard let first = original[window.windowID], first.pid == window.pid,
                  framesMatch(first.frame, window.frame),
                  owningDisplay(first.frame, screens)?.id == window.display.id else {
                result.skip("windowChanged")
                return false
            }
            return true
        }
        // Resolve exposed ambiguous windows before ordinary incoming windows can
        // cover them during Swap. Smaller exposed windows go first. Every pass
        // remains restricted to original CG IDs and their original routes.
        let exposed = valid.filter(\.needsHitValidation).min { $0.frame.width * $0.frame.height < $1.frame.width * $1.frame.height }
        let snapshot: [Candidate]
        if let exposed {
            snapshot = [exposed]
            for window in valid where window.windowID != exposed.windowID { deferred[window.windowID] = "pendingDiscovery" }
        } else { snapshot = valid }
        discoverySeconds += ProcessInfo.processInfo.systemUptime - discoveryStarted
        if snapshot.isEmpty {
            for reason in deferred.values { result.skip(reason) }
            break
        }
        let transferStarted = ProcessInfo.processInfo.systemUptime
        let requests = snapshot.compactMap { window -> WindowTransferRequest? in
            guard let target = routes[window.display.number] else { return nil }
            return WindowTransferRequest(id: window.windowID, app: window.app, group: window.pid,
                placement: WindowPlacement(sourceFrame: window.frame, sourceArea: window.display.workArea,
                    targetArea: target.workArea, scaleSize: scaleSize, keepInside: keepInside, relativePosition: relativePosition),
                targetBounds: target.bounds, allDisplays: screens.map(\.bounds))
        }
        let access = NativeTransferAccess(windows: snapshot, screens: screens)
        var session = WindowTransferSession(requests)
        while !session.isComplete {
            await session.advance(using: access, now: { ProcessInfo.processInfo.systemUptime })
            if !session.isComplete { try await Task.sleep(for: .milliseconds(20)) }
        }
        var configurationChanged = false
        for transfer in session.results {
            if transfer.reason == "windowAssociationChanged" {
                let id = transfer.request.id
                associationRetries[id, default: 0] += 1
                if associationRetries[id, default: 0] <= 2 { deferred[id] = transfer.reason; continue }
            }
            switch transfer.outcome {
            case .moved: result.moved += 1
            case .constrained: result.moved += 1; result.constrained += 1
            case .failed: result.failed += 1
            case .skipped: result.skip(transfer.reason)
            }
            if transfer.reason == "displayConfigurationChanged" { configurationChanged = true }
            if transfer.outcome != .moved {
                let rollback = transfer.rollbackVerified.map { $0 ? "; original geometry restored" : "; rollback could not be verified" } ?? ""
                result.details.append("\(transfer.request.app): \(transfer.reason); before \(describeFrame(transfer.request.placement.sourceFrame)); requested \(describeFrame(transfer.request.placement.requestedFrame)); WindowServer \(describeFrame(transfer.observation?.visible))\(rollback).")
            }
        }
        for (app, time) in access.appTimingsMs { result.appTimingsMs[app, default: 0] += time }
        transferSeconds += ProcessInfo.processInfo.systemUptime - transferStarted
        pending = Set(deferred.keys)
        passes += 1
        if configurationChanged || passes > original.count * 3 {
            result.skip(configurationChanged ? "displayConfigurationChanged" : "windowAssociationChanged", count: pending.count)
            break
        }
    }
    result.discoveryMs = Int(discoverySeconds * 1000)
    result.transferMs = Int(transferSeconds * 1000)
    result.elapsedMs = Int((ProcessInfo.processInfo.systemUptime - started) * 1000)
    return String(decoding: try JSONEncoder().encode(result), as: UTF8.self)
}

@MainActor private func displayJSON() throws -> String {
    let info = displays().map { DisplayInfo(number: $0.number, id: $0.id, uuid: $0.uuid, name: $0.name, primary: $0.primary,
        x: Double($0.bounds.minX), y: Double($0.bounds.minY), width: Double($0.bounds.width), height: Double($0.bounds.height),
        workX: Double($0.workArea.minX), workY: Double($0.workArea.minY), workWidth: Double($0.workArea.width), workHeight: Double($0.workArea.height),
        pixelWidth: $0.pixelWidth, pixelHeight: $0.pixelHeight) }
    return String(decoding: try JSONEncoder().encode(info), as: UTF8.self)
}

private struct InspectionWindow: Encodable {
    let app: String
    let frame: CGRect
}

private struct InspectionDisplay: Encodable {
    let display: Int
    let bounds: CGRect
    let workArea: CGRect
    let eligible: [InspectionWindow]
    let skipped: Int
    let skipReasons: [String: Int]
    let details: [String]
}

@MainActor private func inspectionJSON() throws -> String {
    guard AXIsProcessTrusted() else {
        throw EngineError(message: "Accessibility access is unavailable. This read-only inspection does not request new permissions.")
    }
    AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), 0.5)
    let screens = displays()
    var reports: [InspectionDisplay] = []
    for screen in screens {
        var result = MoveResult()
        let eligible = try candidates(screens, sources: [screen.number], diagnostics: true, result: &result)
        reports.append(InspectionDisplay(display: screen.number, bounds: screen.bounds, workArea: screen.workArea,
            eligible: eligible.map { InspectionWindow(app: $0.app, frame: $0.frame) }, skipped: result.skipped,
            skipReasons: result.skipReasons, details: result.details))
    }
    return String(decoding: try JSONEncoder().encode(reports), as: UTF8.self)
}

#if !ENGINE_TEST
@raycast func inspectWindowEligibility() async throws -> String {
    try await MainActor.run { try inspectionJSON() }
}

@raycast func listDisplays() async throws -> String {
    try await MainActor.run { try displayJSON() }
}

@raycast func moveWindows(mode: String, source: Int, destination: Int, relativePosition: Bool,
                          scaleSize: Bool, keepInside: Bool, supportPath: String) async throws -> String {
    try await runMove(mode: mode, source: source, destination: destination, relativePosition: relativePosition,
                      scaleSize: scaleSize, keepInside: keepInside, supportPath: supportPath)
}
#else
@MainActor func testDisplays() throws -> String { try displayJSON() }
func testAccessibility() -> Bool { AXIsProcessTrusted() }
#endif
