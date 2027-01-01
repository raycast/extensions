import AppKit
import ApplicationServices
import Carbon.HIToolbox
import Darwin
import Foundation

final class SessionController {
    let viewModel = OverlayViewModel()
    private lazy var overlayWindow = GlassOverlayWindowController(viewModel: viewModel)
    private let audioRecorder = AudioRecorder()
    private let hotKeys = HotKeyManager()

    private var geminiClient: GeminiLiveClient?
    private var finishingClients: Set<GeminiLiveClient> = []
    private var activeConfig: SessionConfig = .placeholder
    private var sessionStartTime = Date()
    private var currentSessionSavedToHistory = false
    private var currentSessionAlreadyPasted = false
    private var lastSessionDurationMs = 0
    private var durationTimer: Timer?
    private var autoHideTimer: Timer?
    private var idleShutdownTimer: Timer?
    private var reviewTimeoutTimer: Timer?

    init() {
        wireCallbacks()
        scheduleIdleShutdown(after: 15.0)
    }

    private func wireCallbacks() {
        viewModel.onFinishRequested = { [weak self] in
            self?.stopSession(performPasteInHelper: true, completion: nil)
        }
        viewModel.onCancelRequested = { [weak self] in
            self?.cancelSession()
        }
        viewModel.onReviewPasteRequested = { [weak self] in
            self?.acceptReviewAndPaste()
        }
        viewModel.onReviewCopyRequested = { [weak self] in
            self?.copyReviewAndDismiss()
        }
        viewModel.onReviewToggleRawRequested = { [weak self] in
            guard let self = self else { return }
            self.viewModel.showingRawInReview.toggle()
        }
        viewModel.onReviewRetrySaveRequested = { [weak self] in
            self?.retryHistorySaveFromOverlay()
        }

        hotKeys.onEscapePressed = { [weak self] in
            self?.cancelSession()
        }
        hotKeys.onFinishPressed = { [weak self] in
            self?.stopSession(performPasteInHelper: true, completion: nil)
        }
        hotKeys.onReviewPastePressed = { [weak self] in
            self?.acceptReviewAndPaste()
        }
        hotKeys.onReviewCopyPressed = { [weak self] in
            self?.copyReviewAndDismiss()
        }
        hotKeys.onReviewToggleRawPressed = { [weak self] in
            guard let self = self else { return }
            self.viewModel.showingRawInReview.toggle()
        }
    }

