import AppKit
import ApplicationServices
import Synchronization

// Resolve the scoped keys at runtime so an earlier SDK can still build Rerack.
// Never fall back to a general trust check on a Mac with per-app permissions.
private func trustConstant(_ name: String) -> String? {
    guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), name) else { return nil }
    return symbol.load(as: Unmanaged<CFString>?.self)?.takeUnretainedValue() as String?
}

func canControl(_ bundle: String, prompt: Bool = false) -> Bool {
    guard Windows.validApp(bundle) || bundle == Spaces.missionHost else { return false }
    var options: [String: Any] = [:]
    if #available(macOS 27.3, *) {
        guard let key = trustConstant("kAXTrustedCheckOptionTargetBundleIdentifier"),
              let all = trustConstant("kAXTrustedCheckTargetAllApplications"),
              bundle != all else { return false }
        options[key] = bundle
    }
    if prompt {
        guard let key = trustConstant("kAXTrustedCheckOptionPrompt") else { return false }
        options[key] = true
    }
    return AXIsProcessTrustedWithOptions(options as CFDictionary)
}

struct LiveWindow {
    let element: AXUIElement
    let frame: CGRect
    let minimized: Bool
}

// NSWorkspace delivers completion on a concurrent queue. The restore loop
// reads the result on the main thread while it waits for windows to appear.
final class LaunchRequest: Sendable {
    enum Status { case pending, succeeded, failed }
    private let state: Mutex<Status>

    init(_ status: Status = .pending) { state = Mutex(status) }
    var status: Status { state.withLock { $0 } }

    func finish(success: Bool) {
        state.withLock { $0 = success ? .succeeded : .failed }
    }
}

enum Windows {
    static func validApp(_ bundle: String) -> Bool {
        let excluded = ["com.raycast.macos", "com.apple.dock", "com.apple.WindowManager",
                        "com.apple.exposelauncher"]
        return bundle.utf8.count <= 255 && !excluded.contains(bundle)
            && !bundle.hasSuffix(".") && !bundle.contains("..")
            && bundle.range(of: #"\A[a-zA-Z0-9][a-zA-Z0-9._-]*\z"#, options: .regularExpression) != nil
    }

    // The caller verifies the resulting window in the requested Space. Launch
    // Services only forwards Chrome's fixed arguments to a new process.
    static func reopen(_ bundle: String) -> LaunchRequest? {
        let workspace = NSWorkspace.shared
        guard validApp(bundle), canControl(bundle),
              let url = workspace.urlForApplication(withBundleIdentifier: bundle),
              url.isFileURL, url.pathExtension == "app",
              (try? url.resourceValues(forKeys: [.volumeIsLocalKey]))?.volumeIsLocal == true,
              Bundle(url: url)?.bundleIdentifier == bundle else { return nil }
        let config = NSWorkspace.OpenConfiguration()
        config.activates = true
        config.promptsUserIfNeeded = false
        if bundle == "com.google.Chrome",
           NSRunningApplication.runningApplications(withBundleIdentifier: bundle).contains(where: { !$0.isTerminated }) {
            config.createsNewApplicationInstance = true
            config.arguments = ["--new-window", "about:blank"]
        }
        let request = LaunchRequest()
        workspace.openApplication(at: url, configuration: config) { app, error in
            request.finish(success: error == nil && app?.bundleIdentifier == bundle)
        }
        return request
    }

    private static func attribute(_ element: AXUIElement, _ key: String) -> CFTypeRef? {
        var result: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, key as CFString, &result) == .success else { return nil }
        return result
    }

    private static func settable(_ element: AXUIElement, _ key: String) -> Bool {
        var writable = DarwinBoolean(false)
        return AXUIElementIsAttributeSettable(element, key as CFString, &writable) == .success
            && writable.boolValue
    }

    private static func frame(of element: AXUIElement) -> CGRect? {
        var position = CGPoint.zero
        var size = CGSize.zero
        guard let p = attribute(element, kAXPositionAttribute), CFGetTypeID(p) == AXValueGetTypeID(),
              let s = attribute(element, kAXSizeAttribute), CFGetTypeID(s) == AXValueGetTypeID(),
              AXValueGetValue(p as! AXValue, .cgPoint, &position),
              AXValueGetValue(s as! AXValue, .cgSize, &size) else { return nil }
        let rect = CGRect(origin: position, size: size)
        return rect.isUsable ? rect : nil
    }

