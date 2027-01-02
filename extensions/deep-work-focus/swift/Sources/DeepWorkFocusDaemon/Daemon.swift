import AppKit
import Darwin
import FocusCore
import Foundation
import RaycastSwiftMacros

private enum LaunchMode {
    case start(requestId: String)
    case recover(sessionId: String)
}

@MainActor
final class FocusDaemonController {
    private let ipc: DaemonIPC
    private var state: FocusState
    private var workspaceMonitor: WorkspaceMonitor!
    private var browserMonitor: BrowserMonitor!
    private var blocker: BlockerController!
    private var artworkManager: ArtworkManager!
    private var curtain: CurtainController!

    private var tickTimer: DispatchSourceTimer?
    private var healthTimer: DispatchSourceTimer?
    private var sigtermSource: DispatchSourceSignal?
    private var shuttingDown = false
    private var lastTickWallMs: Int64 = FocusWire.nowMs()
    private var lastTick = ContinuousClock.now

    init(ipc: DaemonIPC, initialState: FocusState) {
        self.ipc = ipc
        self.state = initialState

        self.blocker = BlockerController()
        self.artworkManager = ArtworkManager(ipc: ipc, artConfig: initialState.plan.art)
        self.curtain = CurtainController(artworkManager: artworkManager)
        self.workspaceMonitor = WorkspaceMonitor { [weak self] in self?.state }
        self.browserMonitor = BrowserMonitor { [weak self] in self?.state }

        wireCallbacks()
    }

    private func wireCallbacks() {
        blocker.onSnooze = { [weak self] in
            self?.applyNativeOp(.snooze)
        }
        blocker.onEndSession = { [weak self] in
            self?.applyNativeOp(.complete)
        }

        curtain.onEscapeHoldDismiss = { [weak self] in
            self?.applyNativeOp(.curtain(enabled: false))
        }

        workspaceMonitor.onAppBlocked = { [weak self] _, appName in
            guard let self, !self.shuttingDown else { return }
            let now = FocusWire.nowMs()
            if let transition = SessionReducer.recordBlock(state: self.state, resource: .app, now: now) {
                self.commitTransition(transition)
            }
            self.browserMonitor.updateForegroundApp(nil)
            self.blocker.showForApp(appName: appName, state: self.state, now: now)
        }

        workspaceMonitor.onAppAllowed = { [weak self] app in
            guard let self, !self.shuttingDown else { return }
            self.blocker.dismissApp()
            self.browserMonitor.updateForegroundApp(app)
        }

        workspaceMonitor.onAppRestored = { [weak self] app in
            self?.browserMonitor.updateForegroundApp(app)
        }

        workspaceMonitor.onSystemWake = { [weak self] in
            self?.handleSystemWake()
        }

        workspaceMonitor.onSystemSleep = { [weak self] in
            self?.curtain.handleSystemSleep()
        }

        browserMonitor.onSiteBlocked = { [weak self] browserName, windowFrame in
            guard let self, !self.shuttingDown else { return }
            let now = FocusWire.nowMs()
            if let transition = SessionReducer.recordBlock(state: self.state, resource: .site, now: now) {
                self.commitTransition(transition)
            }
            self.blocker.showForSite(browserName: browserName, windowFrame: windowFrame, state: self.state, now: now)
        }

        browserMonitor.onSiteMoved = { [weak self] name, frame in
            guard let self, !self.shuttingDown else { return }
            self.blocker.showForSite(browserName: name, windowFrame: frame, state: self.state, now: FocusWire.nowMs())
        }

        browserMonitor.onSiteAllowed = { [weak self] in
            guard let self, !self.shuttingDown else { return }
            self.blocker.dismissSite()
        }

        browserMonitor.onWarningsChanged = { [weak self] warnings in
            guard let self, !self.shuttingDown else { return }
            let permissionWarnings = self.state.warnings.filter { $0.hasPrefix("Accessibility permission is off") }
            if let transition = SessionReducer.setWarnings(state: self.state, warnings: warnings + permissionWarnings) {
                self.commitTransition(transition)
            }
        }
    }