    func handleIPC(_ command: IPCCommand, reply: @escaping UnixSocketServer.ReplyHandler) {
        runOnMainRunLoop { [weak self] in
            guard let self = self else { return }
            let pid = ProcessInfo.processInfo.processIdentifier

            switch command.cmd {
            case "ping", "status":
                if self.viewModel.phase == .hidden, self.geminiClient == nil, self.finishingClients.isEmpty {
                    self.scheduleIdleShutdown(after: 2.0)
                }
                _ = reply(IPCResult(
                    ok: true,
                    action: command.cmd == "ping" ? "pong" : "status",
                    state: self.viewModel.phase.stateName,
                    pid: pid
                ))

            case "toggle":
                switch self.viewModel.phase {
                case .listening:
                    let pasteHere = command.performPasteInHelper ?? false
                    self.stopSession(performPasteInHelper: pasteHere, completion: reply)
                case .cleaning:
                    _ = reply(IPCResult(ok: true, action: "noop", state: "cleaning", pid: pid))
                case .review:
                    let textToPaste = self.viewModel.showingRawInReview
                        ? self.viewModel.rawTranscript
                        : self.viewModel.cleanTranscript
                    let raw = self.viewModel.rawTranscript
                    let warningText = self.currentSessionSavedToHistory ? nil : "Could not save dictation to local history."
                    let delivered = reply(IPCResult(
                        ok: true,
                        action: "stopped",
                        state: "completed",
                        cleanText: textToPaste,
                        rawText: raw,
                        durationMs: self.lastSessionDurationMs,
                        finishBehavior: "auto_paste",
                        keepInClipboard: self.activeConfig.keepInClipboard,
                        historyWarning: warningText,
                        pid: pid
                    ))
                    if delivered {
                        self.dismissOverlayImmediately()
                    } else if self.currentSessionSavedToHistory {
                        self.hotKeys.setMode(.inactive)
                        self.viewModel.phase = .completed(message: "Saved to history — use Paste Last Clean Dictation")
                        self.scheduleAutoHide(after: 2.2)
                    } else {
                        self.cancelReviewTimeout()
                        self.viewModel.historyPersistenceWarning = "Could not deliver or save to history — Copy, Paste, or Retry Save"
                        self.viewModel.phase = .review
                        self.hotKeys.setMode(.review)
                    }
                case .hidden, .completed, .error:
                    let cfg = command.config ?? self.activeConfig
                    self.startSession(config: cfg, completion: reply)
                }

            case "start":
                let cfg = command.config ?? self.activeConfig
                self.startSession(config: cfg, completion: reply)

            case "stop":
                if self.viewModel.phase == .listening {
                    let pasteHere = command.performPasteInHelper ?? false
                    self.stopSession(performPasteInHelper: pasteHere, completion: reply)
                } else {
                    _ = reply(IPCResult(ok: true, action: "noop", state: self.viewModel.phase.stateName, pid: pid))
                }

            case "cancel":
                self.cancelSession()
                _ = reply(IPCResult(ok: true, action: "cancelled", state: "idle", pid: pid))

            case "reset_position":
                self.overlayWindow.resetSavedPosition()
                _ = reply(IPCResult(ok: true, action: "reset_position", state: self.viewModel.phase.stateName, pid: pid))
                if self.viewModel.phase == .hidden, self.geminiClient == nil, self.finishingClients.isEmpty {
                    self.scheduleIdleShutdown(after: 0.25)
                }

            case "demo":
                self.runVisualDemo(text: command.demoText)
                _ = reply(IPCResult(ok: true, action: "started", state: "listening", pid: pid))

            case "quit":
                self.cancelSession(terminateWhenIdle: false)
                _ = reply(IPCResult(ok: true, action: "quitting", state: "idle", pid: pid))
                scheduleOnMainRunLoop(after: 0.08) {
                    NSApplication.shared.terminate(nil)
                }

            default:
                _ = reply(IPCResult(
                    ok: false,
                    action: "error",
                    state: self.viewModel.phase.stateName,
                    error: "Unknown command: \(command.cmd)",
                    pid: pid
                ))
            }
        }
    }

    private func startSession(config: SessionConfig, completion: @escaping UnixSocketServer.ReplyHandler) {
        cancelAutoHide()
        cancelIdleShutdown()
        cancelReviewTimeout()
        let pid = ProcessInfo.processInfo.processIdentifier
        let trimmedKey = config.apiKey.trimmingCharacters(in: .whitespacesAndNewlines)

        guard !trimmedKey.isEmpty else {
            showErrorOverlay("Add your Gemini API Key in Raycast Preferences (⌘,)")
            _ = completion(IPCResult(
                ok: false,
                action: "error",
                state: "error",
                error: "Missing Gemini API Key in Raycast Preferences.",
                pid: pid
            ))
            return
        }

        AudioRecorder.ensureMicrophonePermission { [weak self] granted in
            guard let self = self else { return }
            guard granted else {
                self.showErrorOverlay("Grant Microphone access to Raycast in System Settings → Privacy & Security → Microphone.")
                _ = completion(IPCResult(
                    ok: false,
                    action: "error",
                    state: "error",
                    error: "Microphone access denied. Enable it in System Settings → Privacy & Security → Microphone.",
                    pid: pid
                ))
                return
            }

            self.beginAuthorizedRecording(config: config, completion: completion)
        }
    }

