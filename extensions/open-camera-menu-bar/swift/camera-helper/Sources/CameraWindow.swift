import AppKit
import AVFoundation

/// Floating panel that can take keyboard focus without a Dock icon.
final class CameraPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

/// Hosts the video preview and the grid, and handles keys and the context menu.
final class CameraView: NSView {
    let previewLayer = AVCaptureVideoPreviewLayer()
    let gridLayer = GridLayer()
    weak var controller: CameraWindowController?

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.backgroundColor = NSColor.black.cgColor
        previewLayer.videoGravity = .resizeAspectFill
        layer?.addSublayer(previewLayer)
        layer?.addSublayer(gridLayer)
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
        setAccessibilityLabel("Camera preview")
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    override var acceptsFirstResponder: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        previewLayer.frame = bounds
        gridLayer.frame = bounds
        gridLayer.contentsScale = window?.backingScaleFactor ?? 2
        CATransaction.commit()
    }

    override func keyDown(with event: NSEvent) {
        guard let controller else { return super.keyDown(with: event) }
        let modifiers = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
        if event.keyCode == 53 { // Esc
            window?.performClose(nil)
            return
        }
        let key = event.charactersIgnoringModifiers?.lowercased()
        if modifiers == .command, key == "w" || key == "q" {
            window?.performClose(nil)
            return
        }
        guard modifiers.isDisjoint(with: [.command, .control, .option]) else {
            return super.keyDown(with: event)
        }
        switch key {
        case "v": controller.toggleVertical()
        case "h": controller.toggleHorizontal()
        case "m": controller.toggleMirror()
        default: super.keyDown(with: event)
        }
    }

    override func menu(for event: NSEvent) -> NSMenu? {
        controller?.makeContextMenu()
    }
}

final class CameraWindowController: NSObject, NSWindowDelegate {
    private var config: Config
    private let panel: CameraPanel
    private let cameraView = CameraView(frame: NSRect(x: 0, y: 0, width: 640, height: 360))
    private let session = AVCaptureSession()
    private let sessionQueue = DispatchQueue(label: "open-camera-helper.session")
    private var currentDeviceID: String?
    private var messageView: NSView?