    func run() {
        let now = FocusWire.nowMs()
        ipc.writeHealth(sessionId: state.id, now: now)

        // Check if recovered session already expired before opening any windows
        if let expired = SessionReducer.reconcile(state: state, now: now), expired.state.phase.isTerminal {
            commitTransition(expired)
            beginTerminalExit(naturalExpiry: expired.state.reason == .expired)
            return
        }

        setupSignalHandlers()
        startTimers()

        ipc.startWatchingRequests { [weak self] in
            self?.drainControlRequests()
        }

        workspaceMonitor.start()
        browserMonitor.start()

        curtain.sync(state: state, now: now)
        workspaceMonitor.evaluateFrontmost(forceRecheck: true)
        checkPermissions()
    }

    /// Surface missing Accessibility permission instead of failing silently, and ask macOS to prompt once.
    private func checkPermissions() {
        let rulesNeedURLs = state.plan.config.mode == .allow || !state.plan.effective.sites.isEmpty
        guard rulesNeedURLs else { return }
        let opts = ["AXTrustedCheckOptionPrompt": true] as CFDictionary
        let trusted = AXIsProcessTrustedWithOptions(opts)
        guard !trusted else { return }
        var warnings = state.warnings
        warnings.append("Accessibility permission is off for Deep Work Focus Daemon. Website blocking falls back to it when Automation is unavailable (required for Zen/Firefox). Enable it in System Settings > Privacy & Security > Accessibility.")
        if let transition = SessionReducer.setWarnings(state: state, warnings: warnings) {
            commitTransition(transition)
        }
    }

    private func setupSignalHandlers() {
        signal(SIGTERM, SIG_IGN)
        let source = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
        source.setEventHandler { [weak self] in
            Task { @MainActor in
                self?.handleSigterm()
            }
        }
        source.resume()
        sigtermSource = source
    }

    private func startTimers() {
        let t1 = DispatchSource.makeTimerSource(queue: .main)
        t1.schedule(deadline: .now() + .seconds(1), repeating: .seconds(1), leeway: .milliseconds(50))
        t1.setEventHandler { [weak self] in
            Task { @MainActor in
                self?.handleSecondTick()
            }
        }
        t1.resume()
        tickTimer = t1

        let t2 = DispatchSource.makeTimerSource(queue: .main)
        t2.schedule(deadline: .now() + .seconds(2), repeating: .seconds(2), leeway: .milliseconds(100))
        t2.setEventHandler { [weak self] in
            Task { @MainActor in
                guard let self, !self.shuttingDown else { return }
                self.ipc.writeHealth(sessionId: self.state.id, now: FocusWire.nowMs())
            }
        }
        t2.resume()
        healthTimer = t2
    }

    private func handleSecondTick() {
        guard !shuttingDown else { return }
        let now = FocusWire.nowMs()
        // ContinuousClock includes sleep, even when this timer runs before didWake.
        let instant = ContinuousClock.now
        let delta = lastTick.duration(to: instant).components
        let elapsed = delta.seconds * 1000 + delta.attoseconds / 1_000_000_000_000_000
        let expectedWall = lastTickWallMs + elapsed
        lastTickWallMs = now
        lastTick = instant
        if let since = state.runningSince, since <= expectedWall,
           let shift = SessionReducer.adjustForClockShift(
               state: state, now: now, monotonicDeltaMs: expectedWall - since
           ) {
            commitTransition(shift)
        }

        if let reconciled = SessionReducer.reconcile(state: state, now: now) {
            let wasSnoozed = state.snoozeUntil != nil
            commitTransition(reconciled)
            if reconciled.state.phase.isTerminal {
                beginTerminalExit(naturalExpiry: reconciled.state.reason == .expired)
                return
            }
            if wasSnoozed && reconciled.state.snoozeUntil == nil {
                workspaceMonitor.evaluateFrontmost(forceRecheck: true)
            }
        }

        blocker.updateTimer(state: state, now: now)
        curtain.updateTick(state: state, now: now)
    }

