// Adapted from Protectionless by Stephen Robles (MIT License): https://github.com/stephenrobles/Protectionless

import AppKit
import ApplicationServices

/// Keeps a cover over the System & App Protection Override icon whenever it is in the menu bar.
@MainActor
final class Hider {
    /// `island`: the icon is around the camera, where nothing can cover it.
    enum Status: String, Codable { case needsAccess, waiting, hiding, island }

    private(set) var status = Status.waiting {
        didSet { if status != oldValue { onChange?(status) } }
    }
    var onChange: ((Status) -> Void)?
    /// Whether `status` comes from a first look at the menu bar, rather than being the starting value.
    private(set) var hasAnswered = false

    private var covers: [CoverWindow] = []
    private var timer: Timer?
    private var lastAnswer = Date.distantPast
    private var lastFrames: [CGRect] = []
    private var follower: Timer?
    private var followUntil = Date.distantPast
    private var observers: [NSObjectProtocol] = []

    func start() {
        // macOS sends no notice when menu bar items move, so look for them a few times a second.
        let timer = Timer(timeInterval: 0.2, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.update() }
        }
        timer.tolerance = 0.05
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
        // A cover can be left blank or on another Space by these, so draw it again.
        let workspace = NSWorkspace.shared.notificationCenter
        observers = [NSWorkspace.didWakeNotification, NSWorkspace.screensDidWakeNotification, NSWorkspace.activeSpaceDidChangeNotification]
            .map { redraw(on: $0, from: workspace) }
            + [redraw(on: NSApplication.didChangeScreenParametersNotification, from: .default)]
        update()
    }

    private func redraw(on name: Notification.Name, from center: NotificationCenter) -> NSObjectProtocol {
        center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.covers.forEach { $0.reset() }
                self?.update()
            }
        }
    }

    private func follow() {
        followUntil = .now + 1
        guard follower == nil else { return }
        let timer = Timer(timeInterval: 1 / 30, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                if Date.now > self.followUntil {
                    self.follower?.invalidate()
                    self.follower = nil
                } else {
                    self.update()
                }
            }
        }
        RunLoop.main.add(timer, forMode: .common)
        follower = timer
    }

    private func update() {
        // A pretend icon needs no access, so the cover can be tested anywhere.
        let trusted = AXIsProcessTrusted() || IconFinder.debugRect("PROTECTION_ICON_HIDER_DEBUG_PILL") != nil
        var items: [IconFinder.Icon] = []
        if trusted {
            if let found = IconFinder.icons() {
                items = found
                lastAnswer = .now
            } else if Date.now.timeIntervalSince(lastAnswer) < 5 {
                return // A busy Mac can be slow to answer. Leave the covers where they are.
            }
        }
        let isInIsland = items.contains { $0.form == .island }
        items.removeAll { $0.form == .island }
        while covers.count < items.count { covers.append(CoverWindow()) }
        for (cover, item) in zip(covers, items) { cover.cover(item) }
        for cover in covers.dropFirst(items.count) where cover.isVisible { cover.remove() }

        // Items slide when the menu bar makes room, so keep up with them until they settle.
        let frames = items.map(\.frame)
        if frames != lastFrames {
            lastFrames = frames
            follow()
        }

        status = !trusted ? .needsAccess : isInIsland ? .island : items.isEmpty ? .waiting : .hiding
        if !hasAnswered {
            hasAnswered = true
            onChange?(status)
        }
    }
}
