// The lens: a click-through panel that follows the cursor and shows a magnified
// crop of the captured display, plus the optional color readout.

import AppKit
import CoreImage
import ScreenCaptureKit

struct Options {
    var zoom: CGFloat = 2
    var size: CGFloat = 240
    var shape = "circle"
    var border: CGFloat = 0
    var borderColor = "white"
    var marker = "none"
    var shadow = true
    var smooth = false
    var zoomFile: String?
    var historyFile: String?
    var closeKey = "escape"
    var zoomKeys = "ctrl"
    var copy = false
    var copyKey = "ctrl-opt"
    var colorTemplate = "#{HEX}"
    var readout = false

    init(_ args: [String]) {
        var it = args.makeIterator()
        while let arg = it.next() {
            switch arg {
            case "--zoom": zoom = CGFloat(Double(it.next() ?? "") ?? 2)
            case "--size": size = CGFloat(Double(it.next() ?? "") ?? 240)
            case "--shape": shape = it.next() ?? shape
            case "--border": border = CGFloat(Double(it.next() ?? "") ?? 0)
            case "--border-color": borderColor = it.next() ?? borderColor
            case "--marker": marker = it.next() ?? marker
            case "--no-shadow": shadow = false
            case "--smooth": smooth = true
            case "--zoom-file": zoomFile = it.next()
            case "--history-file": historyFile = it.next()
            case "--close-key": closeKey = it.next() ?? closeKey
            case "--zoom-keys": zoomKeys = it.next() ?? zoomKeys
            case "--copy": copy = true
            case "--copy-key": copyKey = it.next() ?? copyKey
            case "--color-template": colorTemplate = it.next() ?? colorTemplate
            case "--readout": readout = true
            default: break
            }
        }
    }

    var corners: (radius: CGFloat, curve: CALayerCornerCurve) {
        switch shape {
        case "square": return (0, .circular)
        case "rounded": return (18, .circular)
        // Continuous corners at ~22% of the side give Apple's app-icon squircle.
        case "squircle": return (size * 0.225, .continuous)
        default: return (size / 2, .circular)
        }
    }

    var borderCGColor: CGColor {
        switch borderColor {
        case "black": return NSColor(white: 0, alpha: 0.85).cgColor
        case "accent": return NSColor.controlAccentColor.cgColor
        default: return NSColor(white: 1, alpha: 0.85).cgColor
        }
    }

    /// Path for the center marker in a lens of this size, or nil for none.
    var markerPath: CGPath? {
        let c = size / 2
        switch marker {
        case "dot":
            return CGPath(ellipseIn: CGRect(x: c - 3, y: c - 3, width: 6, height: 6), transform: nil)
        case "crosshair":
            // Gap in the middle so the real cursor, drawn on top, doesn't hide the lines.
            let path = CGMutablePath()
            let gap: CGFloat = 6, arm: CGFloat = 14
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] as [(CGFloat, CGFloat)] {
                path.move(to: CGPoint(x: c + dx * gap, y: c + dy * gap))
                path.addLine(to: CGPoint(x: c + dx * (gap + arm), y: c + dy * (gap + arm)))
            }
            return path
        default:
            return nil
        }
    }
}

let zoomSteps: [CGFloat] = [1.5, 2, 3, 4, 6, 8, 12, 16]

extension NSScreen {
    var displayID: CGDirectDisplayID? {
        deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? CGDirectDisplayID
    }
}

/// Receives clicks while the lens isn't click-through.
final class LensView: NSView {
    var onClick: (() -> Void)?
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) { onClick?() }
}

/// Color swatch plus text, centered near the bottom of the lens.
final class ColorPill {
    let layer = CALayer()
    private let swatch = CALayer()
    private let label = CATextLayer()
    private let font = NSFont.monospacedDigitSystemFont(ofSize: 12, weight: .medium)
    private let lensSize: CGFloat

    init(lensSize: CGFloat) {
        self.lensSize = lensSize
        layer.backgroundColor = NSColor(white: 0, alpha: 0.65).cgColor
        layer.cornerRadius = 11
        layer.opacity = 0

        swatch.cornerRadius = 3
        swatch.borderWidth = 1
        swatch.borderColor = NSColor(white: 1, alpha: 0.7).cgColor
        layer.addSublayer(swatch)

        label.font = font
        label.fontSize = 12
        label.foregroundColor = NSColor.white.cgColor
        label.contentsScale = NSScreen.main?.backingScaleFactor ?? 2
        label.truncationMode = .end
        layer.addSublayer(label)
    }

