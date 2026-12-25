import AppKit
import Carbon
import FocusCore
import Foundation

private final class EscapeRingView: NSView {
    var progress: CGFloat = 0 {
        didSet { needsDisplay = true }
    }

    override func draw(_ dirtyRect: NSRect) {
        super.draw(dirtyRect)
        guard progress > 0 else { return }

        let bounds = self.bounds
        let bgPath = NSBezierPath(roundedRect: bounds, xRadius: 16, yRadius: 16)
        NSColor.black.withAlphaComponent(0.72).setFill()
        bgPath.fill()

        NSColor.white.withAlphaComponent(0.16).setStroke()
        bgPath.lineWidth = 1
        bgPath.stroke()

        let center = CGPoint(x: 32, y: bounds.midY)
        let radius: CGFloat = 14

        let track = NSBezierPath()
        track.appendArc(withCenter: center, radius: radius, startAngle: 0, endAngle: 360)
        NSColor.white.withAlphaComponent(0.22).setStroke()
        track.lineWidth = 3
        track.stroke()

        let arc = NSBezierPath()
        let startDeg: CGFloat = 90
        let endDeg: CGFloat = 90 - 360 * min(1, max(0, progress))
        arc.appendArc(withCenter: center, radius: radius, startAngle: startDeg, endAngle: endDeg, clockwise: true)
        NSColor.white.setStroke()
        arc.lineWidth = 3
        arc.lineCapStyle = .round
        arc.stroke()

        let text = "Hold Esc to hide curtain"
        let attrs: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: 13, weight: .medium),
            .foregroundColor: NSColor.white.withAlphaComponent(0.92),
        ]
        let str = NSAttributedString(string: text, attributes: attrs)
        let sz = str.size()
        str.draw(at: CGPoint(x: 58, y: (bounds.height - sz.height) / 2))
    }
}

private final class CurtainContentView: NSView {
    private let imageLayerA = CALayer()
    private let imageLayerB = CALayer()
    private var showingA = true
    private let scrimLayer = CAGradientLayer()
    private let progressTrackLayer = CALayer()
    private let progressFillLayer = CALayer()

    private let captionLabel = NSTextField(labelWithString: "")
    private let timeLabel = NSTextField(labelWithString: "")
    private let escapeRing = EscapeRingView()

    private var currentProgressFraction: CGFloat? = nil

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.backgroundColor = NSColor(calibratedRed: 0.055, green: 0.067, blue: 0.090, alpha: 1.0).cgColor

        for imgLayer in [imageLayerA, imageLayerB] {
            imgLayer.contentsGravity = .resizeAspectFill
            imgLayer.masksToBounds = true
            imgLayer.opacity = 0
            layer?.addSublayer(imgLayer)
        }

        scrimLayer.colors = [
            NSColor.black.withAlphaComponent(0.0).cgColor,
            NSColor.black.withAlphaComponent(0.55).cgColor,
        ]
        scrimLayer.locations = [0.0, 1.0]
        layer?.addSublayer(scrimLayer)

        progressTrackLayer.backgroundColor = NSColor.white.withAlphaComponent(0.16).cgColor
        progressFillLayer.backgroundColor = NSColor.white.withAlphaComponent(0.85).cgColor
        layer?.addSublayer(progressTrackLayer)
        layer?.addSublayer(progressFillLayer)

        captionLabel.font = NSFont.systemFont(ofSize: 13, weight: .medium)
        captionLabel.textColor = NSColor.white.withAlphaComponent(0.82)
        captionLabel.backgroundColor = .clear
        captionLabel.isBordered = false
        captionLabel.isEditable = false
        captionLabel.isSelectable = false
        captionLabel.lineBreakMode = .byTruncatingTail
        addSubview(captionLabel)

        timeLabel.font = NSFont.monospacedDigitSystemFont(ofSize: 15, weight: .medium)
        timeLabel.textColor = NSColor.white.withAlphaComponent(0.86)
        timeLabel.alignment = .right
        timeLabel.backgroundColor = .clear
        timeLabel.isBordered = false
        timeLabel.isEditable = false
        timeLabel.isSelectable = false
        addSubview(timeLabel)

