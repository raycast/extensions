import AppKit
import SwiftUI
// Select the property wrapper on SDKs that also declare a State macro.
private typealias ViewState = SwiftUI.State<Bool>

private struct Payload: Decodable {
    let timeText, titleText, badgeText: String
    let tags, lines: [String]
    let snoozeMinutes, secondSnoozeMinutes: Int
    let timeoutSeconds: Double
    let iconPath: String
}

private struct Response: Encodable {
    let action: String
    var minutes: Int?
}

private let coral = Color(red: 1, green: 122/255, blue: 69/255)
private let ivory = Color(red: 246/255, green: 241/255, blue: 231/255)

private struct Glass: NSViewRepresentable {
    func makeNSView(context: Context) -> NSVisualEffectView {
        let glass = NSVisualEffectView()
        glass.material = .hudWindow
        glass.blendingMode = .behindWindow
        glass.state = .active
        glass.appearance = NSAppearance(named: .darkAqua)
        return glass
    }
    func updateNSView(_ view: NSVisualEffectView, context: Context) {}
}

private final class FirstClickHostingView<Content: View>: NSHostingView<Content> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

private struct Pill: ButtonStyle {
    let primary: Bool
    @ViewState private var hovering = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: primary ? 14.5 : 13.5, weight: primary ? .bold : .semibold))
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity)
            .frame(height: primary ? 44 : 38)
            .background(primary ? coral : Color.white.opacity(0.11), in: Capsule())
            .overlay(Capsule().fill(.white.opacity(hovering ? (primary ? 0.14 : 0.08) : 0)))
            .contentShape(Capsule())
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .onHover { hovering = $0 }
            .animation(.easeOut(duration: 0.12), value: hovering)
    }
}

private struct Card: View {
    let payload: Payload
    let icon: NSImage
    let preview: Bool
    let finish: (Response) -> Void
    @ViewState private var pulse = false
    @ViewState private var elapsed = false
    @ViewState private var visible = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private func control(_ title: String, _ response: Response, primary: Bool = false) -> some View {
        Button { finish(response) } label: {
            Text(verbatim: title)
        }.buttonStyle(Pill(primary: primary))
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 24, style: .continuous)
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 14) {
                Image(nsImage: icon).resizable().frame(width: 48, height: 48)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .padding(4)
                    .overlay(RoundedRectangle(cornerRadius: 15, style: .continuous)
                        .stroke(coral.opacity(pulse ? 0.18 : 0.85), lineWidth: 1.5)
                        .scaleEffect(pulse ? 1.12 : 1))
                    .shadow(color: coral.opacity(0.22), radius: 10)
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: payload.badgeText)
                        .font(.system(size: 11, weight: .semibold)).tracking(0.8).foregroundStyle(coral)
                    Text(verbatim: payload.timeText)
                        .font(.system(size: 34, weight: .bold, design: .rounded)).monospacedDigit()
                        .foregroundStyle(ivory)
                }
            }
            VStack(alignment: .leading, spacing: 8) {
                Text(verbatim: payload.titleText)
                    .font(.system(size: 17, weight: .semibold)).foregroundStyle(.white).lineLimit(2)
                if !payload.lines.isEmpty {
                    Text(verbatim: payload.lines.joined(separator: "\n"))
                        .font(.system(size: 13)).foregroundStyle(ivory.opacity(0.72)).lineLimit(6)
                }
                if !payload.tags.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(Array(payload.tags.prefix(4).enumerated()), id: \.offset) { _, tag in
                            Text(verbatim: tag).lineLimit(1)
                                .font(.system(size: 11.5, weight: .medium)).foregroundStyle(ivory.opacity(0.80))
                                .padding(.horizontal, 9).padding(.vertical, 4)
                                .background(.white.opacity(0.09), in: Capsule())
                        }
                    }
                }
            }
            VStack(spacing: 9) {
                control("Snooze \(payload.snoozeMinutes) min",
                        Response(action: "snooze", minutes: payload.snoozeMinutes), primary: true)
                HStack(spacing: 9) {
                    control("+\(payload.secondSnoozeMinutes) min",
                            Response(action: "snooze", minutes: payload.secondSnoozeMinutes))
                    control("Dismiss", Response(action: "dismiss"))
                }
            }
        }
        .padding(22)
        .padding(.bottom, 6)
        .frame(width: 360, alignment: .leading)
        .background {
            ZStack {
                if preview { Color.black } else { Glass() }
                LinearGradient(colors: [
                    Color(red: 27/255, green: 30/255, blue: 59/255).opacity(0.88),
                    Color(red: 17/255, green: 19/255, blue: 38/255).opacity(0.94)
                ], startPoint: .topLeading, endPoint: .bottomTrailing)
            }
        }
        .overlay(alignment: .bottom) {
            ZStack(alignment: .leading) {
                Capsule().fill(.white.opacity(0.08)).frame(height: 3)
                Capsule().fill(coral.opacity(0.85)).frame(height: 3)
                    .scaleEffect(x: elapsed ? 0 : 1, y: 1, anchor: .leading)
            }
            .padding(.horizontal, 22)
            .padding(.bottom, 9)
        }
        .clipShape(shape)
        .overlay(shape.strokeBorder(.white.opacity(0.14), lineWidth: 1))
        .scaleEffect(preview || visible || reduceMotion ? 1 : 0.95)
        .opacity(preview || visible ? 1 : 0)
        .onAppear {
            guard !preview else { return }
            withAnimation(.spring(response: 0.28, dampingFraction: 0.86)) { visible = true }
            if !reduceMotion {
                withAnimation(.easeInOut(duration: 1.15).repeatForever()) { pulse = true }
            }
            withAnimation(.linear(duration: payload.timeoutSeconds)) { elapsed = true }
        }
    }
}