    func show(color: CGColor, text: String) {
        let textWidth = ceil((text as NSString).size(withAttributes: [.font: font]).width)
        let width = min(26 + textWidth + 10, lensSize - 24)

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        layer.frame = CGRect(x: (lensSize - width) / 2, y: lensSize * 0.12, width: width, height: 22)
        swatch.frame = CGRect(x: 8, y: 5, width: 12, height: 12)
        swatch.backgroundColor = color
        label.frame = CGRect(x: 26, y: 3, width: width - 36, height: 16)
        label.string = text
        CATransaction.commit()
    }
}

final class Magnifier: NSObject, SCStreamOutput, SCStreamDelegate {
    private var zoom: CGFloat
    private let options: Options
    private let size: CGFloat
    private let panel: NSPanel
    private let imageLayer = CALayer()
    private let badge = CATextLayer()
    private let pill: ColorPill
    private let ciContext = CIContext(options: [.cacheIntermediates: false])
    private let frameQueue = DispatchQueue(label: "magnifier.frames")

    private var stream: SCStream?
    private var streamDisplayID: CGDirectDisplayID?
    private var streamScreenFrame: CGRect = .zero
    private var streamGeneration = 0

    // Written on frameQueue, read on main.
    private let lock = NSLock()
    private var latestFrame: CIImage?
    private var hasNewFrame = false
    /// Frames from any other stream (one being retired) are dropped.
    private var activeStream: ObjectIdentifier?

    private var lastMouse = NSPoint(x: -1, y: -1)
    private var timer: Timer?
    /// While set, the readout shows "Copied" instead of the color under the cursor.
    private var copiedUntil: Date?
    /// While on, the lens catches clicks and a click copies the color under the cursor.
    private var copyMode: Bool
    private let badgeFont = NSFont.monospacedDigitSystemFont(ofSize: 13, weight: .semibold)

    /// The readout is always shown in copy mode, so it's clear clicks are being caught.
    private var showsReadout: Bool { options.readout || copyMode }

    init(options: Options) {
        self.options = options
        copyMode = options.copy
        zoom = options.zoom
        size = options.size
        pill = ColorPill(lensSize: options.size)
        panel = NSPanel(
            contentRect: NSRect(x: 0, y: 0, width: size, height: size),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        super.init()

        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = options.shadow
        panel.level = .screenSaver
        panel.ignoresMouseEvents = true
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]

        let corners = options.corners
        let view = LensView(frame: NSRect(x: 0, y: 0, width: size, height: size))
        view.wantsLayer = true
        view.onClick = { [weak self] in self?.copyColor() }
        let root = view.layer!

        imageLayer.frame = view.bounds
        imageLayer.cornerRadius = corners.radius
        imageLayer.cornerCurve = corners.curve
        imageLayer.masksToBounds = true
        imageLayer.backgroundColor = NSColor.black.cgColor
        imageLayer.magnificationFilter = options.smooth ? .linear : .nearest
        imageLayer.contentsGravity = .resize
        root.addSublayer(imageLayer)

        if options.border > 0 {
            let border = CALayer()
            border.frame = view.bounds
            border.cornerRadius = corners.radius
            border.cornerCurve = corners.curve
            border.borderWidth = options.border
            border.borderColor = options.borderCGColor
            root.addSublayer(border)
        }

        if let path = options.markerPath {
            // Dark outline under a white stroke so the marker shows on any background.
            for (color, width) in [(NSColor(white: 0, alpha: 0.6), 3.5), (NSColor.white, 1.5)] as [(NSColor, CGFloat)] {
                let layer = CAShapeLayer()
                layer.path = path
                layer.strokeColor = color.cgColor
                layer.lineWidth = width
                layer.lineCap = .round
                layer.fillColor = options.marker == "dot" ? NSColor.white.cgColor : nil
                root.addSublayer(layer)
            }
        }

        badge.fontSize = 13
        badge.font = badgeFont
        badge.alignmentMode = .center
        badge.foregroundColor = NSColor.white.cgColor
        badge.backgroundColor = NSColor(white: 0, alpha: 0.6).cgColor
        badge.cornerRadius = 9
        badge.contentsScale = NSScreen.main?.backingScaleFactor ?? 2
        badge.opacity = 0
        root.addSublayer(badge)

        root.addSublayer(pill.layer)

        panel.contentView = view
    }

