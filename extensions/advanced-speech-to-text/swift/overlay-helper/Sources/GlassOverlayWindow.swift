import AppKit
import SwiftUI

final class NonActivatingGlassPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

struct BackdropBlurView: NSViewRepresentable {
    var material: NSVisualEffectView.Material = .hudWindow

    func makeNSView(context: Context) -> NSVisualEffectView {
        let view = NSVisualEffectView()
        view.material = material
        view.blendingMode = .behindWindow
        view.state = .active
        view.isEmphasized = true
        return view
    }

    func updateNSView(_ nsView: NSVisualEffectView, context: Context) {
        nsView.material = material
        nsView.blendingMode = .behindWindow
        nsView.state = .active
    }
}

struct LiquidGlassSurfaceModifier: ViewModifier {
    var cornerRadius: CGFloat
    var accentTint: Color

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        let smokedTint = Color(red: 0.05, green: 0.07, blue: 0.13)
        content
            .background(
                ZStack {
                    BackdropBlurView(material: .hudWindow)
                    shape
                        .fill(.ultraThinMaterial)
                        .opacity(0.65)
                    LinearGradient(
                        colors: [
                            smokedTint.opacity(0.42),
                            smokedTint.opacity(0.56),
                            accentTint.opacity(0.14)
                        ],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                    LinearGradient(
                        colors: [
                            Color.white.opacity(0.15),
                            Color.white.opacity(0.03),
                            Color.clear
                        ],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                }
                .clipShape(shape)
            )
            .overlay(
                shape.strokeBorder(
                    LinearGradient(
                        colors: [
                            Color.white.opacity(0.52),
                            Color.white.opacity(0.16),
                            accentTint.opacity(0.45)
                        ],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    ),
                    lineWidth: 1.0
                )
            )
            .shadow(color: Color.black.opacity(0.36), radius: 20, x: 0, y: 10)
    }
}

struct LiveWaveformView: View {
    let bars: [CGFloat]
    let isActive: Bool

    var body: some View {
        HStack(alignment: .center, spacing: 3) {
            ForEach(0..<bars.count, id: \.self) { idx in
                let level = isActive ? bars[idx] : 0.14
                Capsule(style: .continuous)
                    .fill(
                        LinearGradient(
                            colors: [
                                Color(red: 0.45, green: 0.94, blue: 1.0),
                                Color(red: 0.72, green: 0.88, blue: 1.0)
                            ],
                            startPoint: .bottom,
                            endPoint: .top
                        )
                    )
                    .frame(width: 3, height: max(4, level * 20))
            }
        }
        .animation(.linear(duration: 0.05), value: bars)
        .frame(height: 20)
    }
}

struct GlassPillButton: View {
    let label: String
    let shortcut: String?
    var tint: Color = .white
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Text(label)
                    .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                if let shortcut = shortcut {
                    Text(shortcut)
                        .font(.system(size: 10.5, weight: .medium, design: .monospaced))
                        .opacity(0.75)
                }
            }
            .foregroundStyle(tint)
            .padding(.horizontal, 9)
            .padding(.vertical, 4)
            .background(
                Capsule(style: .continuous)
                    .fill(tint.opacity(0.14))
            )
            .overlay(
                Capsule(style: .continuous)
                    .strokeBorder(tint.opacity(0.28), lineWidth: 0.75)
            )
        }
        .buttonStyle(.plain)
    }
}

struct GlassOverlayContentView: View {
    @ObservedObject var viewModel: OverlayViewModel
    @State private var pulseDot = false

    private var accentColor: Color {
        switch viewModel.phase {
        case .listening:
            return Color(red: 0.35, green: 0.88, blue: 1.0)
        case .cleaning:
            return Color(red: 0.64, green: 0.58, blue: 1.0)
        case .completed:
            return Color(red: 0.30, green: 0.95, blue: 0.68)
        case .review:
            return Color(red: 0.40, green: 0.85, blue: 1.0)
        case .error:
            return Color(red: 1.0, green: 0.45, blue: 0.45)
        case .hidden:
            return .clear
        }
    }

    private var formattedDuration: String {
        let mins = viewModel.elapsedSeconds / 60
        let secs = viewModel.elapsedSeconds % 60
        return String(format: "%d:%02d", mins, secs)
    }

    private var displayedTranscript: String {
        switch viewModel.phase {
        case .listening, .cleaning:
            return viewModel.liveTranscript
        case .completed:
            return viewModel.cleanTranscript.isEmpty ? viewModel.liveTranscript : viewModel.cleanTranscript
        case .review:
            if viewModel.showingRawInReview {
                return viewModel.rawTranscript
            }
            return viewModel.cleanTranscript
        case .error(let message):
            return message
        case .hidden:
            return ""
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            Spacer(minLength: 0)

            if viewModel.phase != .hidden {
                VStack(alignment: .leading, spacing: 10) {
                    headerRow
                    if let warning = viewModel.historyPersistenceWarning, viewModel.phase == .review {
                        HStack(spacing: 6) {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(Color(red: 1.0, green: 0.75, blue: 0.34))
                            Text(warning)
                                .font(.system(size: 11.5, weight: .medium, design: .rounded))
                                .foregroundStyle(Color(red: 1.0, green: 0.84, blue: 0.56))
                                .lineLimit(2)
                        }
                    }
                    transcriptArea
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 13)
                .frame(width: 536, alignment: .leading)
                .modifier(LiquidGlassSurfaceModifier(cornerRadius: 22, accentTint: accentColor))
                .transition(.opacity.combined(with: .scale(scale: 0.96, anchor: .bottom)))
            }
        }
        .padding(.horizontal, 22)
        .padding(.bottom, 20)
        .frame(width: 580, height: 248, alignment: .bottom)
        .environment(\.colorScheme, .dark)
        .animation(.spring(response: 0.26, dampingFraction: 0.84), value: viewModel.phase)
    }