    private func beginAuthorizedRecording(config: SessionConfig, completion: @escaping UnixSocketServer.ReplyHandler) {
        let pid = ProcessInfo.processInfo.processIdentifier
        self.activeConfig = config
        self.sessionStartTime = Date()
        self.currentSessionSavedToHistory = false
        self.currentSessionAlreadyPasted = false
        self.lastSessionDurationMs = 0

        geminiClient?.cancel()
        audioRecorder.stop()
        durationTimer?.invalidate()

        viewModel.resetForListening()
        overlayWindow.show()
        hotKeys.setMode(.listening)

        let client = GeminiLiveClient(config: config)
        client.onConnectionStateChange = { [weak self] connected in
            self?.viewModel.streamConnected = connected
        }
        client.onStreamFallbackActivated = { [weak self] in
            self?.viewModel.streamFallbackMode = true
        }
        client.onFatalAuthOrConfigError = { [weak self] reason in
            guard let self = self, self.viewModel.phase == .listening else { return }
            self.durationTimer?.invalidate()
            self.durationTimer = nil
            self.hotKeys.setMode(.inactive)
            self.audioRecorder.stop()
            self.geminiClient = nil
            self.showErrorOverlay(reason)
        }
        client.onLiveTranscriptUpdate = { [weak self] liveText in
            self?.viewModel.liveTranscript = liveText
        }
        self.geminiClient = client
        client.connect()

        audioRecorder.onWaveformUpdate = { [weak self] bars in
            self?.viewModel.waveformBars = bars
        }
        audioRecorder.onPCMChunk = { [weak client] chunk in
            client?.sendPCMChunk(chunk)
        }

        do {
            try audioRecorder.start()
        } catch {
            logHelper("AudioRecorder failed to start: \(error.localizedDescription)")
            client.cancel()
            geminiClient = nil
            hotKeys.setMode(.inactive)
            showErrorOverlay("Microphone error: \(error.localizedDescription)")
            _ = completion(IPCResult(
                ok: false,
                action: "error",
                state: "error",
                error: error.localizedDescription,
                pid: pid
            ))
            return
        }

        let recTimer = Timer(timeInterval: 1.0, repeats: true) { [weak self] _ in
            guard let self = self else { return }
            self.viewModel.elapsedSeconds += 1
            if self.viewModel.elapsedSeconds >= 900 {
                self.stopSession(performPasteInHelper: true, completion: nil)
            }
        }
        RunLoop.main.add(recTimer, forMode: .common)
        durationTimer = recTimer

        logHelper("Session started (style=\(config.cleanupStyle), finish=\(config.finishBehavior))")
        _ = completion(IPCResult(ok: true, action: "started", state: "listening", pid: pid))
    }