    private static func inspect(_ element: AXUIElement) -> LiveWindow? {
        guard attribute(element, kAXSubroleAttribute) as? String == kAXStandardWindowSubrole,
              attribute(element, "AXFullScreen") as? Bool != true,
              let minimized = attribute(element, kAXMinimizedAttribute) as? Bool,
              !minimized || settable(element, kAXMinimizedAttribute),
              settable(element, kAXPositionAttribute), settable(element, kAXSizeAttribute),
              let rect = frame(of: element) else { return nil }
        return LiveWindow(element: element, frame: rect, minimized: minimized)
    }

    // Failure to query an app must never be treated as proof it needs a window.
    static func candidates(_ pid: pid_t) -> [LiveWindow]? {
        guard pid > 0 else { return nil }
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.4)
        guard let children = attribute(app, kAXWindowsAttribute) as? [AnyObject],
              children.count <= 256 else { return nil }
        var windows: [LiveWindow] = []
        for child in children {
            guard CFGetTypeID(child) == AXUIElementGetTypeID() else { return nil }
            let element = child as! AXUIElement
            AXUIElementSetMessagingTimeout(element, 0.4)
            if let window = inspect(element) { windows.append(window) }
        }
        return windows
    }

    private static func wait(seconds: TimeInterval, until ready: () -> Bool) -> Bool {
        let deadline = ProcessInfo.processInfo.systemUptime + seconds
        repeat {
            RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.06))
            if ready() { return true }
        } while ProcessInfo.processInfo.systemUptime < deadline
        return false
    }

    static func move(_ window: LiveWindow, to target: CGRect, minimized: Bool = false) -> Bool {
        let element = window.element
        guard target.isUsable, let current = inspect(element),
              current.minimized == window.minimized, current.frame.near(window.frame) else { return false }
        func setMinimized(_ value: Bool) -> Bool {
            guard settable(element, kAXMinimizedAttribute),
                  AXUIElementSetAttributeValue(element, kAXMinimizedAttribute as CFString,
                                               value ? kCFBooleanTrue : kCFBooleanFalse) == .success
            else { return false }
            return wait(seconds: 1.5) { inspect(element)?.minimized == value }
        }
        if current.minimized && !setMinimized(false) { return false }
        if !resize(element, to: target) {
            if current.minimized { _ = setMinimized(true) }
            return false
        }
        return !minimized || setMinimized(true)
    }

    enum Adjustment: Equatable {
        case position(CGPoint)
        case size(CGSize)
    }

    // Shrink before moving to a tighter spot. Grow only after leaving the old
    // position, where macOS may cap the height at the bottom of the display.
    static func adjustments(from current: CGRect, to target: CGRect) -> [Adjustment] {
        if current.near(target) { return [] }
        let travel = CGSize(width: min(current.width, target.width),
                            height: min(current.height, target.height))
        var steps = [Adjustment]()
        if current.size != travel { steps.append(.size(travel)) }
        if current.origin != target.origin { steps.append(.position(target.origin)) }
        if target.size != travel { steps.append(.size(target.size)) }
        return steps
    }

    private static func resize(_ element: AXUIElement, to target: CGRect) -> Bool {
        guard let actual = frame(of: element) else { return false }
        var steps = adjustments(from: actual, to: target)
        // Moving between screens can change the size even when no growth
        // was planned. Check it again on arrival and skip redundant writes.
        if case .position = steps.last { steps.append(.size(target.size)) }
        for (index, step) in steps.enumerated() {
            guard let current = inspect(element), !current.minimized else { return false }
            if current.frame.near(target) { return true }
            let key: String
            let value: AXValue?
            switch step {
            case .position(var point):
                key = kAXPositionAttribute
                value = AXValueCreate(.cgPoint, &point)
            case .size(var size):
                if current.frame.size == size { continue }
                key = kAXSizeAttribute
                value = AXValueCreate(.cgSize, &size)
            }
            guard let value else { return false }
            AXUIElementSetAttributeValue(element, key as CFString, value)
            if index == steps.count - 1 { break }
            // AppKit can discard a second write during the first animation.
            // Allow constrained intermediate sizes to settle before continuing.
            _ = wait(seconds: 0.6) {
                guard let frame = frame(of: element) else { return false }
                switch step {
                case .position(let point): return frame.near(CGRect(origin: point, size: frame.size))
                case .size(let size): return frame.near(CGRect(origin: frame.origin, size: size))
                }
            }
        }
        return wait(seconds: 0.6) {
            guard let updated = inspect(element) else { return false }
            return !updated.minimized && updated.frame.near(target)
        }
    }
}