        escapeRing.isHidden = true
        addSubview(escapeRing)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override var acceptsFirstResponder: Bool { true }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        imageLayerA.frame = bounds
        imageLayerB.frame = bounds
        scrimLayer.frame = CGRect(x: 0, y: 0, width: bounds.width, height: 110)

        let barHeight: CGFloat = 3
        if let frac = currentProgressFraction {
            progressTrackLayer.isHidden = false
            progressFillLayer.isHidden = false
            progressTrackLayer.frame = CGRect(x: 0, y: 0, width: bounds.width, height: barHeight)
            progressFillLayer.frame = CGRect(x: 0, y: 0, width: bounds.width * min(1, max(0, frac)), height: barHeight)
        } else {
            progressTrackLayer.isHidden = true
            progressFillLayer.isHidden = true
        }
        CATransaction.commit()

        let timeWidth: CGFloat = 180
        let padX: CGFloat = 24
        let padY: CGFloat = 18
        timeLabel.frame = CGRect(x: bounds.width - padX - timeWidth, y: padY, width: timeWidth, height: 22)
        captionLabel.frame = CGRect(x: padX, y: padY, width: max(120, bounds.width - padX * 3 - timeWidth), height: 20)

        let ringW: CGFloat = 250
        let ringH: CGFloat = 52
        escapeRing.frame = CGRect(x: (bounds.width - ringW) / 2, y: bounds.height - ringH - 42, width: ringW, height: ringH)
    }

    func setArtwork(_ artwork: LoadedArtwork?, animated: Bool) {
        let reduceMotion = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        let shouldAnimate = animated && !reduceMotion

        let incoming = showingA ? imageLayerB : imageLayerA
        let outgoing = showingA ? imageLayerA : imageLayerB
        showingA.toggle()

        if let artwork {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            incoming.contents = artwork.image
            incoming.opacity = 0
            CATransaction.commit()

            if shouldAnimate {
                CATransaction.begin()
                CATransaction.setAnimationDuration(1.2)
                incoming.opacity = 1
                outgoing.opacity = 0
                CATransaction.commit()
            } else {
                CATransaction.begin()
                CATransaction.setDisableActions(true)
                incoming.opacity = 1
                outgoing.opacity = 0
                CATransaction.commit()
            }
            captionLabel.stringValue = artwork.metadata.captionLine
        } else {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            incoming.contents = nil
            incoming.opacity = 0
            outgoing.contents = nil
            outgoing.opacity = 0
            CATransaction.commit()
            captionLabel.stringValue = ""
        }
    }

    func updateStatus(timeText: String, progressFraction: CGFloat?) {
        timeLabel.stringValue = timeText
        currentProgressFraction = progressFraction
        needsLayout = true
    }

    func setEscapeProgress(_ progress: CGFloat) {
        if progress <= 0 {
            escapeRing.isHidden = true
            escapeRing.progress = 0
        } else {
            escapeRing.isHidden = false
            escapeRing.progress = progress
        }
    }

    // Consume all ordinary pointer/scroll input without dismissing
    override func mouseDown(with event: NSEvent) {}
    override func rightMouseDown(with event: NSEvent) {}
    override func otherMouseDown(with event: NSEvent) {}
    override func scrollWheel(with event: NSEvent) {}
    override func mouseMoved(with event: NSEvent) {}
}

private final class CurtainWindow: NSWindow {
    var onEscapeDown: (() -> Void)?
    var onEscapeUp: (() -> Void)?
    var onFocusLost: (() -> Void)?

    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }

    // Route keyboard events before AppKit can interpret Escape as cancelOperation
    // on a child responder or dispatch a command-key equivalent.
    override func sendEvent(_ event: NSEvent) {
        switch event.type {
        case .keyDown: keyDown(with: event)
        case .keyUp: keyUp(with: event)
        default: super.sendEvent(event)
        }
    }

    override func keyDown(with event: NSEvent) {
        if event.keyCode == UInt16(kVK_Escape) {
            if !event.isARepeat {
                onEscapeDown?()
            }
            return
        }
        // Swallow stray keys without dismissing or beeping
    }

    override func keyUp(with event: NSEvent) {
        if event.keyCode == UInt16(kVK_Escape) {
            onEscapeUp?()
        }
    }

    override func resignKey() {
        super.resignKey()
        onFocusLost?()
    }

    override func resignMain() {
        super.resignMain()
        onFocusLost?()
    }
}

