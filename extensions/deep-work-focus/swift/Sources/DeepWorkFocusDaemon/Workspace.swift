import AppKit
import FocusCore
import Foundation

@MainActor
final class WorkspaceMonitor {
    private var observers: [NSObjectProtocol] = []
    private var lastAllowedBundleId: String = "com.apple.finder"
    private var lastBlockedActivationKey: String? = nil
    private var suppressingActivationUntil: Date = .distantPast
    private let ownPid = ProcessInfo.processInfo.processIdentifier

    var onAppBlocked: ((String, String) -> Void)? // (bundleId, appName)
    var onAppAllowed: ((NSRunningApplication?) -> Void)?
    var onAppRestored: ((NSRunningApplication) -> Void)?
    var onSystemWake: (() -> Void)?
    var onSystemSleep: (() -> Void)?

    private var getState: () -> FocusState?

    init(getState: @escaping () -> FocusState?) {
        self.getState = getState
    }

    private var pollTimer: DispatchSourceTimer?

    func start() {
        let nc = NSWorkspace.shared.notificationCenter

        observers.append(nc.addObserver(
            forName: NSWorkspace.didActivateApplicationNotification,
            object: nil,
            queue: .main
        ) { [weak self] note in
            let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
            Task { @MainActor in
                self?.handleActivation(app)
            }
        })

        observers.append(nc.addObserver(
            forName: NSWorkspace.didLaunchApplicationNotification,
            object: nil,
            queue: .main
        ) { [weak self] note in
            let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
            Task { @MainActor in
                self?.handleLaunch(app)
            }
        })

        observers.append(nc.addObserver(
            forName: NSWorkspace.didWakeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.onSystemWake?()
            }
        })

        // Periodic safety net: catches missed activation notifications (e.g. apps that
        // swap windows without an activation event) and re-checks the frontmost app.
        let poll = DispatchSource.makeTimerSource(queue: .main)
        poll.schedule(deadline: .now() + .seconds(1), repeating: .seconds(1), leeway: .milliseconds(200))
        poll.setEventHandler { [weak self] in
            Task { @MainActor in
                guard let self, let front = NSWorkspace.shared.frontmostApplication else { return }
                self.handleActivation(front)
            }
        }
        poll.resume()
        pollTimer = poll

        observers.append(nc.addObserver(
            forName: NSWorkspace.willSleepNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.onSystemSleep?()
            }
        })
    }

    func stop() {
        pollTimer?.cancel()
        pollTimer = nil
        let nc = NSWorkspace.shared.notificationCenter
        for obs in observers {
            nc.removeObserver(obs)
        }
        observers.removeAll()
        lastBlockedActivationKey = nil
    }

    func resetDedupe() {
        lastBlockedActivationKey = nil
    }

    func evaluateFrontmost(forceRecheck: Bool = false) {
        if forceRecheck {
            lastBlockedActivationKey = nil
        }
        handleActivation(NSWorkspace.shared.frontmostApplication)
    }

    private func handleLaunch(_ app: NSRunningApplication?) {
        guard let app, app.activationPolicy == .regular, let state = getState() else { return }
        let now = FocusWire.nowMs()
        guard SessionReducer.isEnforcementActive(state, at: now) else { return }

        let decision = FocusRulesEngine.evaluateApp(
            bundleId: app.bundleIdentifier,
            pid: app.processIdentifier,
            ownPid: ownPid,
            mode: state.plan.config.mode,
            apps: state.plan.effective.apps
        )
        if decision == .blocked {
            // Hide disallowed launch without stealing focus from an unrelated foreground app
            let frontPid = NSWorkspace.shared.frontmostApplication?.processIdentifier
            if frontPid == app.processIdentifier {
                handleBlockedForeground(app: app)
            } else {
                _ = app.hide()
            }
        }
    }

    private func handleActivation(_ app: NSRunningApplication?) {
        guard let state = getState() else { return }
        let now = FocusWire.nowMs()

        if !SessionReducer.isEnforcementActive(state, at: now) {
            lastBlockedActivationKey = nil
            onAppAllowed?(app)
            return
        }

        guard let app else {
            lastBlockedActivationKey = nil
            onAppAllowed?(nil)
            return
        }

        guard app.processIdentifier == NSWorkspace.shared.frontmostApplication?.processIdentifier else { return }
        if Date() < suppressingActivationUntil, app.bundleIdentifier == lastAllowedBundleId || app.bundleIdentifier == "com.apple.finder" {
            lastBlockedActivationKey = nil
            onAppRestored?(app)
            return
        }
        guard app.activationPolicy == .regular else {
            lastBlockedActivationKey = nil
            onAppAllowed?(nil)
            return
        }

        let decision = FocusRulesEngine.evaluateApp(
            bundleId: app.bundleIdentifier,
            pid: app.processIdentifier,
            ownPid: ownPid,
            mode: state.plan.config.mode,
            apps: state.plan.effective.apps
        )

        if decision == .allowed {
            if let bid = app.bundleIdentifier,
               !FocusRulesEngine.isExemptApp(bundleId: bid, pid: app.processIdentifier, ownPid: ownPid)
            {
                lastAllowedBundleId = bid
            }
            lastBlockedActivationKey = nil
            onAppAllowed?(app)
        } else {
            handleBlockedForeground(app: app)
        }
    }

    private func handleBlockedForeground(app: NSRunningApplication) {
        let bundleId = app.bundleIdentifier ?? "unknown"
        let appName = app.localizedName ?? bundleId
        let activationKey = "\(bundleId)#\(app.processIdentifier)"

        _ = app.hide()
        restoreAllowedApp()

        if lastBlockedActivationKey != activationKey {
            lastBlockedActivationKey = activationKey
            onAppBlocked?(bundleId, appName)
        }
    }

    private func restoreAllowedApp() {
        suppressingActivationUntil = Date().addingTimeInterval(0.35)
        if let state = getState(),
           lastAllowedBundleId != "com.apple.finder",
           let running = NSRunningApplication.runningApplications(withBundleIdentifier: lastAllowedBundleId).first,
           FocusRulesEngine.evaluateApp(
               bundleId: running.bundleIdentifier,
               pid: running.processIdentifier,
               ownPid: ownPid,
               mode: state.plan.config.mode,
               apps: state.plan.effective.apps
           ) == .allowed
        {
            running.activate(options: [.activateIgnoringOtherApps])
            return
        }

        if let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first {
            finder.activate(options: [.activateIgnoringOtherApps])
        }
    }
}