    private func handleSystemWake() {
        guard !shuttingDown else { return }
        let now = FocusWire.nowMs()
        lastTickWallMs = now
        lastTick = .now

        ipc.writeHealth(sessionId: state.id, now: now)

        if let reconciled = SessionReducer.reconcile(state: state, now: now) {
            commitTransition(reconciled)
            if reconciled.state.phase.isTerminal {
                beginTerminalExit(naturalExpiry: reconciled.state.reason == .expired)
                return
            }
        }

        blocker.updateTimer(state: state, now: now)
        curtain.updateTick(state: state, now: now)
        workspaceMonitor.evaluateFrontmost(forceRecheck: true)
    }

    private func handleSigterm() {
        guard !shuttingDown else { return }
        let now = FocusWire.nowMs()
        if let transition = SessionReducer.terminate(state: state, now: now) {
            commitTransition(transition)
        }
        beginTerminalExit(naturalExpiry: state.reason == .expired)
    }

    private func drainControlRequests() {
        guard !shuttingDown else { return }
        let ids = ipc.listPendingRequestIds()
        for requestId in ids {
            let now = FocusWire.nowMs()
            if shuttingDown { break }

            // Existing reply means skip execution and clean up leftover request
            if ipc.hasReply(requestId: requestId) {
                ipc.unlinkRequest(requestId: requestId)
                continue
            }

            let parsed = ipc.readRequest(requestId: requestId)
            switch parsed {
            case let .failure(failure):
                ipc.writeAck(.err(requestId: requestId, error: failure))
                ipc.unlinkRequest(requestId: requestId)

            case let .success(req):
                // Exclude start requests from active control scanning (competing launch handles its own busy ack)
                if case .start = req.op {
                    continue
                }

                if now >= req.expiresAt {
                    ipc.writeAck(.err(requestId: requestId, error: .expired))
                    ipc.unlinkRequest(requestId: requestId)
                    continue
                }

                if req.sessionId != state.id {
                    ipc.writeAck(.err(requestId: requestId, error: .stale))
                    ipc.unlinkRequest(requestId: requestId)
                    continue
                }

                let outcome = SessionReducer.apply(op: req.op, to: state, now: now)
                switch outcome {
                case let .applied(transition):
                    if transition.changed {
                        commitTransition(transition)
                    }
                    ipc.writeAck(.ok(requestId: requestId, state: state))
                    ipc.unlinkRequest(requestId: requestId)
                    if transition.changed { applyPostOpEffects(op: req.op, now: now) }

                case let .rejected(failure, expiredTransition):
                    if let exp = expiredTransition {
                        commitTransition(exp)
                    }
                    ipc.writeAck(.err(requestId: requestId, error: failure))
                    ipc.unlinkRequest(requestId: requestId)
                    if state.phase.isTerminal {
                        beginTerminalExit(naturalExpiry: state.reason == .expired)
                    }
                }
            }
        }
    }

    private func applyNativeOp(_ op: FocusOp) {
        guard !shuttingDown else { return }
        let now = FocusWire.nowMs()
        let outcome = SessionReducer.apply(op: op, to: state, now: now)
        switch outcome {
        case let .applied(transition):
            if transition.changed {
                commitTransition(transition)
            }
            applyPostOpEffects(op: op, now: now)

        case let .rejected(_, expiredTransition):
            if let exp = expiredTransition {
                commitTransition(exp)
                if state.phase.isTerminal {
                    beginTerminalExit(naturalExpiry: state.reason == .expired)
                }
            }
        }
    }

    private func applyPostOpEffects(op: FocusOp, now: Int64) {
        if state.phase.isTerminal {
            beginTerminalExit(naturalExpiry: state.reason == .expired)
            return
        }

        curtain.sync(state: state, now: now)

        switch op {
        case .pause, .snooze:
            blocker.dismiss()
            workspaceMonitor.resetDedupe()
            browserMonitor.resetDedupe()

        case .resume, .edit:
            blocker.dismiss()
            browserMonitor.resetDedupe()
            workspaceMonitor.evaluateFrontmost(forceRecheck: true)

        case .curtain:
            blocker.updateTimer(state: state, now: now)
            if !state.curtainVisible {
                workspaceMonitor.evaluateFrontmost(forceRecheck: false)
            }

        case .start, .complete, .cancel:
            break
        }
    }