    @ViewBuilder
    private var headerRow: some View {
        HStack(spacing: 10) {
            statusIndicator

            if viewModel.phase == .listening {
                LiveWaveformView(bars: viewModel.waveformBars, isActive: true)
                Text(formattedDuration)
                    .font(.system(size: 11.5, weight: .medium, design: .monospaced))
                    .foregroundStyle(Color.white.opacity(0.72))
            }

            Spacer(minLength: 6)

            trailingActions
        }
    }

    @ViewBuilder
    private var statusIndicator: some View {
        switch viewModel.phase {
        case .listening:
            HStack(spacing: 7) {
                ZStack {
                    Circle()
                        .fill(Color(red: 1.0, green: 0.34, blue: 0.38).opacity(pulseDot ? 0.35 : 0.12))
                        .frame(width: 16, height: 16)
                        .scaleEffect(pulseDot ? 1.25 : 0.85)
                    Circle()
                        .fill(Color(red: 1.0, green: 0.34, blue: 0.38))
                        .frame(width: 8, height: 8)
                }
                .onAppear {
                    withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) {
                        pulseDot = true
                    }
                }
                .onDisappear {
                    pulseDot = false
                }

                Text(viewModel.streamConnected ? "LIVE" : (viewModel.streamFallbackMode ? "RECORDING" : "CONNECTING"))
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .tracking(0.8)
                    .foregroundStyle(Color.white.opacity(0.92))
            }

        case .cleaning:
            HStack(spacing: 7) {
                ProgressView()
                    .controlSize(.small)
                    .scaleEffect(0.78)
                Text("CLEANING FILLER WORDS…")
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .tracking(0.6)
                    .foregroundStyle(Color(red: 0.78, green: 0.74, blue: 1.0))
            }

        case .completed(let message):
            HStack(spacing: 6) {
                Image(systemName: "sparkles")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Color(red: 0.34, green: 0.96, blue: 0.70))
                Text(message.uppercased())
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .tracking(0.6)
                    .foregroundStyle(Color(red: 0.45, green: 0.98, blue: 0.76))
            }

        case .review:
            HStack(spacing: 7) {
                Image(systemName: viewModel.showingRawInReview ? "waveform" : "sparkles")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(accentColor)
                Text(viewModel.showingRawInReview ? "RAW TRANSCRIPT" : "CLEAN VERSION")
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .tracking(0.6)
                    .foregroundStyle(Color.white.opacity(0.92))
            }