@MainActor
private final class SoundPlayer: NSObject, NSSoundDelegate {
    private var completion: (() -> Void)?
    private var activeSound: NSSound?

    func playCompletionChime(completion: @escaping () -> Void) {
        self.completion = completion
        let sound = NSSound(named: NSSound.Name("Glass"))
            ?? NSSound(contentsOfFile: "/System/Library/Sounds/Glass.aiff", byReference: true)
            ?? NSSound(named: NSSound.Name("Tink"))
        guard let sound else {
            completion()
            return
        }
        sound.volume = 0.55
        sound.delegate = self
        activeSound = sound
        if !sound.play() {
            activeSound = nil
            completion()
            return
        }
        // Safety fallback in case delegate is never invoked
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in
            self?.finishIfNeeded()
        }
    }

    nonisolated func sound(_ sound: NSSound, didFinishPlaying flag: Bool) {
        Task { @MainActor in self.finishIfNeeded() }
    }

    private func finishIfNeeded() {
        let cb = completion
        completion = nil
        activeSound = nil
        cb?()
    }
}

@MainActor
final class CurtainController {
    private var windowsByDisplayId: [CGDirectDisplayID: CurtainWindow] = [:]
    private var screenObserver: NSObjectProtocol?
    private var lastRotationMs: Int64 = 0
    private var escapeTimer: DispatchSourceTimer?
    private var escapeHold = EscapeHold()

    private var priorFrontmostApp: NSRunningApplication?
    private var priorPresentationOptions: NSApplication.PresentationOptions?
    private var currentArtwork: LoadedArtwork? = nil
    private var presentationID: UUID?
    private var readyForInput = false
    private var generation = 0
    private var loadingArtwork = false
    private var currentConfig: FocusArtConfig?
    private var currentIntervalSec: Int = 300
    private var isPaused: Bool = false
    private(set) var isPresented: Bool = false

    private let artworkManager: ArtworkManager
    private let soundPlayer = SoundPlayer()

    var onEscapeHoldDismiss: (() -> Void)?

    init(artworkManager: ArtworkManager) {
        self.artworkManager = artworkManager
    }

    func sync(state: FocusState, now: Int64) {
        let sourceChanged = currentConfig?.museum != state.plan.art.museum || currentConfig?.folder != state.plan.art.folder || currentConfig?.theme != state.plan.art.theme
        currentConfig = state.plan.art
        if state.curtainVisible {
            artworkManager.updateConfig(state.plan.art, maxDisplayPixels: largestScreenPixelDimension())
        }
        if sourceChanged {
            generation += 1
            currentArtwork = nil
        }

        let intervalChanged = currentIntervalSec != state.plan.art.intervalSec
        isPaused = (state.phase == .paused)
        currentIntervalSec = state.plan.art.intervalSec

        if state.curtainVisible && !state.phase.isTerminal {
            if !isPresented {
                present(state: state, now: now)
            } else {
                updateOverlayText(state: state, now: now)
                if sourceChanged {
                    applyArtworkToAllWindows(nil, animated: false)
                    advanceArtwork(animated: false)
                }
                if sourceChanged || intervalChanged {
                    lastRotationMs = SessionReducer.elapsedMs(for: state, at: now)
                }
            }
        } else if isPresented {
            teardown()
        }
    }

    func updateTick(state: FocusState, now: Int64) {
        guard isPresented else { return }
        updateOverlayText(state: state, now: now)
        // Session elapsed time already excludes pauses and includes sleep.
        let elapsed = SessionReducer.elapsedMs(for: state, at: now)
        guard !isPaused, !loadingArtwork else { return }
        if state.plan.art.museum, ArtSourceKind.shouldRevealTheme(
            ready: artworkManager.takeReadyTheme(),
            selected: ArtworkManager.themeKey(state.plan.art.theme),
            showing: currentArtwork?.metadata.source
        ) {
            lastRotationMs = elapsed
            advanceArtwork(animated: true, museumOnly: true)
        } else if elapsed - lastRotationMs >= Int64(currentIntervalSec) * 1000 {
            lastRotationMs = elapsed
            advanceArtwork(animated: true)
        }
    }

    func handleSystemSleep() {
        cancelEscapeHold()
    }

