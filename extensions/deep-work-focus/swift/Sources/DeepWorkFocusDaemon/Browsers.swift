import AppKit
import ApplicationServices
import FocusCore
import Foundation

private struct BrowserBackoffState {
    var consecutiveFailures: Int = 0
    var nextAllowedCheck: Date = .distantPast
    var warningMessage: String? = nil
}

@MainActor
final class BrowserMonitor {
    private var pollTimer: DispatchSourceTimer?
    private var axObserver: AXObserver?
    private var observedPid: pid_t = 0
    private var activeBundleId: String? = nil
    private var activePid: pid_t = 0
    private var activeToken: UInt64 = 0
    private var lookupInFlight: Bool = false
    private var lastBlockedTabKey: String? = nil
    private var backoffs: [String: BrowserBackoffState] = [:]

    private let lookupQueue = DispatchQueue(label: "com.aesadde.deep-work-focus.browser-lookup", qos: .userInitiated)
    private let getState: () -> FocusState?

    var onSiteBlocked: ((String, CGRect?) -> Void)? // (browserName, browserWindowFrame)
    var onSiteMoved: ((String, CGRect?) -> Void)?
    private var lastFrame: CGRect?
    var onSiteAllowed: (() -> Void)?
    var onWarningsChanged: (([String]) -> Void)?

    init(getState: @escaping () -> FocusState?) {
        self.getState = getState
    }

    func start() {
        stop()
        let timer = DispatchSource.makeTimerSource(queue: .main)
        timer.schedule(deadline: .now() + .milliseconds(750), repeating: .milliseconds(750), leeway: .milliseconds(100))
        timer.setEventHandler { [weak self] in
            Task { @MainActor in
                self?.triggerCheckIfEligible()
            }
        }
        timer.resume()
        pollTimer = timer
    }

    func stop() {
        pollTimer?.cancel()
        pollTimer = nil
        detachAXObserver()
        activeBundleId = nil
        activePid = 0
        activeToken &+= 1
        lastBlockedTabKey = nil
    }

    func resetDedupe() {
        lastBlockedTabKey = nil
    }

    func updateForegroundApp(_ app: NSRunningApplication?) {
        let bundleId = app?.bundleIdentifier
        let pid = app?.processIdentifier ?? 0

        if bundleId != activeBundleId || pid != activePid {
            onSiteAllowed?()
            activeToken &+= 1
            activeBundleId = bundleId
            activePid = pid
            lastBlockedTabKey = nil

            if let bundleId, FocusRulesEngine.isSupportedBrowser(bundleId: bundleId) {
                // Reset backoff on explicit activation change so user can retry after granting permission
                backoffs[bundleId]?.nextAllowedCheck = .distantPast
                detachAXObserver()
                triggerCheckIfEligible()
            } else {
                detachAXObserver()
                onSiteAllowed?()
            }
        } else {
            triggerCheckIfEligible()
        }
    }