    init(config: Config) {
        self.config = config
        panel = CameraPanel(
            contentRect: NSRect(x: 0, y: 0, width: 640, height: 360),
            styleMask: [.titled, .closable, .resizable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        super.init()

        panel.title = "Camera"
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.fullScreenAuxiliary, .moveToActiveSpace]
        panel.contentAspectRatio = NSSize(width: 16, height: 9)
        panel.contentMinSize = NSSize(width: 320, height: 180)
        panel.delegate = self

        cameraView.controller = self
        cameraView.previewLayer.session = session
        cameraView.gridLayer.showsVertical = config.vertical
        cameraView.gridLayer.showsHorizontal = config.horizontal
        panel.contentView = cameraView

        panel.center()
        panel.setFrameAutosaveName("OpenCameraHelperWindow")
    }

    // MARK: Window

    func show() {
        bringToFront()
        requestAccessAndStart()
    }

    func bringToFront() {
        NSApp.activate(ignoringOtherApps: true)
        if panel.isMiniaturized { panel.deminiaturize(nil) }
        panel.makeKeyAndOrderFront(nil)
        panel.makeFirstResponder(cameraView)
    }

    func stop() {
        sessionQueue.sync {
            if session.isRunning { session.stopRunning() }
        }
    }

    func windowWillClose(_ notification: Notification) {
        stop()
    }

    // MARK: Toggles

    func toggleVertical() {
        config.vertical.toggle()
        cameraView.gridLayer.showsVertical = config.vertical
    }

    func toggleHorizontal() {
        config.horizontal.toggle()
        cameraView.gridLayer.showsHorizontal = config.horizontal
    }

    func toggleMirror() {
        config.mirror.toggle()
        applyMirror()
    }

    private func applyMirror() {
        guard let connection = cameraView.previewLayer.connection, connection.isVideoMirroringSupported else { return }
        connection.automaticallyAdjustsVideoMirroring = false
        connection.isVideoMirrored = config.mirror
    }

    // MARK: Context menu

    func makeContextMenu() -> NSMenu {
        let menu = NSMenu()
        menu.autoenablesItems = false

        func add(_ title: String, _ action: Selector, key: String, on: Bool) {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
            item.keyEquivalentModifierMask = []
            item.target = self
            item.state = on ? .on : .off
            menu.addItem(item)
        }
        add("Vertical Grid Lines", #selector(menuToggleVertical), key: "v", on: config.vertical)
        add("Horizontal Grid Lines", #selector(menuToggleHorizontal), key: "h", on: config.horizontal)
        add("Mirror Video", #selector(menuToggleMirror), key: "m", on: config.mirror)

        let devices = Self.availableDevices()
        if !devices.isEmpty {
            menu.addItem(.separator())
            let header = NSMenuItem(title: "Camera", action: nil, keyEquivalent: "")
            header.isEnabled = false
            menu.addItem(header)
            for device in devices {
                let item = NSMenuItem(title: device.localizedName, action: #selector(menuSelectDevice(_:)), keyEquivalent: "")
                item.target = self
                item.representedObject = device.uniqueID
                item.state = device.uniqueID == currentDeviceID ? .on : .off
                item.indentationLevel = 1
                menu.addItem(item)
            }
        }

        menu.addItem(.separator())
        let close = NSMenuItem(title: "Close", action: #selector(menuClose), keyEquivalent: "w")
        close.target = self
        menu.addItem(close)
        return menu
    }

    @objc private func menuToggleVertical() { toggleVertical() }
    @objc private func menuToggleHorizontal() { toggleHorizontal() }
    @objc private func menuToggleMirror() { toggleMirror() }
    @objc private func menuClose() { panel.performClose(nil) }

    @objc private func menuSelectDevice(_ sender: NSMenuItem) {
        guard let id = sender.representedObject as? String, let device = AVCaptureDevice(uniqueID: id) else { return }
        UserDefaults.standard.set(id, forKey: "cameraID")
        startSession(with: device)
    }

    // MARK: Capture

    private static func availableDevices() -> [AVCaptureDevice] {
        var types: [AVCaptureDevice.DeviceType] = [.builtInWideAngleCamera]
        if #available(macOS 14.0, *) {
            types += [.external, .continuityCamera]
        } else {
            types.append(.externalUnknown)
        }
        return AVCaptureDevice.DiscoverySession(deviceTypes: types, mediaType: .video, position: .unspecified).devices
    }

    private func requestAccessAndStart() {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            startDefaultDevice()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                DispatchQueue.main.async {
                    if granted { self?.startDefaultDevice() } else { self?.showAccessDenied() }
                }
            }
        default:
            showAccessDenied()
        }
    }

    private func startDefaultDevice() {
        let devices = Self.availableDevices()
        let savedID = UserDefaults.standard.string(forKey: "cameraID")
        let device = devices.first { $0.uniqueID == savedID }
            ?? AVCaptureDevice.default(for: .video)
            ?? devices.first
        guard let device else {
            showMessage(title: "No camera found", detail: "Connect a camera, then open the camera again.", button: nil)
            return
        }
        startSession(with: device)
    }

    private func startSession(with device: AVCaptureDevice) {
        clearMessage()
        sessionQueue.async { [weak self] in
            guard let self else { return }
            var failure: String?
            self.session.beginConfiguration()
            self.session.inputs.forEach { self.session.removeInput($0) }
            do {
                let input = try AVCaptureDeviceInput(device: device)
                if self.session.canAddInput(input) {
                    self.session.addInput(input)
                } else {
                    failure = "\(device.localizedName) can't be used right now."
                }
            } catch {
                failure = error.localizedDescription
            }
            self.session.commitConfiguration()
            if failure == nil, !self.session.isRunning { self.session.startRunning() }

            DispatchQueue.main.async {
                if let failure {
                    self.currentDeviceID = nil
                    self.showMessage(title: "Couldn't start the camera", detail: failure, button: nil)
                } else {
                    self.currentDeviceID = device.uniqueID
                    self.applyMirror()
                }
            }
        }
    }

    // MARK: Messages

    private func showAccessDenied() {
        showMessage(
            title: "Camera access is off",
            detail: "Allow camera access in System Settings, under Privacy & Security, then open the camera again.",
            button: ("Open Camera Settings", #selector(openCameraSettings))
        )
    }

    @objc private func openCameraSettings() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Camera") {
            NSWorkspace.shared.open(url)
        }
    }

    private func clearMessage() {
        messageView?.removeFromSuperview()
        messageView = nil
    }

    private func showMessage(title: String, detail: String, button: (title: String, action: Selector)?) {
        clearMessage()

        let titleLabel = NSTextField(labelWithString: title)
        titleLabel.font = .systemFont(ofSize: 15, weight: .semibold)
        titleLabel.textColor = .white
        titleLabel.alignment = .center

        let detailLabel = NSTextField(wrappingLabelWithString: detail)
        detailLabel.font = .systemFont(ofSize: 13)
        detailLabel.textColor = NSColor.white.withAlphaComponent(0.8)
        detailLabel.alignment = .center
        detailLabel.preferredMaxLayoutWidth = 280

        let stack = NSStackView(views: [titleLabel, detailLabel])
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 8
        if let button {
            let control = NSButton(title: button.title, target: self, action: button.action)
            control.bezelStyle = .rounded
            control.keyEquivalent = "\r"
            stack.addArrangedSubview(control)
            stack.setCustomSpacing(16, after: detailLabel)
        }
        stack.translatesAutoresizingMaskIntoConstraints = false

        cameraView.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: cameraView.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: cameraView.centerYAnchor),
            stack.widthAnchor.constraint(lessThanOrEqualTo: cameraView.widthAnchor, constant: -32),
        ])
        messageView = stack
        NSAccessibility.post(element: stack, notification: .layoutChanged)
    }
}