    private func stopSession(performPasteInHelper: Bool, completion: UnixSocketServer.ReplyHandler?) {
        let pid = ProcessInfo.processInfo.processIdentifier
        durationTimer?.invalidate()
        durationTimer = nil
        hotKeys.setMode(.inactive)

        let fullPCM = audioRecorder.stop()
        let durationMs = Int(Date().timeIntervalSince(sessionStartTime) * 1000)

        guard let client = geminiClient else {
            dismissOverlayImmediately()
            _ = completion?(IPCResult(ok: true, action: "stopped", state: "idle", cleanText: "", rawText: "", durationMs: durationMs, pid: pid))
            return
        }
        geminiClient = nil

        // Keep finishing client strongly alive until its live/REST completion finishes
        finishingClients.insert(client)
        viewModel.phase = .cleaning

        client.finishSession(fullPCM: fullPCM) { [weak self] result in
            runOnMainRunLoop {
                guard let self = self else { return }
                self.finishingClients.remove(client)

                switch result {
                case .success(let output):
                    let clean = output.cleanText.trimmingCharacters(in: .whitespacesAndNewlines)
                    let raw = output.rawText.trimmingCharacters(in: .whitespacesAndNewlines)

                    guard !clean.isEmpty else {
                        self.viewModel.cleanTranscript = ""
                        self.viewModel.phase = .completed(message: "No speech detected")
                        self.scheduleAutoHide(after: 0.85)
                        _ = completion?(IPCResult(
                            ok: true,
                            action: "stopped",
                            state: "idle",
                            cleanText: "",
                            rawText: "",
                            durationMs: durationMs,
                            finishBehavior: self.activeConfig.finishBehavior,
                            keepInClipboard: self.activeConfig.keepInClipboard,
                            pid: pid
                        ))
                        return
                    }

                    self.lastSessionDurationMs = durationMs
                    let saveError = self.persistTranscriptToHistory(clean: clean, raw: raw, durationMs: durationMs)
                    let warningText = saveError?.localizedDescription

                    self.viewModel.cleanTranscript = clean
                    self.viewModel.rawTranscript = raw.isEmpty ? clean : raw

                    if self.activeConfig.finishBehavior == "review_first" {
                        self.viewModel.showingRawInReview = false
                        self.viewModel.phase = .review
                        self.hotKeys.setMode(.review)
                        if self.currentSessionSavedToHistory {
                            self.scheduleReviewTimeout(after: 300.0)
                        } else {
                            self.cancelReviewTimeout()
                        }

                        _ = completion?(IPCResult(
                            ok: true,
                            action: "stopped",
                            state: "review",
                            cleanText: clean,
                            rawText: self.viewModel.rawTranscript,
                            durationMs: durationMs,
                            finishBehavior: "review_first",
                            keepInClipboard: self.activeConfig.keepInClipboard,
                            historyWarning: warningText,
                            pid: pid
                        ))
                    } else if performPasteInHelper {
                        let toPaste = (self.activeConfig.appendTrailingSpace ?? true) ? "\(clean) " : clean
                        Self.pasteIntoActiveApplication(
                            text: toPaste,
                            cleanForClipboard: clean,
                            keepInClipboard: self.activeConfig.keepInClipboard,
                            pasteDeeplink: self.activeConfig.pasteDeeplink
                        )
                        self.currentSessionAlreadyPasted = true
                        _ = completion?(IPCResult(
                            ok: true,
                            action: "stopped",
                            state: "completed",
                            cleanText: clean,
                            rawText: self.viewModel.rawTranscript,
                            durationMs: durationMs,
                            finishBehavior: "auto_paste",
                            keepInClipboard: self.activeConfig.keepInClipboard,
                            historyWarning: warningText,
                            pid: pid
                        ))
                        if self.currentSessionSavedToHistory {
                            self.viewModel.phase = .completed(message: "Clean text pasted")
                            self.scheduleAutoHide(after: 1.15)
                        } else {
                            self.viewModel.showingRawInReview = false
                            self.viewModel.historyPersistenceWarning = "Pasted, but history save failed — Copy or Retry Save"
                            self.viewModel.phase = .review
                            self.hotKeys.setMode(.review)
                            self.cancelReviewTimeout()
                        }
                    } else {
                        let delivered = completion?(IPCResult(
                            ok: true,
                            action: "stopped",
                            state: "completed",
                            cleanText: clean,
                            rawText: self.viewModel.rawTranscript,
                            durationMs: durationMs,
                            finishBehavior: "auto_paste",
                            keepInClipboard: self.activeConfig.keepInClipboard,
                            historyWarning: warningText,
                            pid: pid
                        )) ?? false

                        if delivered {
                            self.currentSessionAlreadyPasted = true
                            if self.currentSessionSavedToHistory {
                                self.viewModel.phase = .completed(message: "Clean text pasted")
                                self.scheduleAutoHide(after: 1.15)
                            } else {
                                self.viewModel.showingRawInReview = false
                                self.viewModel.historyPersistenceWarning = "Pasted, but history save failed — Copy or Retry Save"
                                self.viewModel.phase = .review
                                self.hotKeys.setMode(.review)
                                self.cancelReviewTimeout()
                            }
                        } else if self.currentSessionSavedToHistory {
                            self.viewModel.phase = .completed(message: "Saved to history — use Paste Last Clean Dictation")
                            self.scheduleAutoHide(after: 2.2)
                        } else {
                            self.viewModel.showingRawInReview = false
                            self.viewModel.historyPersistenceWarning = "Could not deliver or save to history — Copy, Paste, or Retry Save"
                            self.viewModel.phase = .review
                            self.hotKeys.setMode(.review)
                            self.cancelReviewTimeout()
                        }
                    }

                case .failure(let error):
                    logHelper("Session finalization error: \(error.localizedDescription)")
                    self.showErrorOverlay(error.localizedDescription)
                    _ = completion?(IPCResult(
                        ok: false,
                        action: "error",
                        state: "error",
                        error: error.localizedDescription,
                        pid: pid
                    ))
                }
            }
        }
    }

    func cancelSession(terminateWhenIdle: Bool = true) {
        cancelAutoHide()
        cancelIdleShutdown()
        cancelReviewTimeout()
        durationTimer?.invalidate()
        durationTimer = nil
        hotKeys.setMode(.inactive)
        audioRecorder.stop()
        geminiClient?.cancel()
        geminiClient = nil
        dismissOverlayImmediately(terminateWhenIdle: terminateWhenIdle)
    }

    private func acceptReviewAndPaste() {
        cancelReviewTimeout()
        let baseText = viewModel.showingRawInReview ? viewModel.rawTranscript : viewModel.cleanTranscript
        let toPaste = (activeConfig.appendTrailingSpace ?? true) ? "\(baseText) " : baseText
        hotKeys.setMode(.inactive)
        Self.pasteIntoActiveApplication(
            text: toPaste,
            cleanForClipboard: baseText,
            keepInClipboard: activeConfig.keepInClipboard,
            pasteDeeplink: activeConfig.pasteDeeplink
        )
        viewModel.phase = .completed(message: "Pasted")
        scheduleAutoHide(after: 0.75)
    }