    private func commitTransition(_ transition: SessionTransition) {
        do {
            try ipc.publishTransition(state: transition.state, event: transition.event)
            state = transition.state
        } catch {
            // Do not acknowledge or overwrite a partially published transition.
            // A fresh process can replay the journal and recover the last snapshot.
            curtain.teardown()
            ipc.releaseLock()
            exit(1)
        }
    }

    private func beginTerminalExit(naturalExpiry: Bool) {
        guard !shuttingDown else { return }
        shuttingDown = true

        tickTimer?.cancel()
        tickTimer = nil
        healthTimer?.cancel()
        healthTimer = nil
        sigtermSource?.cancel()
        sigtermSource = nil

        ipc.stopWatchingRequests()
        workspaceMonitor.stop()
        browserMonitor.stop()
        blocker.dismiss()
        artworkManager.stop()

        let shouldPlayChime = naturalExpiry
        curtain.teardown()

        // Request immediate Raycast wake for terminal event delivery
        ipc.triggerRaycastWakeNow()

        let finish: () -> Void = { [ipc] in
            ipc.releaseLock()
            NSApp.terminate(nil)
            exit(0)
        }

        if shouldPlayChime {
            curtain.playNaturalCompletionChime {
                DispatchQueue.main.async {
                    finish()
                }
            }
        } else {
            finish()
        }
    }
}

@raycast
func checkPermissions() -> PermissionReport {
    // Raycast invokes synchronous exports directly from its main entry point.
    MainActor.assumeIsolated { PermissionReport() }
}

@raycast
func startDaemon(supportPath: String, requestId: String) throws -> Bool {
    try spawnWorker(supportPath: supportPath, mode: "start", id: requestId)
}

@raycast
func recoverDaemon(supportPath: String, sessionId: String) throws -> Bool {
    try spawnWorker(supportPath: supportPath, mode: "recover", id: sessionId)
}

private func spawnWorker(supportPath: String, mode: String, id: String) throws -> Bool {
    func check(_ status: Int32) throws {
        if status != 0 { throw NSError(domain: NSPOSIXErrorDomain, code: Int(status)) }
    }

    var attributes: posix_spawnattr_t?
    try check(posix_spawnattr_init(&attributes))
    defer { posix_spawnattr_destroy(&attributes) }
    try check(posix_spawnattr_setflags(&attributes, Int16(POSIX_SPAWN_SETSID | POSIX_SPAWN_CLOEXEC_DEFAULT)))

    // The detached worker must not keep the Raycast caller's pipes open.
    var actions: posix_spawn_file_actions_t?
    try check(posix_spawn_file_actions_init(&actions))
    defer { posix_spawn_file_actions_destroy(&actions) }
    for fd in [STDIN_FILENO, STDOUT_FILENO, STDERR_FILENO] {
        try check(posix_spawn_file_actions_addopen(&actions, fd, "/dev/null", O_RDWR, 0))
    }

    let executable = CommandLine.arguments[0]
    let arguments = try [supportPath, mode, id].map {
        String(decoding: try JSONEncoder().encode($0), as: UTF8.self)
    }
    var argv: [UnsafeMutablePointer<CChar>?] = []
    defer { for pointer in argv { free(pointer) } }
    for argument in [executable, "runDaemonWorker"] + arguments {
        guard let copy = strdup(argument) else { throw POSIXError(.ENOMEM) }
        argv.append(copy)
    }
    argv.append(nil)
    var pid: pid_t = 0
    try check(posix_spawn(&pid, executable, &actions, &attributes, &argv, environ))
    return true
}

@raycast
func runDaemonWorker(supportPath: String, mode: String, id: String) async {
    guard !supportPath.isEmpty, FocusWire.isValidUUID(id) else { exit(2) }
    let launch: LaunchMode
    switch mode {
    case "start": launch = .start(requestId: id)
    case "recover": launch = .recover(sessionId: id)
    default: exit(2)
    }

    // Enter AppKit from the run loop, outside the main dispatch queue.
    CFRunLoopPerformBlock(CFRunLoopGetMain(), CFRunLoopMode.commonModes.rawValue) {
        MainActor.assumeIsolated { runApplication(supportPath: supportPath, mode: launch) }
        exit(0)
    }
    CFRunLoopWakeUp(CFRunLoopGetMain())
    while true { try? await Task.sleep(for: .seconds(3600)) }
}

