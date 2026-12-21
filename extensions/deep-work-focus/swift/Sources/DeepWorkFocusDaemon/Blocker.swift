import AppKit
import FocusCore
import Foundation

private final class BlockerPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}

@MainActor
final class BlockerController {
    private var panel: BlockerPanel?
    private var showingSite = false
    private var titleLabel: NSTextField?
    private var goalLabel: NSTextField?
    private var timerLabel: NSTextField?
    private var snoozeButton: NSButton?
    private var endButton: NSButton?

    var onSnooze: (() -> Void)?
    var onEndSession: (() -> Void)?

    private(set) var isVisible: Bool = false

    func showForApp(appName: String, state: FocusState, now: Int64) {
        ensurePanel()
        showingSite = false
        titleLabel?.stringValue = "\(appName) is blocked during this focus session"
        updateContent(state: state, now: now)

        let screen = NSScreen.main ?? NSScreen.screens.first
        let screenFrame = screen?.visibleFrame ?? CGRect(x: 0, y: 0, width: 1280, height: 800)
        let width: CGFloat = 480
        let height: CGFloat = 290
        let rect = CGRect(
            x: screenFrame.midX - width / 2,
            y: screenFrame.midY - height / 2,
            width: width,
            height: height
        )
        present(frame: rect, curtainVisible: state.curtainVisible)
    }

    func showForSite(browserName: String, windowFrame: CGRect?, state: FocusState, now: Int64) {
        ensurePanel()
        showingSite = true
        titleLabel?.stringValue = "This site is blocked in \(browserName)"
        updateContent(state: state, now: now)

        let rect: CGRect
        if let wf = windowFrame, wf.width >= 360, wf.height >= 260 {
            // Cover the whole browser window so the blocked page is not visible or clickable.
            rect = wf
        } else {
            let screen = NSScreen.main ?? NSScreen.screens.first
            let screenFrame = screen?.visibleFrame ?? CGRect(x: 0, y: 0, width: 1280, height: 800)
            let width: CGFloat = 520
            let height: CGFloat = 310
            rect = CGRect(
                x: screenFrame.midX - width / 2,
                y: screenFrame.midY - height / 2,
                width: width,
                height: height
            )
        }
        present(frame: rect, curtainVisible: state.curtainVisible)
    }

    func updateTimer(state: FocusState, now: Int64) {
        guard isVisible else { return }
        updateContent(state: state, now: now)
        adjustLevel(curtainVisible: state.curtainVisible)
    }

    func dismissSite() {
        if showingSite { dismiss() }
    }

    func dismissApp() {
        if !showingSite { dismiss() }
    }

    func dismiss() {
        panel?.orderOut(nil)
        isVisible = false
    }

    private func present(frame: CGRect, curtainVisible: Bool) {
        guard let panel else { return }
        adjustLevel(curtainVisible: curtainVisible)
        panel.setFrame(frame, display: true)
        panel.orderFrontRegardless()
        isVisible = true
    }

    private func adjustLevel(curtainVisible: Bool) {
        // Always stay strictly below .screenSaver (which Art Curtain uses)
        // Stay above normal and floating browser windows, below the Art Curtain (.screenSaver).
        panel?.level = curtainVisible ? .normal : .statusBar
    }

    private func updateContent(state: FocusState, now: Int64) {
        goalLabel?.stringValue = state.plan.config.goal
        timerLabel?.stringValue = Self.formatTime(state: state, now: now)
    }

    private func ensurePanel() {
        if panel != nil { return }

        let p = BlockerPanel(
            contentRect: CGRect(x: 0, y: 0, width: 480, height: 290),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        p.isOpaque = false
        p.backgroundColor = .clear
        p.hasShadow = true
        p.level = .statusBar
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        p.isMovableByWindowBackground = false
        p.hidesOnDeactivate = false

        let container = NSVisualEffectView()
        container.material = .hudWindow
        container.blendingMode = .behindWindow
        container.state = .active
        container.wantsLayer = true
        container.layer?.cornerRadius = 18
        container.layer?.masksToBounds = true
        container.layer?.borderWidth = 1
        container.layer?.borderColor = NSColor.white.withAlphaComponent(0.14).cgColor
        container.translatesAutoresizingMaskIntoConstraints = false

        let root = NSView()
        root.wantsLayer = true
        root.layer?.backgroundColor = NSColor.black.withAlphaComponent(0.76).cgColor
        root.layer?.cornerRadius = 18
        root.addSubview(container)

        NSLayoutConstraint.activate([
            container.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            container.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            container.topAnchor.constraint(equalTo: root.topAnchor),
            container.bottomAnchor.constraint(equalTo: root.bottomAnchor),
        ])

        let stack = NSStackView()
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(stack)

        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: container.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: container.centerYAnchor),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: container.leadingAnchor, constant: 28),
            stack.trailingAnchor.constraint(lessThanOrEqualTo: container.trailingAnchor, constant: -28),
        ])

        let goal = makeLabel(size: 22, weight: .bold, color: .white)
        goal.lineBreakMode = .byTruncatingTail
        goal.maximumNumberOfLines = 2
        goal.alignment = .center

        let timer = makeLabel(size: 38, weight: .light, color: NSColor.white.withAlphaComponent(0.95))
        timer.font = NSFont.monospacedDigitSystemFont(ofSize: 38, weight: .light)

        let title = makeLabel(size: 14, weight: .medium, color: NSColor.white.withAlphaComponent(0.88))
        title.alignment = .center


        let snoozeBtn = NSButton(title: "Snooze (5m)", target: self, action: #selector(handleSnooze))
        snoozeBtn.bezelStyle = .rounded
        snoozeBtn.controlSize = .large

        let endBtn = NSButton(title: "End Session", target: self, action: #selector(handleEndSession))
        endBtn.bezelStyle = .rounded
        endBtn.controlSize = .large

        let btnRow = NSStackView(views: [snoozeBtn, endBtn])
        btnRow.orientation = .horizontal
        btnRow.spacing = 12

        stack.addArrangedSubview(goal)
        stack.addArrangedSubview(timer)
        stack.addArrangedSubview(title)
        stack.setCustomSpacing(18, after: title)
        stack.addArrangedSubview(btnRow)

        p.contentView = root
        self.panel = p
        self.goalLabel = goal
        self.timerLabel = timer
        self.titleLabel = title
        self.snoozeButton = snoozeBtn
        self.endButton = endBtn
    }

    private func makeLabel(size: CGFloat, weight: NSFont.Weight, color: NSColor) -> NSTextField {
        let tf = NSTextField(labelWithString: "")
        tf.font = NSFont.systemFont(ofSize: size, weight: weight)
        tf.textColor = color
        tf.backgroundColor = .clear
        tf.isBordered = false
        tf.isEditable = false
        tf.isSelectable = false
        return tf
    }

    @objc private func handleSnooze() {
        onSnooze?()
    }

    @objc private func handleEndSession() {
        onEndSession?()
    }

    static func formatTime(state: FocusState, now: Int64) -> String {
        if let remSec = SessionReducer.displayRemainingSec(for: state, at: now) {
            let mins = remSec / 60
            let secs = remSec % 60
            return String(format: "%d:%02d", mins, secs)
        }
        let elapsedSec = max(Int64(0), SessionReducer.elapsedMs(for: state, at: now) / 1000)
        let mins = elapsedSec / 60
        let secs = elapsedSec % 60
        return String(format: "+%d:%02d", mins, secs)
    }
}
