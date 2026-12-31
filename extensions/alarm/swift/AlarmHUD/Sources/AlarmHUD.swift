import AppKit
import AVFoundation
import RaycastSwiftMacros
import SwiftUI

private typealias ViewState = SwiftUI.State<Bool>

private struct Payload: Decodable {
    let snoozeMinutes, secondSnoozeMinutes: Int
    let timeoutSeconds: Double
    let iconPath, soundPath, stateFilePath, sessionId: String
    let targetVolume: Float
    let autoSnoozeCount: Int
    let items: [BatchItem]?
}

private struct Response: Encodable {
    let action: String
    var minutes: Int?
}

@MainActor private final class AlarmModel: ObservableObject {
    @Published var display: Display
    init(_ display: Display) { self.display = display }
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
    @ObservedObject var model: AlarmModel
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
                    Text(verbatim: model.display.badgeText)
                        .font(.system(size: 11, weight: .semibold)).tracking(0.8).foregroundStyle(coral)
                    Text(verbatim: model.display.timeText)
                        .font(.system(size: 34, weight: .bold, design: .rounded)).monospacedDigit()
                        .foregroundStyle(ivory)
                }
            }
            VStack(alignment: .leading, spacing: 8) {
                Text(verbatim: model.display.titleText)
                    .font(.system(size: 17, weight: .semibold)).foregroundStyle(.white).lineLimit(2)
                if !model.display.lines.isEmpty {
                    Text(verbatim: model.display.lines.joined(separator: "\n"))
                        .font(.system(size: 13)).foregroundStyle(ivory.opacity(0.72)).lineLimit(6)
                }
                if !model.display.tags.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(Array(model.display.tags.prefix(4).enumerated()), id: \.offset) { _, tag in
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
                Glass()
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
        .scaleEffect(visible || reduceMotion ? 1 : 0.95)
        .opacity(visible ? 1 : 0)
        .onAppear {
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

private final class Ringtone: NSObject, AVAudioPlayerDelegate {
    private let player: AVAudioPlayer
    private let target: Float
    private let ramp: [Float] = [0.75, 0.9, 1]
    private var round: Int
    private var replay: Timer?

    init(_ payload: Payload) throws {
        player = try AVAudioPlayer(contentsOf: URL(fileURLWithPath: payload.soundPath))
        round = payload.autoSnoozeCount > 0 ? 2 : 0
        target = payload.targetVolume
        super.init()
        player.delegate = self
    }

    func play() {
        player.currentTime = 0
        player.volume = target * ramp[round]
        player.play()
        round = min(round + 1, ramp.count - 1)
    }

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        replay = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: false) { [weak self] _ in
            self?.play()
        }
    }

    func stop() {
        player.delegate = nil
        replay?.invalidate()
        player.stop()
    }
}

@raycast func showAlarmHUD(payloadJson: String) -> String {
    // The synchronous Raycast proxy runs on the main thread of its own executable.
    MainActor.assumeIsolated {
        do {
            let data = Data(payloadJson.utf8)
            let payload = try JSONDecoder().decode(Payload.self, from: data)
            let display = try JSONDecoder().decode(Display.self, from: data)
            let response = present(payload, display)
            return String(decoding: try JSONEncoder().encode(response), as: UTF8.self)
        } catch {
            return #"{"action":"error"}"#
        }
    }
}

@MainActor private func present(_ payload: Payload, _ display: Display) -> Response {
    let app = NSApplication.shared
    app.setActivationPolicy(.prohibited)
    let panel = AlarmPanel(
        contentRect: .zero,
        styleMask: [.borderless, .nonactivatingPanel],
        backing: .buffered, defer: false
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

    let audio = try? Ringtone(payload)
    var result: Response?
    func finish(_ response: Response) {
        guard result == nil else { return }
        result = response
        audio?.stop()
        panel.orderOut(nil)
        app.stop(nil)
        // A timer can stop the application while AppKit is waiting for its next event.
        if let wake = NSEvent.otherEvent(with: .applicationDefined, location: .zero, modifierFlags: [],
                                        timestamp: 0, windowNumber: 0, context: nil,
                                        subtype: 0, data1: 0, data2: 0) {
            app.postEvent(wake, atStart: true)
        }
    }
    let model = AlarmModel(display)
    let icon = NSImage(contentsOfFile: payload.iconPath) ?? NSImage(named: NSImage.applicationIconName)!
    let host = FirstClickHostingView(rootView: Card(payload: payload, icon: icon, model: model, finish: finish))
    let screen = NSScreen.screens.first { $0.frame.contains(NSEvent.mouseLocation) } ?? NSScreen.main
    guard let area = screen?.visibleFrame else { return Response(action: "error") }
    func resize() {
        let size = host.fittingSize
        panel.setFrame(NSRect(x: area.midX - size.width / 2,
                              y: max(area.minY, area.maxY - area.height * 0.16 - size.height),
                              width: size.width, height: size.height), display: true)
    }
    resize()
    panel.contentView = host
    app.finishLaunching()
    panel.orderFrontRegardless()
    audio?.play()

    let stateURL = URL(fileURLWithPath: payload.stateFilePath)
    let poll = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { _ in
        MainActor.assumeIsolated {
            guard let data = try? Data(contentsOf: stateURL),
                  let state = try? JSONDecoder().decode(AlarmState.self, from: data) else { return }
            let active = state.activeIDs(in: payload.sessionId)
            guard !active.isEmpty else { return finish(Response(action: "external")) }
            if let next = BatchItem.display(for: payload.items ?? [], active: active), next != model.display {
                model.display = next
                DispatchQueue.main.async { resize() }
            }
        }
    }
    let timeout = Timer.scheduledTimer(withTimeInterval: payload.timeoutSeconds, repeats: false) { _ in
        MainActor.assumeIsolated { finish(Response(action: "timeout")) }
    }
    app.run()
    poll.invalidate()
    timeout.invalidate()
    panel.contentView = nil
    return result ?? Response(action: "error")
}