        case .error:
            HStack(spacing: 6) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Color(red: 1.0, green: 0.48, blue: 0.48))
                Text("DICTATION NOTICE")
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .tracking(0.6)
                    .foregroundStyle(Color(red: 1.0, green: 0.62, blue: 0.62))
            }

        case .hidden:
            EmptyView()
        }
    }

    @ViewBuilder
    private var trailingActions: some View {
        switch viewModel.phase {
        case .listening:
            HStack(spacing: 6) {
                GlassPillButton(label: "Cancel", shortcut: "Esc", tint: Color.white.opacity(0.82)) {
                    viewModel.onCancelRequested?()
                }
                GlassPillButton(
                    label: "Done",
                    shortcut: "⌘⏎",
                    tint: Color(red: 0.48, green: 0.95, blue: 1.0)
                ) {
                    viewModel.onFinishRequested?()
                }
            }

        case .review:
            HStack(spacing: 6) {
                if viewModel.historyPersistenceWarning != nil {
                    GlassPillButton(
                        label: "Retry Save",
                        shortcut: nil,
                        tint: Color(red: 1.0, green: 0.75, blue: 0.36)
                    ) {
                        viewModel.onReviewRetrySaveRequested?()
                    }
                }
                GlassPillButton(
                    label: viewModel.showingRawInReview ? "Show Clean" : "Show Raw",
                    shortcut: "⇥",
                    tint: Color.white.opacity(0.82)
                ) {
                    viewModel.onReviewToggleRawRequested?()
                }
                GlassPillButton(label: "Copy", shortcut: "⌘C", tint: Color.white.opacity(0.90)) {
                    viewModel.onReviewCopyRequested?()
                }
                GlassPillButton(
                    label: "Paste",
                    shortcut: "⏎",
                    tint: Color(red: 0.36, green: 0.96, blue: 0.72)
                ) {
                    viewModel.onReviewPasteRequested?()
                }
            }

        case .error:
            GlassPillButton(label: "Dismiss", shortcut: nil, tint: Color.white.opacity(0.85)) {
                viewModel.onCancelRequested?()
            }

        default:
            EmptyView()
        }
    }

    @ViewBuilder
    private func transcriptTextBody(_ text: String) -> some View {
        if text.isEmpty && viewModel.phase == .listening {
            Text("Speak naturally — live transcript appears here…")
                .font(.system(size: 14.5, weight: .regular, design: .rounded))
                .foregroundStyle(Color.white.opacity(0.58))
                .italic()
                .frame(maxWidth: .infinity, alignment: .leading)
        } else if text.isEmpty && viewModel.phase == .cleaning {
            Text("Finalizing clean transcript…")
                .font(.system(size: 14.5, weight: .regular, design: .rounded))
                .foregroundStyle(Color.white.opacity(0.70))
                .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            Text(text)
                .font(.system(size: 15, weight: .medium, design: .rounded))
                .foregroundStyle(
                    viewModel.phase == .cleaning
                        ? Color.white.opacity(0.75)
                        : Color.white.opacity(0.98)
                )
                .lineSpacing(3.5)
                .multilineTextAlignment(.leading)
                .shadow(color: Color.black.opacity(0.45), radius: 1.5, x: 0, y: 1)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    @ViewBuilder
    private var transcriptArea: some View {
        let text = displayedTranscript.trimmingCharacters(in: .whitespacesAndNewlines)
        let newlineCount = text.filter { $0 == "\n" }.count
        let needsScroll = text.count > 175 || newlineCount >= 3

        if !needsScroll {
            transcriptTextBody(text)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            ScrollViewReader { proxy in
                ScrollView(.vertical, showsIndicators: false) {
                    VStack(alignment: .leading, spacing: 4) {
                        transcriptTextBody(text)
                        Color.clear
                            .frame(height: 1)
                            .id("transcript-bottom")
                    }
                }
                .frame(height: 98)
                .onChange(of: displayedTranscript) {
                    withAnimation(.easeOut(duration: 0.12)) {
                        proxy.scrollTo("transcript-bottom", anchor: .bottom)
                    }
                }
            }
        }
    }
}

final class GlassOverlayWindowController: NSObject, NSWindowDelegate {
    private let panel: NonActivatingGlassPanel
    private let viewModel: OverlayViewModel
    private let defaultsOriginXKey = "GlassOverlayOriginX"
    private let defaultsOriginYKey = "GlassOverlayOriginY"

    init(viewModel: OverlayViewModel) {
        self.viewModel = viewModel

        let frame = NSRect(x: 0, y: 0, width: 580, height: 248)
        let panel = NonActivatingGlassPanel(
            contentRect: frame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )

        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.level = .statusBar
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        panel.isMovableByWindowBackground = true
        panel.becomesKeyOnlyIfNeeded = true
        panel.hidesOnDeactivate = false

        let hostingView = NSHostingView(rootView: GlassOverlayContentView(viewModel: viewModel))
        hostingView.frame = frame
        panel.contentView = hostingView

        self.panel = panel
        super.init()
        panel.delegate = self
    }

    func show() {
        positionOnActiveScreen()
        panel.alphaValue = 1.0
        panel.orderFrontRegardless()
    }

    func hide() {
        panel.orderOut(nil)
    }

    func resetSavedPosition() {
        UserDefaults.standard.removeObject(forKey: defaultsOriginXKey)
        UserDefaults.standard.removeObject(forKey: defaultsOriginYKey)
        positionOnActiveScreen()
    }

    func windowDidMove(_ notification: Notification) {
        let origin = panel.frame.origin
        UserDefaults.standard.set(Double(origin.x), forKey: defaultsOriginXKey)
        UserDefaults.standard.set(Double(origin.y), forKey: defaultsOriginYKey)
    }

    private func positionOnActiveScreen() {
        let mouseLocation = NSEvent.mouseLocation
        let activeScreen = NSScreen.screens.first(where: { NSMouseInRect(mouseLocation, $0.frame, false) })
            ?? NSScreen.main
            ?? NSScreen.screens.first

        guard let screen = activeScreen else { return }
        let visible = screen.visibleFrame
        let size = panel.frame.size

        if UserDefaults.standard.object(forKey: defaultsOriginXKey) != nil,
           UserDefaults.standard.object(forKey: defaultsOriginYKey) != nil {
            let savedX = CGFloat(UserDefaults.standard.double(forKey: defaultsOriginXKey))
            let savedY = CGFloat(UserDefaults.standard.double(forKey: defaultsOriginYKey))
            let candidate = NSRect(x: savedX, y: savedY, width: size.width, height: size.height)
            if NSScreen.screens.contains(where: { $0.visibleFrame.intersects(candidate) }) {
                panel.setFrameOrigin(candidate.origin)
                return
            }
        }

        let centeredX = visible.midX - (size.width / 2)
        let bottomY = visible.minY + 34
        panel.setFrameOrigin(NSPoint(x: centeredX, y: bottomY))
    }
}