@MainActor
private func runApplication(supportPath: String, mode: LaunchMode) {
    let ipc: DaemonIPC
    do {
        ipc = try DaemonIPC(supportPath: supportPath)
    } catch {
        fputs("Failed to initialize IPC at \(supportPath): \(error)\n", stderr)
        exit(1)
    }

    // 1. Acquire exclusive nonblocking flock for daemon lifetime
    if !ipc.acquireExclusiveLock() {
        // Losing start launch replies busy for its own request and exits
        if case let .start(requestId) = mode, FocusWire.isValidUUID(requestId), !ipc.hasReply(requestId: requestId) {
            ipc.writeAck(.err(requestId: requestId, error: .busy))
            ipc.unlinkRequest(requestId: requestId)
        }
        exit(0)
    }

    // 2. Replay unfinished write-ahead publication and prune old replies
    do {
        try ipc.replayPendingPublicationIfNeeded()
    } catch {
        if case let .start(id) = mode {
            ipc.writeAck(.err(requestId: id, error: .unavailable))
            ipc.unlinkRequest(requestId: id)
        }
        exit(1)
    }
    ipc.pruneOldReplies()

    // 3. Configure NSApplication as accessory (no Dock icon)
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)

    let now = FocusWire.nowMs()
    let initialState: FocusState

    switch mode {
    case let .start(requestId):
        guard FocusWire.isValidUUID(requestId) else {
            ipc.releaseLock()
            exit(1)
        }
        if ipc.hasReply(requestId: requestId) {
            ipc.unlinkRequest(requestId: requestId)
            ipc.releaseLock()
            exit(0)
        }
        switch ipc.readRequest(requestId: requestId) {
        case let .failure(failure):
            ipc.writeAck(.err(requestId: requestId, error: failure))
            ipc.unlinkRequest(requestId: requestId)
            ipc.releaseLock()
            exit(0)

        case let .success(req):
            if now >= req.expiresAt {
                ipc.writeAck(.err(requestId: requestId, error: .expired))
                ipc.unlinkRequest(requestId: requestId)
                ipc.releaseLock()
                exit(0)
            }
            guard case let .start(plan) = req.op else {
                ipc.writeAck(.err(requestId: requestId, error: .invalid))
                ipc.unlinkRequest(requestId: requestId)
                ipc.releaseLock()
                exit(0)
            }
            // Check if an existing nonterminal snapshot exists (should not overwrite live session)
            if let existing = ipc.readSession(), !existing.phase.isTerminal {
                // If existing session actually expired, finalize it before starting new session
                if let exp = SessionReducer.reconcile(state: existing, now: now), exp.state.phase.isTerminal {
                    do { try ipc.publishTransition(state: exp.state, event: exp.event) } catch { exit(1) }
                } else {
                    ipc.writeAck(.err(requestId: requestId, error: .busy))
                    ipc.unlinkRequest(requestId: requestId)
                    ipc.releaseLock()
                    exit(0)
                }
            }
            do {
                let transition = try SessionReducer.start(sessionId: req.sessionId, plan: plan, now: now)
                try ipc.publishTransition(state: transition.state, event: transition.event)
                ipc.writeHealth(sessionId: transition.state.id, now: now)
                ipc.writeAck(.ok(requestId: requestId, state: transition.state))
                ipc.unlinkRequest(requestId: requestId)
                initialState = transition.state
            } catch {
                ipc.writeAck(.err(requestId: requestId, error: .unavailable))
                ipc.unlinkRequest(requestId: requestId)
                ipc.releaseLock()
                exit(0)
            }
        }

    case let .recover(sessionId):
        guard FocusWire.isValidUUID(sessionId),
              let existing = ipc.readSession(),
              existing.id == sessionId,
              !existing.phase.isTerminal
        else {
            ipc.releaseLock()
            exit(0)
        }
        // Never repeat onStart on recovery
        initialState = existing
    }

    let controller = FocusDaemonController(ipc: ipc, initialState: initialState)
    controller.run()
    withExtendedLifetime(controller) { app.run() }
}