    func triggerCheckIfEligible() {
        guard let state = getState() else { return }
        let now = FocusWire.nowMs()

        guard SessionReducer.isEnforcementActive(state, at: now) else {
            detachAXObserver()
            lastBlockedTabKey = nil
            onSiteAllowed?()
            return
        }

        // Only inspect browser when URL rules actually apply
        let rulesApply = (state.plan.config.mode == .allow) || !state.plan.effective.sites.isEmpty
        guard rulesApply else {
            detachAXObserver()
            lastBlockedTabKey = nil
            onSiteAllowed?()
            return
        }

        guard let bundleId = activeBundleId,
              activePid > 0,
              FocusRulesEngine.isSupportedBrowser(bundleId: bundleId)
        else {
            return
        }

        // Respect per-browser backoff
        if let backoff = backoffs[bundleId], Date() < backoff.nextAllowedCheck {
            return
        }

        guard !lookupInFlight else {
            return
        }

        // Verify target PID is still running and frontmost
        guard let front = NSWorkspace.shared.frontmostApplication,
              front.processIdentifier == activePid,
              front.bundleIdentifier == bundleId
        else {
            return
        }

        guard FocusRulesEngine.evaluateApp(bundleId: bundleId, pid: activePid, ownPid: ProcessInfo.processInfo.processIdentifier,
                mode: state.plan.config.mode, apps: state.plan.effective.apps) == .allowed else { return }
        if observedPid != activePid { attachAXObserver(pid: activePid) }
        lookupInFlight = true
        let expectedToken = activeToken
        let expectedRev = state.rev
        let targetPid = activePid
        let targetBundleId = bundleId
        let mode = state.plan.config.mode
        let patterns = state.plan.effective.sites

        lookupQueue.async { [weak self] in
            let initialWindow = Self.visibleWindowID(pid: targetPid)
            let result = Self.fetchActiveURL(bundleId: targetBundleId, pid: targetPid)
            let window = Self.visibleWindow(pid: targetPid)
            let axFrame = window?.frame ?? Self.fetchFocusedWindowFrame(pid: targetPid)
            let sameWindow = initialWindow == window?.id
            Task { @MainActor [weak self] in
                guard let self else { return }
                self.lookupInFlight = false

                // Discard late results if app, window, or session changed
                guard sameWindow, self.activeToken == expectedToken,
                      self.activeBundleId == targetBundleId,
                      self.activePid == targetPid,
                      NSWorkspace.shared.frontmostApplication?.processIdentifier == targetPid,
                      let currentState = self.getState(),
                      currentState.rev == expectedRev,
                      SessionReducer.isEnforcementActive(currentState, at: FocusWire.nowMs())
                else {
                    return
                }

                let windowFrame = axFrame.flatMap { frame in
                    NSScreen.screens.first.map { screen in
                        CGRect(x: frame.minX, y: screen.frame.height - frame.maxY, width: frame.width, height: frame.height)
                    }
                }
                self.handleLookupResult(
                    result,
                    bundleId: targetBundleId,
                    mode: mode,
                    patterns: patterns,
                    windowFrame: windowFrame
                )
            }
        }
    }

    private func handleLookupResult(
        _ result: URLLookupResult,
        bundleId: String,
        mode: FocusMode,
        patterns: [String],
        windowFrame: CGRect?
    ) {
        let browserName = FocusRulesEngine.browserDisplayName(bundleId: bundleId)

        switch result {
        case let .url(urlString):
            clearBackoff(for: bundleId)
            let decision = FocusRulesEngine.evaluateSite(urlString: urlString, mode: mode, patterns: patterns)
            if decision == .blocked {
                let parsed = FocusRulesEngine.parseBrowserURL(urlString)
                let tabKey = "\(bundleId)|\(parsed?.canonical ?? "blocked")"
                if lastBlockedTabKey != tabKey {
                    lastBlockedTabKey = tabKey
                    onSiteBlocked?(browserName, windowFrame)
                } else if windowFrame != lastFrame {
                    onSiteMoved?(browserName, windowFrame)
                }
                lastFrame = windowFrame
            } else {
                lastBlockedTabKey = nil
                onSiteAllowed?()
            }

        case .noWindowOrEmpty:
            clearBackoff(for: bundleId)
            lastBlockedTabKey = nil
            onSiteAllowed?()

        case .permissionDenied:
            recordFailure(
                for: bundleId,
                warning: "Grant Automation or Accessibility permission for \(browserName) in System Settings > Privacy & Security to enforce website rules."
            )
            // Fail open for this check
            lastBlockedTabKey = nil
            onSiteAllowed?()

        case .unreadable:
            recordFailure(
                for: bundleId,
                warning: "Unable to read the active tab URL in \(browserName). Grant Automation or Accessibility permission if prompted."
            )
            // Fail open for this check
            lastBlockedTabKey = nil
            onSiteAllowed?()
        }
    }

    private func clearBackoff(for bundleId: String) {
        if backoffs[bundleId]?.warningMessage != nil || (backoffs[bundleId]?.consecutiveFailures ?? 0) > 0 {
            backoffs[bundleId] = BrowserBackoffState()
            emitWarnings()
        }
    }

    private func recordFailure(for bundleId: String, warning: String) {
        var entry = backoffs[bundleId] ?? BrowserBackoffState()
        entry.consecutiveFailures += 1
        let delaySec: TimeInterval
        switch entry.consecutiveFailures {
        case 1: delaySec = 5.0
        case 2: delaySec = 15.0
        default: delaySec = 30.0
        }
        entry.nextAllowedCheck = Date().addingTimeInterval(delaySec)
        entry.warningMessage = warning
        backoffs[bundleId] = entry
        emitWarnings()
    }