private final class AlarmPanel: NSPanel {
    // Non-activating floating HUD: never steals keyboard focus from the user's typing
    // and never dismisses on outside clicks or Space/Return/Esc keystrokes.
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

@main
private enum AlarmAlert {
    @MainActor static func main() throws {
        let args = CommandLine.arguments
        func path(_ flag: String) -> URL? {
            guard let i = args.firstIndex(of: flag), i+1 < args.count else { return nil }
            return URL(fileURLWithPath: args[i+1])
        }
        let data = try path("--payload").map { try Data(contentsOf: $0) } ??
            FileHandle.standardInput.readDataToEndOfFile()
        let p = try JSONDecoder().decode(Payload.self, from: data)
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        let icon = NSImage(contentsOfFile: p.iconPath) ?? NSImage(systemSymbolName: "alarm.fill", accessibilityDescription: nil)!
        if let output = path("--screenshot") {
            let renderer = ImageRenderer(content: Card(payload: p, icon: icon, preview: true) { _ in })
            renderer.scale = 2
            guard let image = renderer.cgImage,
                  let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
            else { exit(1) }
            try png.write(to: output)
            return
        }

        let panel = AlarmPanel(
            contentRect: .zero,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.isFloatingPanel = true
        panel.level = .statusBar
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.becomesKeyOnlyIfNeeded = true
        panel.appearance = NSAppearance(named: .darkAqua)

        var finished = false
        func finish(_ response: Response) {
            guard !finished else { return }
            finished = true
            panel.orderOut(nil)
            if let data = try? JSONEncoder().encode(response) {
                FileHandle.standardOutput.write(data + Data([10]))
            }
            exit(0)
        }

        let host = FirstClickHostingView(rootView: Card(payload: p, icon: icon, preview: false, finish: finish))
        let size = host.fittingSize
        let screen = NSScreen.screens.first { $0.frame.contains(NSEvent.mouseLocation) } ?? NSScreen.main!
        let area = screen.visibleFrame
        panel.setFrame(
            NSRect(
                x: area.midX - size.width/2,
                y: max(area.minY, area.maxY - area.height * 0.16 - size.height),
                width: size.width,
                height: size.height
            ),
            display: false
        )
        panel.contentView = host

        let signals = [SIGINT, SIGTERM].map { sig in
            signal(sig, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: sig, queue: .main)
            source.setEventHandler { panel.orderOut(nil); exit(0) }
            source.resume()
            return source
        }
        app.finishLaunching()
        panel.orderFrontRegardless()
        DispatchQueue.main.asyncAfter(deadline: .now() + p.timeoutSeconds) {
            finish(Response(action: "timeout"))
        }
        withExtendedLifetime(signals) { app.run() }
    }
}