    private func copyReviewAndDismiss() {
        cancelReviewTimeout()
        let text = viewModel.showingRawInReview ? viewModel.rawTranscript : viewModel.cleanTranscript
        hotKeys.setMode(.inactive)
        Self.copyToPasteboard(text)
        viewModel.phase = .completed(message: "Copied to clipboard")
        scheduleAutoHide(after: 0.75)
    }

    @discardableResult
    private func persistTranscriptToHistory(clean: String, raw: String, durationMs: Int) -> Error? {
        do {
            _ = try HistoryStore.append(
                cleanText: clean,
                rawText: raw,
                durationMs: durationMs,
                cleanupStyle: activeConfig.cleanupStyle,
                languageCode: activeConfig.languageCode
            )
            currentSessionSavedToHistory = true
            viewModel.historyPersistenceWarning = nil
            return nil
        } catch {
            logHelper("HistoryStore.append failed: \(error.localizedDescription)")
            currentSessionSavedToHistory = false
            viewModel.historyPersistenceWarning = "History save failed — Copy, Paste, or Retry Save"
            return error
        }
    }

    private func retryHistorySaveFromOverlay() {
        let clean = viewModel.cleanTranscript.trimmingCharacters(in: .whitespacesAndNewlines)
        let raw = viewModel.rawTranscript.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        if persistTranscriptToHistory(clean: clean, raw: raw, durationMs: lastSessionDurationMs) == nil {
            if currentSessionAlreadyPasted {
                hotKeys.setMode(.inactive)
                viewModel.phase = .completed(message: "Saved to history")
                scheduleAutoHide(after: 0.9)
            } else if viewModel.phase == .review {
                scheduleReviewTimeout(after: 300.0)
            }
        }
    }

    private func showErrorOverlay(_ message: String) {
        cancelAutoHide()
        cancelIdleShutdown()
        cancelReviewTimeout()
        hotKeys.setMode(.inactive)
        viewModel.phase = .error(message: message)
        overlayWindow.show()
        scheduleAutoHide(after: 3.6)
    }

    private func dismissOverlayImmediately(terminateWhenIdle: Bool = true) {
        cancelAutoHide()
        cancelReviewTimeout()
        hotKeys.setMode(.inactive)
        viewModel.phase = .hidden
        overlayWindow.hide()
        if terminateWhenIdle {
            scheduleIdleShutdown(after: 0.45)
        }
    }

    private func scheduleAutoHide(after seconds: TimeInterval) {
        cancelAutoHide()
        cancelIdleShutdown()
        autoHideTimer = scheduleOnMainRunLoop(after: seconds) { [weak self] in
            self?.dismissOverlayImmediately()
        }
    }

    private func cancelAutoHide() {
        autoHideTimer?.invalidate()
        autoHideTimer = nil
    }

    private func scheduleIdleShutdown(after seconds: TimeInterval) {
        cancelIdleShutdown()
        idleShutdownTimer = scheduleOnMainRunLoop(after: seconds) { [weak self] in
            guard let self = self else { return }
            if self.viewModel.phase == .hidden, self.geminiClient == nil, self.finishingClients.isEmpty {
                logHelper("Overlay session idle — terminating helper cleanly")
                NSApplication.shared.terminate(nil)
            }
        }
    }

    private func cancelIdleShutdown() {
        idleShutdownTimer?.invalidate()
        idleShutdownTimer = nil
    }

    private func scheduleReviewTimeout(after seconds: TimeInterval) {
        cancelReviewTimeout()
        reviewTimeoutTimer = scheduleOnMainRunLoop(after: seconds) { [weak self] in
            guard let self = self, self.viewModel.phase == .review else { return }
            logHelper("Review overlay timed out after \(Int(seconds))s — dismissing cleanly")
            self.dismissOverlayImmediately()
        }
    }

    private func cancelReviewTimeout() {
        reviewTimeoutTimer?.invalidate()
        reviewTimeoutTimer = nil
    }