    func teardown() {
        presentationID = nil
        readyForInput = false
        generation += 1
        loadingArtwork = false
        artworkManager.stop()
        cancelEscapeHold()

        if let obs = screenObserver {
            NotificationCenter.default.removeObserver(obs)
            screenObserver = nil
        }

        for (_, win) in windowsByDisplayId {
            win.orderOut(nil)
            win.close()
        }
        windowsByDisplayId.removeAll()
        isPresented = false

        if let priorOpts = priorPresentationOptions {
            NSApp.presentationOptions = priorOpts
            priorPresentationOptions = nil
        }
        if let priorApp = priorFrontmostApp, !priorApp.isTerminated {
            priorApp.activate(options: [.activateIgnoringOtherApps])
        }
        priorFrontmostApp = nil
    }

    func playNaturalCompletionChime(completion: @escaping () -> Void) {
        soundPlayer.playCompletionChime(completion: completion)
    }

    private func present(state: FocusState, now: Int64) {
        priorFrontmostApp = NSWorkspace.shared.frontmostApplication
        priorPresentationOptions = NSApp.presentationOptions

        guard !NSScreen.screens.isEmpty else {
            onEscapeHoldDismiss?()
            return
        }
        NSApp.activate(ignoringOtherApps: true)
        isPresented = true
        reconcileScreens()

        screenObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.reconcileScreens()
            }
        }

        // Activation is asynchronous. Leave the curtain transparent until the
        // key window is confirmed, and fail open if activation is refused.
        let id = UUID()
        presentationID = id
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(350)) { [weak self] in
            guard let self, self.isPresented, self.presentationID == id else { return }
            guard NSApp.isActive, NSApp.keyWindow is CurtainWindow else {
                self.onEscapeHoldDismiss?()
                return
            }
            NSApp.presentationOptions = [.hideDock, .hideMenuBar]
            self.readyForInput = true
            for win in self.windowsByDisplayId.values { win.alphaValue = 1 }
        }

        updateOverlayText(state: state, now: now)

        // Load initial artwork immediately
        if currentArtwork == nil {
            advanceArtwork(animated: false)
        } else {
            applyArtworkToAllWindows(currentArtwork, animated: false)
        }

        lastRotationMs = SessionReducer.elapsedMs(for: state, at: now)
    }

    private func advanceArtwork(animated: Bool, museumOnly: Bool = false) {
        guard isPresented, !animated || !isPaused else { return }
        loadingArtwork = true
        let expected = generation
        artworkManager.loadNextArtwork(museumOnly: museumOnly) { [weak self] loaded in
            Task { @MainActor [weak self] in
                guard let self, self.isPresented, self.generation == expected else { return }
                self.loadingArtwork = false
                guard !animated || !self.isPaused, !museumOnly || loaded != nil else { return }
                self.currentArtwork = loaded
                self.applyArtworkToAllWindows(loaded, animated: animated)
            }
        }
    }

    private func applyArtworkToAllWindows(_ artwork: LoadedArtwork?, animated: Bool) {
        for (_, win) in windowsByDisplayId {
            if let view = win.contentView as? CurtainContentView {
                view.setArtwork(artwork, animated: animated)
            }
        }
    }

    private func updateOverlayText(state: FocusState, now: Int64) {
        let baseTime = BlockerController.formatTime(state: state, now: now)
        let timeText = state.phase == .paused ? "\(baseTime)  ·  Paused" : baseTime

        let progressFraction: CGFloat?
        if let durationMin = state.plan.config.durationMin, durationMin > 0 {
            let totalMs = Double(durationMin) * 60_000.0
            let elapsed = Double(SessionReducer.elapsedMs(for: state, at: now))
            progressFraction = CGFloat(min(1.0, max(0.0, elapsed / totalMs)))
        } else {
            // Finite sessions only
            progressFraction = nil
        }

        for (_, win) in windowsByDisplayId {
            if let view = win.contentView as? CurtainContentView {
                view.updateStatus(timeText: timeText, progressFraction: progressFraction)
            }
        }
    }

    private func reconcileScreens() {
        guard isPresented else { return }
        let screens = NSScreen.screens
        if let config = currentConfig {
            artworkManager.updateConfig(config, maxDisplayPixels: largestScreenPixelDimension())
        }
        var activeIds = Set<CGDirectDisplayID>()

        for screen in screens {
            let displayId = Self.displayId(for: screen)
            activeIds.insert(displayId)

            if let existing = windowsByDisplayId[displayId] {
                if existing.frame != screen.frame {
                    existing.setFrame(screen.frame, display: true)
                }
            } else {
                let win = makeWindow(for: screen)
                windowsByDisplayId[displayId] = win
                if let view = win.contentView as? CurtainContentView {
                    view.setArtwork(currentArtwork, animated: false)
                }
                win.orderFrontRegardless()
            }
        }

        // Release windows for disconnected displays
        for (displayId, win) in windowsByDisplayId where !activeIds.contains(displayId) {
            win.orderOut(nil)
            win.close()
            windowsByDisplayId.removeValue(forKey: displayId)
        }

        if let primary = primaryCurtainWindow() {
            primary.makeKeyAndOrderFront(nil)
        }
    }

    private func makeWindow(for screen: NSScreen) -> CurtainWindow {
        let win = CurtainWindow(
            contentRect: screen.frame,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        win.setFrame(screen.frame, display: true)
        win.alphaValue = readyForInput ? 1 : 0
        win.isOpaque = true
        win.backgroundColor = NSColor(calibratedRed: 0.055, green: 0.067, blue: 0.090, alpha: 1.0)
        win.hasShadow = false
        win.level = .screenSaver
        win.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        win.ignoresMouseEvents = false
        win.isReleasedWhenClosed = false

        let contentView = CurtainContentView(frame: CGRect(origin: .zero, size: screen.frame.size))
        win.contentView = contentView

        win.onEscapeDown = { [weak self] in
            self?.beginEscapeHold()
        }
        win.onEscapeUp = { [weak self] in
            self?.cancelEscapeHold()
        }
        win.onFocusLost = { [weak self] in
            self?.cancelEscapeHold()
        }
        return win
    }

    private func beginEscapeHold() {
        guard isPresented, escapeHold.begin(at: DispatchTime.now().uptimeNanoseconds) else { return }
        setEscapeProgressOnAllWindows(0.02)

        let timer = DispatchSource.makeTimerSource(queue: .main)
        timer.schedule(deadline: .now() + .milliseconds(33), repeating: .milliseconds(33))
        timer.setEventHandler { [weak self] in
            Task { @MainActor in
                self?.tickEscapeHold()
            }
        }
        timer.resume()
        escapeTimer = timer
    }

    private func tickEscapeHold() {
        guard isPresented, NSApp.isActive, NSApp.keyWindow is CurtainWindow,
              let progress = escapeHold.progress(at: DispatchTime.now().uptimeNanoseconds,
                  held: CGEventSource.keyState(.hidSystemState, key: CGKeyCode(kVK_Escape)))
        else {
            cancelEscapeHold()
            return
        }
        setEscapeProgressOnAllWindows(CGFloat(progress))
        if progress >= 1 {
            cancelEscapeHold()
            onEscapeHoldDismiss?()
        }
    }

    private func cancelEscapeHold() {
        escapeTimer?.cancel()
        escapeTimer = nil
        escapeHold.reset()
        setEscapeProgressOnAllWindows(0)
    }

    private func setEscapeProgressOnAllWindows(_ progress: CGFloat) {
        for (_, win) in windowsByDisplayId {
            if let view = win.contentView as? CurtainContentView {
                view.setEscapeProgress(progress)
            }
        }
    }

    private func primaryCurtainWindow() -> CurtainWindow? {
        if let mainScreen = NSScreen.main {
            let id = Self.displayId(for: mainScreen)
            if let win = windowsByDisplayId[id] {
                return win
            }
        }
        return windowsByDisplayId.values.first
    }

    private func largestScreenPixelDimension() -> Int {
        var best = 2560
        for screen in NSScreen.screens {
            let scale = screen.backingScaleFactor
            let w = Int((screen.frame.width * scale).rounded())
            let h = Int((screen.frame.height * scale).rounded())
            best = max(best, max(w, h))
        }
        return best
    }

    private static func displayId(for screen: NSScreen) -> CGDirectDisplayID {
        let key = NSDeviceDescriptionKey("NSScreenNumber")
        if let num = screen.deviceDescription[key] as? NSNumber {
            return CGDirectDisplayID(num.uint32Value)
        }
        return 0
    }
}
