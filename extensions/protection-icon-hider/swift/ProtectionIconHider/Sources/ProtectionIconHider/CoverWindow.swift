// Adapted from Protectionless by Stephen Robles (MIT License): https://github.com/stephenrobles/Protectionless

import AppKit
import ObjectiveC

/// A window that makes the icon's spot look like empty menu bar.
///
/// The menu bar is see-through, so no fixed colour matches every wallpaper. Instead, the window server takes a patch
/// of the real bar beside the icon and repeats it across, every other copy mirrored so the edges meet. The app never
/// receives those pixels, so this needs no Screen Recording access.
final class CoverWindow: NSWindow {
    /// Whether to move the items before the plain symbol over it, so that no gap is left where it was.
    static var closesGap = true

    private var icon: IconFinder.Icon?
    private var closedGap = false
    /// While the gap is closed: clicks from here rightwards go to the item `gapWidth` points to their left.
    private var shiftedFrom: CGFloat = .infinity
    private var gapWidth: CGFloat = 0
    /// Takes the clicks on the hidden spot. The cover itself can reach over other items, so it lets clicks through.
    private let blocker = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)

    init() {
        super.init(contentRect: .zero, styleMask: .borderless, backing: .buffered, defer: false)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        isReleasedWhenClosed = false
        animationBehavior = .none
        // Mission Control puts the menu bar items away. A transient window goes with them.
        collectionBehavior = [.canJoinAllSpaces, .transient, .ignoresCycle, .fullScreenAuxiliary]
        setAccessibilityElement(false)
        ignoresMouseEvents = true
        blocker.isOpaque = false
        blocker.backgroundColor = .clear
        blocker.ignoresMouseEvents = false // Set outright, this also catches clicks where a window is clear.
        blocker.hasShadow = false
        blocker.isReleasedWhenClosed = false
        blocker.animationBehavior = .none
        blocker.hidesOnDeactivate = false
        blocker.collectionBehavior = collectionBehavior
        blocker.setAccessibilityElement(false)
        let forwarder = ClickForwarder()
        forwarder.onClick = { [weak self] point, secondary in self?.forward(point, secondary: secondary) }
        blocker.contentView = forwarder
        let view = NSView()
        view.wantsLayer = true
        contentView = view
    }

    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    // Without this, AppKit pushes windows down out of the menu bar.
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }

    func cover(_ icon: IconFinder.Icon) {
        if icon != self.icon || closedGap != Self.closesGap {
            self.icon = icon
            level = NSWindow.Level(max(icon.level + 1, Int(CGWindowLevelForKey(.assistiveTechHighWindow))))
            blocker.level = level
            rebuild(icon)
        }
        if !isVisible {
            orderFrontRegardless()
            blocker.orderFrontRegardless()
        }
    }

    /// A click on a moved item: press the real one, which is where it was before being moved.
    private func forward(_ point: CGPoint, secondary: Bool) {
        guard point.x >= shiftedFrom else { return }
        let target = CGPoint(x: point.x - gapWidth, y: point.y)
        DispatchQueue.global(qos: .userInteractive).async { IconFinder.press(at: target, secondary: secondary) }
    }

    func remove() {
        orderOut(nil)
        blocker.orderOut(nil)
        icon = nil
    }

    /// Draws everything again at the next `cover(_:)`.
    func reset() { remove() }

    // MARK: - Drawing

    private func rebuild(_ icon: IconFinder.Icon) {
        guard let primary = NSScreen.screens.first, let root = contentView?.layer else { return }
        closedGap = Self.closesGap
        shiftedFrom = .infinity
        if icon.form == .symbol, Self.closesGap, let slot = icon.slot, let start = icon.rowStart, closeGap(icon, slot: slot, rowStart: start) {
            return
        }
        // What to hide, and how much of the bar on each side of it to copy.
        var hidden = icon.frame, before: CGFloat, after: CGFloat = 0
        switch icon.form {
        case .pill:
            hidden = hidden.insetBy(dx: -1, dy: -1)
            before = min(26, max(4, icon.spaceBefore - 3))
            after = min(26, max(0, icon.spaceAfter - 3))
        case .symbol:
            // The glyph nearly fills its item, whose margins are only a few points wide. Hide all but the outer 2
            // points, and copy the bar from those and from the gaps between this item and its neighbours.
            let margin: CGFloat = 2
            before = min(12, margin + icon.spaceBefore)
            after = min(12, margin + icon.spaceAfter)
            hidden = hidden.insetBy(dx: margin, dy: 0)
        case .island:
            return
        }
        var window = CGRect(x: hidden.minX - before, y: hidden.minY, width: before + hidden.width + after, height: hidden.height)
        // Best of all is one unbroken stretch of empty bar, as wide as the spot, from before all the items.
        var stretch: CGRect?
        if icon.form == .pill, let start = icon.itemsStart {
            let source = CGRect(x: start - 4 - hidden.width, y: hidden.minY, width: hidden.width, height: hidden.height)
            if source.maxX <= hidden.minX, source.minX > (Self.screen(containing: CGPoint(x: hidden.midX, y: hidden.midY))?.frame.minX ?? 0) + 200 {
                stretch = source
                window = window.union(source)
            }
        }
        let spotX = hidden.minX - window.minX
        func cocoa(_ r: CGRect) -> NSRect { NSRect(x: r.minX, y: primary.frame.height - r.maxY, width: r.width, height: r.height) }
        blocker.setFrame(cocoa(hidden), display: true)
        setFrame(cocoa(window), display: false)

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        root.sublayers?.forEach { $0.removeFromSuperlayer() }
        contentView?.subviews.forEach { $0.removeFromSuperview() }
        let size = window.size
        let spot = CGRect(x: spotX, y: 0, width: hidden.width, height: size.height)
        if let wide = redrawAll(size) { root.addSublayer(wide) }

        if let copy = tiles(of: CGRect(x: spotX - before, y: 0, width: before, height: size.height), over: spot, rightward: true) {
            // Copy the bar from the left, and fade into a copy from the right near the end so both edges meet it.
            if after >= 2, let end = tiles(of: CGRect(x: spot.maxX, y: 0, width: after, height: size.height), over: spot, rightward: false) {
                root.addSublayer(end)
                let fade = CAGradientLayer()
                fade.frame = copy.bounds
                fade.startPoint = CGPoint(x: 0, y: 0.5)
                fade.endPoint = CGPoint(x: 1, y: 0.5)
                fade.colors = [CGColor(gray: 0, alpha: 1), CGColor(gray: 0, alpha: 1), CGColor(gray: 0, alpha: 0)]
                fade.locations = [0, 0.5, 1]
                copy.mask = fade
            }
            root.addSublayer(copy)
            if let stretch, let whole = moved(CGRect(x: stretch.minX - window.minX, y: 0, width: stretch.width, height: size.height), to: spot) {
                root.addSublayer(whole)
            }
        } else {
            blur(spot)
        }
    }

    /// Shows the row of items before the plain symbol moved right by the symbol's width, over it, and empty bar where
    /// the row started, so the menu bar looks as if the symbol had never been there.
    private func closeGap(_ icon: IconFinder.Icon, slot: CGRect, rowStart: CGFloat) -> Bool {
        guard let primary = NSScreen.screens.first, let root = contentView?.layer else { return false }
        let screen = Self.screen(containing: CGPoint(x: slot.midX, y: slot.midY))
        let pad: CGFloat = 4
        var rowStart = rowStart
        // A Live Activity next to the camera housing has a slot that reaches into it, where nothing is drawn: start the
        // row where the bar does, so the empty bar copied into its start is right of the housing.
        if let housing = screen?.auxiliaryTopRightArea, rowStart - pad < housing.minX + 1 {
            rowStart = housing.minX + 1 + pad
        }
        // The empty bar copied into the start of the row has to be on screen, and the row can't be empty.
        guard rowStart - pad >= (screen?.frame.minX ?? 0), rowStart < slot.minX - 1 else { return false }
        let width = slot.width
        let area = CGRect(x: rowStart - pad, y: slot.minY, width: slot.maxX - rowStart + pad, height: slot.height)
        func cocoa(_ r: CGRect) -> NSRect { NSRect(x: r.minX, y: primary.frame.height - r.maxY, width: r.width, height: r.height) }
        setFrame(cocoa(area), display: false)
        let clickable = CGRect(x: rowStart, y: slot.minY, width: slot.maxX - rowStart, height: slot.height)

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        root.sublayers?.forEach { $0.removeFromSuperlayer() }
        contentView?.subviews.forEach { $0.removeFromSuperview() }
        let size = area.size
        if let wide = redrawAll(size) { root.addSublayer(wide) }
        // The row, live, drawn once where it is and once moved over the symbol.
        let row = CGRect(x: pad, y: 0, width: slot.minX - rowStart, height: size.height)
        guard let sample = Self.backdrop(row) else { return false }
        let pair = CAReplicatorLayer()
        pair.frame = CGRect(origin: .zero, size: size)
        pair.instanceCount = 2
        pair.instanceTransform = CATransform3DMakeTranslation(width, 0, 0)
        pair.addSublayer(sample)
        root.addSublayer(pair)
        // Where the row started: copies of the empty bar right before it.
        let opening = CGRect(x: pad, y: 0, width: width, height: size.height)
        guard let filler = tiles(of: CGRect(x: 0, y: 0, width: pad, height: size.height), over: opening, rightward: true) else { return false }
        root.addSublayer(filler)
        // Only now that the moved row is drawn do clicks need to go to where its items really are.
        blocker.setFrame(cocoa(clickable), display: true)
        shiftedFrom = rowStart + width
        gapWidth = width
        return true
    }

    /// The screen showing `point`, given in global coordinates with a top-left origin. Checking only X would pick the
    /// wrong one when displays are stacked.
    private static func screen(containing point: CGPoint) -> NSScreen? {
        guard let primary = NSScreen.screens.first else { return nil }
        return NSScreen.screens.first { screen in
            let frame = screen.frame
            return CGRect(x: frame.minX, y: primary.frame.height - frame.maxY, width: frame.width, height: frame.height).contains(point)
        }
    }

    /// Fills `spot` with copies of `patch`, which touches it on the left (`rightward`) or on the right.
    private func tiles(of patch: CGRect, over spot: CGRect, rightward: Bool) -> CALayer? {
        guard let sample = Self.backdrop(CGRect(x: rightward ? 0 : patch.width, y: 0, width: patch.width, height: patch.height)) else { return nil }
        // Two patches side by side, the second a mirror image: a replicator's transform is about its own center.
        let pair = CAReplicatorLayer()
        pair.frame = CGRect(x: rightward ? patch.minX : patch.minX - patch.width, y: 0, width: 2 * patch.width, height: patch.height)
        pair.instanceCount = 2
        pair.instanceTransform = CATransform3DMakeScale(-1, 1, 1)
        pair.addSublayer(sample)

        let area = spot.union(patch)
        let row = CAReplicatorLayer()
        row.frame = CGRect(origin: .zero, size: area.size)
        row.instanceCount = Int((area.width / pair.frame.width).rounded(.up))
        row.instanceTransform = CATransform3DMakeTranslation((rightward ? 1 : -1) * pair.frame.width, 0, 0)
        pair.frame.origin.x -= area.minX
        row.addSublayer(pair)

        let clip = CALayer()
        clip.frame = area
        clip.masksToBounds = true
        clip.addSublayer(row)
        return clip
    }

    /// When only the icon changes, the window server redraws just that area. The patches being copied are then not part
    /// of the drawing, and the copies show what is under them instead: the icon. Blurring needs the surroundings, so a
    /// blurred layer in the same group, too faint to see, makes every redraw take in the whole window.
    ///
    /// This only shows on the live display. Screenshots redraw everything, so test it with a screen recording.
    private func redrawAll(_ size: CGSize) -> CALayer? {
        guard let layer = Self.backdrop(CGRect(origin: .zero, size: size)),
              let type = NSClassFromString("CAFilter") as? NSObject.Type else { return nil }
        let make = NSSelectorFromString("filterWithType:")
        guard type.responds(to: make), let blur = type.perform(make, with: "gaussianBlur")?.takeUnretainedValue() as? NSObject else { return nil }
        blur.setValue(max(25, size.width / 2), forKey: "inputRadius")
        layer.filters = [blur]
        layer.opacity = 0.004
        return layer
    }

    /// Shows what is behind `source` over `spot`, fading out at both ends into the copies of the bar right beside it.
    private func moved(_ source: CGRect, to spot: CGRect) -> CALayer? {
        guard let sample = Self.backdrop(source) else { return nil }
        // The first instance draws the source over itself. It has to be inside the mask for the second one to work.
        let all = CGRect(x: 0, y: 0, width: spot.maxX, height: spot.height)
        let pair = CAReplicatorLayer()
        pair.frame = all
        pair.instanceCount = 2
        pair.instanceTransform = CATransform3DMakeTranslation(spot.minX - source.minX, 0, 0)
        pair.addSublayer(sample)
        let fade = CAGradientLayer()
        fade.frame = all
        fade.startPoint = CGPoint(x: 0, y: 0.5)
        fade.endPoint = CGPoint(x: 1, y: 0.5)
        fade.colors = [1, 1, 0, 0, 1, 1, 0].map { CGColor(gray: 0, alpha: $0) }
        fade.locations = [0, source.maxX, source.maxX, spot.minX, spot.minX + 8, spot.maxX - 8, spot.maxX].map { NSNumber(value: $0 / all.width) }
        pair.mask = fade
        return pair
    }

    /// For a later macOS without the layer below: blur the spot instead. Less tidy, but still hidden.
    private func blur(_ spot: CGRect) {
        let view = NSVisualEffectView(frame: spot)
        view.material = .menu
        view.blendingMode = .behindWindow
        view.state = .active
        contentView?.addSubview(view)
    }

    /// The layer behind NSVisualEffectView's behind-window blending, without its blur and tint. It is not public
    /// API, so everything is checked before use.
    private static func backdrop(_ frame: CGRect) -> CALayer? {
        guard let type = NSClassFromString("CABackdropLayer") as? CALayer.Type else { return nil }
        let names = ["windowServerAware", "groupName", "scale"]
        guard names.allSatisfy({ class_getProperty(type, $0) != nil }) else { return nil }
        let layer = type.init()
        layer.frame = frame
        layer.setValue(true, forKey: "windowServerAware")
        layer.setValue("NSCGSWindowBehindWindowCaptureBackdropGroup", forKey: "groupName")
        layer.setValue(1, forKey: "scale")
        return layer
    }
}

/// Takes clicks on the cover and hands them on, in global coordinates with a top-left origin.
private final class ClickForwarder: NSView {
    var onClick: ((CGPoint, Bool) -> Void)?

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) { send(secondary: event.modifierFlags.contains(.control)) }
    override func rightMouseDown(with event: NSEvent) { send(secondary: true) }

    private func send(secondary: Bool) {
        guard let primary = NSScreen.screens.first else { return }
        let location = NSEvent.mouseLocation
        onClick?(CGPoint(x: location.x, y: primary.frame.height - location.y), secondary)
    }
}