    private func runVisualDemo(text: String?) {
        cancelAutoHide()
        viewModel.resetForListening()
        viewModel.streamConnected = true
        viewModel.liveTranscript = text ?? "Um, can you refactor the authentication middleware, wait no, session handler to stream responses cleanly?"
        viewModel.waveformBars = [0.22, 0.45, 0.78, 0.62, 0.92, 0.54, 0.36, 0.84, 0.70, 0.40, 0.66, 0.88, 0.52, 0.30, 0.48, 0.25]
        viewModel.elapsedSeconds = 4
        overlayWindow.show()
    }

    // MARK: - Paste & Full Clipboard Snapshot Helpers

    private struct PasteboardItemSnapshot {
        let entries: [(NSPasteboard.PasteboardType, Data)]
    }

    private static func snapshotPasteboard(_ pb: NSPasteboard) -> [PasteboardItemSnapshot] {
        guard let items = pb.pasteboardItems, !items.isEmpty else {
            return []
        }
        return items.map { item in
            let pairs: [(NSPasteboard.PasteboardType, Data)] = item.types.compactMap { type in
                guard let data = item.data(forType: type) else { return nil }
                return (type, data)
            }
            return PasteboardItemSnapshot(entries: pairs)
        }
    }

    private static func restorePasteboard(_ pb: NSPasteboard, from snapshot: [PasteboardItemSnapshot]) {
        pb.clearContents()
        guard !snapshot.isEmpty else {
            return
        }
        let restoredItems: [NSPasteboardItem] = snapshot.compactMap { snap in
            guard !snap.entries.isEmpty else { return nil }
            let item = NSPasteboardItem()
            for (type, data) in snap.entries {
                item.setData(data, forType: type)
            }
            return item
        }
        if !restoredItems.isEmpty {
            pb.writeObjects(restoredItems)
        }
    }

    @discardableResult
    private static func copyToPasteboard(_ text: String) -> Int {
        let pb = NSPasteboard.general
        pb.clearContents()
        pb.setString(text, forType: .string)
        return pb.changeCount
    }

    private static func pasteIntoActiveApplication(
        text: String,
        cleanForClipboard: String,
        keepInClipboard: Bool,
        pasteDeeplink: String?
    ) {
        guard !text.isEmpty else { return }

        if AXIsProcessTrusted() {
            let pb = NSPasteboard.general
            let previousSnapshot = snapshotPasteboard(pb)
            let expectedChangeCount = copyToPasteboard(text)
            postCommandVKeystroke()

            scheduleOnMainRunLoop(after: 0.22) {
                guard pb.changeCount == expectedChangeCount else {
                    logHelper("Skipping clipboard restore: pasteboard changeCount advanced after paste")
                    return
                }
                if keepInClipboard {
                    if text != cleanForClipboard {
                        _ = copyToPasteboard(cleanForClipboard)
                    }
                } else {
                    restorePasteboard(pb, from: previousSnapshot)
                }
            }
        } else {
            // Do not touch NSPasteboard before delegating to Raycast; pass exact requested text directly via Raycast deeplink context
            let baseLink = pasteDeeplink ?? "raycast://extensions/inakitajes/advanced-speech-to-text/paste-last-clean"
            var components = URLComponents(string: baseLink)
            let contextPayload = LaunchPasteContext(
                text: text,
                cleanForClipboard: cleanForClipboard,
                keepInClipboard: keepInClipboard
            )
            if let contextData = try? JSONEncoder().encode(contextPayload),
               let contextJSON = String(data: contextData, encoding: .utf8) {
                var items = components?.queryItems ?? []
                items.removeAll { $0.name == "context" }
                items.append(URLQueryItem(name: "context", value: contextJSON))
                components?.queryItems = items
            }

            if let raycastURL = components?.url {
                let config = NSWorkspace.OpenConfiguration()
                config.activates = false
                NSWorkspace.shared.open(raycastURL, configuration: config, completionHandler: nil)
            }
        }
    }

    private static func postCommandVKeystroke() {
        guard let source = CGEventSource(stateID: .hidSystemState),
              let keyDown = CGEvent(keyboardEventSource: source, virtualKey: CGKeyCode(kVK_ANSI_V), keyDown: true),
              let keyUp = CGEvent(keyboardEventSource: source, virtualKey: CGKeyCode(kVK_ANSI_V), keyDown: false)
        else {
            return
        }
        keyDown.flags = .maskCommand
        keyUp.flags = .maskCommand
        keyDown.post(tap: .cghidEventTap)
        keyUp.post(tap: .cghidEventTap)
    }
}