    func start() {
        // Transparent until the first frame is drawn, so the lens doesn't flash black.
        // It still counts as on screen, so the capture can find it and leave it out.
        panel.alphaValue = 0
        panel.orderFrontRegardless()

        timer = Timer(timeInterval: 1.0 / 120.0, repeats: true) { [weak self] _ in self?.tick() }
        RunLoop.main.add(timer!, forMode: .common)

        NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main
        ) { [weak self] _ in self?.streamDisplayID = nil }
    }

    func stepZoom(up: Bool) {
        let next = up ? zoomSteps.first { $0 > zoom + 0.01 } : zoomSteps.last { $0 < zoom - 0.01 }
        zoom = next ?? zoom
        if let zoomFile = options.zoomFile {
            try? "\(zoom)".write(toFile: zoomFile, atomically: true, encoding: .utf8)
        }
        lastMouse = NSPoint(x: -1, y: -1) // force redraw
        flashBadge(zoom.truncatingRemainder(dividingBy: 1) == 0 ? "\(Int(zoom))×" : "\(zoom)×")
    }

    func toggleCopy() {
        copyMode.toggle()
        flashBadge(copyMode ? "Copy on" : "Copy off")
        lastMouse = NSPoint(x: -1, y: -1) // refresh the readout
        if !showsReadout {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            pill.layer.opacity = 0
            CATransaction.commit()
        }
    }

    private func copyColor() {
        guard let color = sampleColor(at: NSEvent.mouseLocation) else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(color.formatted(options.colorTemplate), forType: .string)
        if let historyFile = options.historyFile { addToHistory(color, file: historyFile) }
        pill.show(color: color.cgColor, text: "Copied")
        copiedUntil = Date().addingTimeInterval(0.8)
    }

    private func flashBadge(_ text: String) {
        let width = ceil((text as NSString).size(withAttributes: [.font: badgeFont]).width) + 20
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        badge.string = text
        badge.frame = CGRect(x: (size - width) / 2, y: size * 0.88 - 20, width: width, height: 20)
        CATransaction.commit()

        badge.removeAnimation(forKey: "flash")
        let fade = CAKeyframeAnimation(keyPath: "opacity")
        fade.values = [1, 1, 0]
        fade.keyTimes = [0, 0.7, 1]
        fade.duration = 1.2
        badge.add(fade, forKey: "flash")
    }

    private func tick() {
        let mouse = NSEvent.mouseLocation
        guard let screen = NSScreen.screens.first(where: { NSMouseInRect(mouse, $0.frame, false) }) ?? NSScreen.main
        else { return }

        if screen.displayID != streamDisplayID {
            restartStream(on: screen)
        }

        // The cursor is always over the lens, so in copy mode it receives the
        // click instead of the app underneath.
        if panel.ignoresMouseEvents == copyMode {
            panel.ignoresMouseEvents = !copyMode
        }

        let moved = mouse != lastMouse
        if moved {
            lastMouse = mouse
            panel.setFrameOrigin(NSPoint(x: mouse.x - size / 2, y: mouse.y - size / 2))
        }

        lock.lock()
        let frame = latestFrame
        let fresh = hasNewFrame
        hasNewFrame = false
        lock.unlock()

        guard let frame else { return }
        if moved || fresh {
            render(frame, mouse: mouse)
        }

        if showsReadout {
            let copiedExpired = copiedUntil.map { Date() >= $0 } ?? false
            if copiedExpired { copiedUntil = nil }
            if copiedUntil == nil, moved || fresh || copiedExpired, let color = sampleColor(at: mouse) {
                pill.show(color: color.cgColor, text: color.formatted(options.colorTemplate))
                pill.layer.opacity = 1
            }
        }
    }

    /// Pixels per point of the captured frame. CIImage and Cocoa screen coordinates
    /// both have a bottom-left origin, so no flipping is needed.
    private func pixelScale(of frame: CIImage) -> (x: CGFloat, y: CGFloat)? {
        let screenFrame = streamScreenFrame
        guard screenFrame.width > 0 else { return nil }
        return (frame.extent.width / screenFrame.width, frame.extent.height / screenFrame.height)
    }

    private func render(_ frame: CIImage, mouse: NSPoint) {
        guard let scale = pixelScale(of: frame) else { return }
        let span = size / zoom
        let crop = CGRect(
            x: (mouse.x - streamScreenFrame.minX - span / 2) * scale.x,
            y: (mouse.y - streamScreenFrame.minY - span / 2) * scale.y,
            width: span * scale.x,
            height: span * scale.y
        )

        let source = frame.composited(over: CIImage(color: .black))
        guard let image = ciContext.createCGImage(source, from: crop) else { return }

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        imageLayer.contents = image
        CATransaction.commit()
        if panel.alphaValue == 0 { panel.alphaValue = 1 }
    }

    /// Color of the pixel under the cursor tip, which sits just below-right of the mouse location.
    private func sampleColor(at mouse: NSPoint) -> SampledColor? {
        lock.lock()
        let frame = latestFrame
        lock.unlock()
        guard let frame, let scale = pixelScale(of: frame) else { return nil }

        let x = (mouse.x - streamScreenFrame.minX) * scale.x
        let y = (mouse.y - streamScreenFrame.minY) * scale.y
        return ciContext.sampleColor(in: frame, atPixel: CGPoint(x: x, y: y.rounded(.up) - 1))
    }

    private func restartStream(on screen: NSScreen) {
        guard let displayID = screen.displayID else { return }
        streamDisplayID = displayID
        streamScreenFrame = screen.frame
        streamGeneration += 1
        let generation = streamGeneration

        lock.lock()
        latestFrame = nil
        activeStream = nil
        lock.unlock()

        let old = stream
        stream = nil
        let windowID = CGWindowID(panel.windowNumber)

        Task { @MainActor in
            try? await old?.stopCapture()
            do {
                let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
                guard generation == self.streamGeneration,
                      let display = content.displays.first(where: { $0.displayID == displayID })
                else { return }

                // Never capture the loupe itself, otherwise it magnifies its own output.
                let filter: SCContentFilter
                if let me = content.applications.first(where: { $0.processID == getpid() }) {
                    filter = SCContentFilter(display: display, excludingApplications: [me], exceptingWindows: [])
                } else {
                    let own = content.windows.filter { $0.windowID == windowID }
                    filter = SCContentFilter(display: display, excludingWindows: own)
                }

                let config = SCStreamConfiguration()
                config.width = Int(CGFloat(display.width) * screen.backingScaleFactor)
                config.height = Int(CGFloat(display.height) * screen.backingScaleFactor)
                config.minimumFrameInterval = CMTime(value: 1, timescale: 60)
                config.pixelFormat = kCVPixelFormatType_32BGRA
                config.showsCursor = false
                config.queueDepth = 4

                let stream = SCStream(filter: filter, configuration: config, delegate: self)
                try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: self.frameQueue)
                self.lock.lock()
                if generation == self.streamGeneration { self.activeStream = ObjectIdentifier(stream) }
                self.lock.unlock()
                try await stream.startCapture()

                if generation == self.streamGeneration {
                    self.stream = stream
                } else {
                    try? await stream.stopCapture()
                }
            } catch {
                FileHandle.standardError.write("magnifier: capture failed: \(error)\n".data(using: .utf8)!)
                exit(1)
            }
        }
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sampleBuffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .screen,
              sampleBuffer.isValid,
              let attachments = CMSampleBufferGetSampleAttachmentsArray(sampleBuffer, createIfNecessary: false)
                as? [[SCStreamFrameInfo: Any]],
              let rawStatus = attachments.first?[.status] as? Int,
              SCFrameStatus(rawValue: rawStatus) == .complete,
              let pixelBuffer = sampleBuffer.imageBuffer
        else { return }

        let image = CIImage(cvPixelBuffer: pixelBuffer)
        lock.lock()
        defer { lock.unlock() }
        guard activeStream == ObjectIdentifier(stream) else { return }
        latestFrame = image
        hasNewFrame = true
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        FileHandle.standardError.write("magnifier: stream stopped: \(error)\n".data(using: .utf8)!)
        exit(1)
    }
}