    private func emitWarnings() {
        let warnings = backoffs.values.compactMap(\.warningMessage).sorted()
        onWarningsChanged?(warnings)
    }

    private func attachAXObserver(pid: pid_t) {
        detachAXObserver()
        guard AXIsProcessTrusted() else { return }

        var observer: AXObserver?
        let callback: AXObserverCallback = { _, _, _, refcon in
            guard let refcon else { return }
            let monitor = Unmanaged<BrowserMonitor>.fromOpaque(refcon).takeUnretainedValue()
            Task { @MainActor in
                monitor.activeToken &+= 1
                monitor.triggerCheckIfEligible()
            }
        }

        let err = AXObserverCreate(pid, callback, &observer)
        guard err == .success, let observer else { return }

        let appElement = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(appElement, 0.1)
        let refcon = Unmanaged.passUnretained(self).toOpaque()
        let notifications: [CFString] = [
            kAXFocusedWindowChangedNotification as CFString,
            kAXTitleChangedNotification as CFString,
            kAXFocusedUIElementChangedNotification as CFString,
            kAXValueChangedNotification as CFString,
        ]
        for name in notifications {
            AXObserverAddNotification(observer, appElement, name, refcon)
        }
        CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), .defaultMode)
        axObserver = observer
        observedPid = pid
    }

    private func detachAXObserver() {
        if let observer = axObserver {
            CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), .defaultMode)
            axObserver = nil
        }
        observedPid = 0
    }

    private enum URLLookupResult {
        case url(String)
        case noWindowOrEmpty
        case permissionDenied
        case unreadable
    }

    private nonisolated static func fetchActiveURL(bundleId: String, pid: pid_t) -> URLLookupResult {
        // 1. Query the scripting dictionary off UI thread with 1s timeout
        let scriptResult = queryTab(bundleId: bundleId, pid: pid)
        switch scriptResult {
        case .url, .noWindowOrEmpty:
            return scriptResult
        case .permissionDenied, .unreadable:
            // 2. Fallback to Accessibility (AXWebArea AXURL or verified address bar AXValue)
            if AXIsProcessTrusted(), let axURL = readURLViaAccessibility(pid: pid) {
                return .url(axURL)
            }
            return scriptResult
        }
    }

    // Send the scripting dictionary's get-data event directly to the running PID.
    // Resolving a "tell application id" target can relaunch a browser after quit.
    private nonisolated static func queryTab(bundleId: String, pid: pid_t) -> URLLookupResult {
        guard pid > 0, FocusRulesEngine.isSupportedBrowser(bundleId: bundleId) else { return .unreadable }
        let hostBundleId = FocusRulesEngine.webAppHostBrowser(bundleId: bundleId)
        if FocusRulesEngine.accessibilityOnlyBrowsers.contains(bundleId) { return .unreadable }
        typealias Descriptor = NSAppleEventDescriptor
        func code(_ value: String) -> UInt32 { value.utf8.reduce(0) { ($0 << 8) | UInt32($1) } }
        func specifier(_ cls: String, _ form: String, _ key: Descriptor, in parent: Descriptor) -> Descriptor? {
            let record = Descriptor.record()
            record.setDescriptor(Descriptor(typeCode: code(cls)), forKeyword: AEKeyword(keyAEDesiredClass))
            record.setDescriptor(Descriptor(enumCode: code(form)), forKeyword: AEKeyword(keyAEKeyForm))
            record.setDescriptor(key, forKeyword: AEKeyword(keyAEKeyData))
            record.setDescriptor(parent, forKeyword: AEKeyword(keyAEContainer))
            return record.coerce(toDescriptorType: typeObjectSpecifier)
        }
        let safari = FocusRulesEngine.safariSyntaxBrowsers.contains(bundleId)
        // Chromium installed web apps run inside the host browser. Query the host browser process and
        // pick the front window; if that fails, fall back to the web app's install URL.
        if let hostBundleId,
           let host = NSRunningApplication.runningApplications(withBundleIdentifier: hostBundleId).first {
            let hostResult = queryTab(bundleId: hostBundleId, pid: host.processIdentifier)
            switch hostResult {
            case .url, .noWindowOrEmpty:
                return hostResult
            default:
                break
            }
        }
        if hostBundleId != nil, let installURL = webAppInstallURL(bundleId: bundleId) {
            return .url(installURL)
        }
        guard let window = specifier("cwin", "indx", Descriptor(int32: 1), in: Descriptor.null()),
              let tab = specifier("prop", "prop", Descriptor(typeCode: code(safari ? "cTab" : "acTa")), in: window),
              let url = specifier("prop", "prop", Descriptor(typeCode: code(safari ? "pURL" : "URL ")), in: tab)
        else { return .unreadable }
        let event = Descriptor(eventClass: kCoreEventClass, eventID: kAEGetData,
                               targetDescriptor: Descriptor(processIdentifier: pid),
                               returnID: AEReturnID(kAutoGenerateReturnID), transactionID: AETransactionID(kAnyTransactionID))
        event.setParam(url, forKeyword: keyDirectObject)
        do {
            let reply = try event.sendEvent(options: [.waitForReply, .neverInteract], timeout: 1)
            switch reply.paramDescriptor(forKeyword: keyErrorNumber)?.int32Value ?? 0 {
            case -1728: return .noWindowOrEmpty
            case -1743: return .permissionDenied
            case 0: break
            default: return .unreadable
            }
            guard let value = reply.paramDescriptor(forKeyword: keyDirectObject)?.stringValue else { return .unreadable }
            return value.isEmpty ? .noWindowOrEmpty : .url(value)
        } catch {
            return (error as NSError).code == -1743 ? .permissionDenied : .unreadable
        }
    }

    private nonisolated static func webAppInstallURL(bundleId: String) -> String? {
        guard let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId),
              let info = NSDictionary(contentsOf: url.appendingPathComponent("Contents/Info.plist")),
              let shortcut = info["CrAppModeShortcutURL"] as? String, !shortcut.isEmpty
        else { return nil }
        return shortcut
    }

    private nonisolated static func readURLViaAccessibility(pid: pid_t) -> String? {
        let appEl = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(appEl, 0.2)
        var focusedWindowObj: CFTypeRef?
        guard AXUIElementCopyAttributeValue(appEl, kAXFocusedWindowAttribute as CFString, &focusedWindowObj) == .success,
              let windowEl = focusedWindowObj
        else {
            return nil
        }

        // Breadth-first bounded search for AXWebArea AXURL or verified address bar AXTextField
        var queue: [AXUIElement] = [windowEl as! AXUIElement]
        var visited = 0
        let maxNodes = 250

        let deadline = ContinuousClock.now + .seconds(1)
        while !queue.isEmpty && visited < maxNodes && ContinuousClock.now < deadline {
            let el = queue.removeFirst()
            visited += 1

            AXUIElementSetMessagingTimeout(el, 0.2)
            let role = copyAXString(el, attribute: kAXRoleAttribute as CFString)

            if role == "AXWebArea" {
                if let urlVal = copyAXURLString(el) {
                    return urlVal
                }
                // Never inspect fields supplied by a web page.
                continue
            }

            if role == (kAXTextFieldRole as String) || role == (kAXComboBoxRole as String) {
                if isVerifiedAddressBar(el), let val = copyAXString(el, attribute: kAXValueAttribute as CFString) {
                    let trimmed = val.trimmingCharacters(in: .whitespacesAndNewlines)
                    if !trimmed.isEmpty {
                        if trimmed.contains("://") {
                            return trimmed
                        }
                        if trimmed.contains(".") && !trimmed.contains(" ") {
                            return "https://\(trimmed)"
                        }
                    }
                }
            }

            var childrenObj: CFTypeRef?
            if AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &childrenObj) == .success,
               let children = childrenObj as? [AXUIElement]
            {
                queue.append(contentsOf: children)
            }
        }

        return nil
    }

    private nonisolated static func isVerifiedAddressBar(_ el: AXUIElement) -> Bool {
        let identifier = (copyAXString(el, attribute: kAXIdentifierAttribute as CFString) ?? "").lowercased()
        let desc = (copyAXString(el, attribute: kAXDescriptionAttribute as CFString) ?? "").lowercased()
        let roleDesc = (copyAXString(el, attribute: kAXRoleDescriptionAttribute as CFString) ?? "").lowercased()

        let knownIdentifiers = [
            "web_browser_address_and_search_field",
            "addressfield",
            "urlbar",
            "locationbar",
            "omnibox",
        ]
        if knownIdentifiers.contains(where: { identifier == $0 }) {
            return true
        }
        if desc.contains("address and search") || desc.contains("address bar") {
            return true
        }
        if roleDesc.contains("address") && roleDesc.contains("search") {
            return true
        }
        return false
    }

    private nonisolated static func copyAXString(_ el: AXUIElement, attribute: CFString) -> String? {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(el, attribute, &value) == .success, let value else {
            return nil
        }
        if let str = value as? String {
            return str
        }
        if let url = value as? URL {
            return url.absoluteString
        }
        return nil
    }

    private nonisolated static func copyAXURLString(_ el: AXUIElement) -> String? {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(el, "AXURL" as CFString, &value) == .success, let value else {
            return nil
        }
        if let url = value as? URL {
            return url.absoluteString
        }
        if let str = value as? String {
            return str
        }
        return nil
    }

    // Window bounds remain available without Accessibility permission. Never
    // read window titles, which may contain private browsing data.
    private nonisolated static func visibleWindowID(pid: pid_t) -> CGWindowID? {
        visibleWindow(pid: pid)?.id
    }

    private nonisolated static func visibleWindow(pid: pid_t) -> (id: CGWindowID, frame: CGRect)? {
        guard let entries = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return nil }
        for entry in entries where entry[kCGWindowOwnerPID as String] as? pid_t == pid &&
            entry[kCGWindowLayer as String] as? Int == 0 {
            guard let bounds = entry[kCGWindowBounds as String] as? [String: Any],
                  let frame = CGRect(dictionaryRepresentation: bounds as CFDictionary),
                  frame.width >= 360, frame.height >= 260,
                  let id = entry[kCGWindowNumber as String] as? CGWindowID else { continue }
            return (id, frame)
        }
        return nil
    }

    private nonisolated static func fetchFocusedWindowFrame(pid: pid_t) -> CGRect? {
        guard AXIsProcessTrusted() else { return nil }
        let appEl = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(appEl, 0.2)
        var winObj: CFTypeRef?
        guard AXUIElementCopyAttributeValue(appEl, kAXFocusedWindowAttribute as CFString, &winObj) == .success,
              let winEl = winObj
        else {
            return nil
        }
        let axWin = winEl as! AXUIElement
        var posVal: CFTypeRef?
        var sizeVal: CFTypeRef?
        guard AXUIElementCopyAttributeValue(axWin, kAXPositionAttribute as CFString, &posVal) == .success,
              AXUIElementCopyAttributeValue(axWin, kAXSizeAttribute as CFString, &sizeVal) == .success,
              let posAX = posVal, let sizeAX = sizeVal
        else {
            return nil
        }
        var pt = CGPoint.zero
        var sz = CGSize.zero
        guard AXValueGetValue(posAX as! AXValue, .cgPoint, &pt),
              AXValueGetValue(sizeAX as! AXValue, .cgSize, &sz)
        else {
            return nil
        }
        return CGRect(origin: pt, size: sz)
    }
}

// Run in a short-lived process with the same executable identity as the blocker.
// Never launch a browser, read a tab, or ask macOS to display a consent dialog.
struct PermissionReport: Encodable {
    let accessibility = AXIsProcessTrusted()
    var automation: [String: String] = [:]

    @MainActor init() {
        for app in NSWorkspace.shared.runningApplications {
            guard let id = app.bundleIdentifier,
                  let name = FocusRulesEngine.supportedBrowsers[id],
                  !FocusRulesEngine.accessibilityOnlyBrowsers.contains(id),
                  app.activationPolicy == .regular else { continue }
            let target = NSAppleEventDescriptor(processIdentifier: app.processIdentifier)
            switch AEDeterminePermissionToAutomateTarget(target.aeDesc, kCoreEventClass, kAEGetData, false) {
            case noErr: automation[name] = "Allowed"
            case OSStatus(errAEEventNotPermitted): automation[name] = "Denied"
            case OSStatus(errAEEventWouldRequireUserConsent): automation[name] = "Needs consent"
            default: automation[name] = "Unknown"
            }
        }
    }
}
