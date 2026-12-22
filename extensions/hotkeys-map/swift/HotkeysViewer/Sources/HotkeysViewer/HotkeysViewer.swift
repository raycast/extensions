import ApplicationServices
import Cocoa
import RaycastSwiftMacros
import WebKit

private let selectKeyNotification = Notification.Name("com.radamms.RaycastHotkeysMap.selectKey")

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var webView: WKWebView!
    let pageURL: URL
    let initialHash: String
    private let mcpToken: String?
    var isCapturingKey = false
    private var isPracticeMode = false
    private var practiceControlsFocused = false
    var isPracticeIntercept = false
    var captureStartedAt: TimeInterval = 0
    var practiceEventTap: CFMachPort?
    var practiceRunLoopSource: CFRunLoopSource?

    static let macKeyCodes: [Int: String] = [
        0:"A",1:"S",2:"D",3:"F",4:"H",5:"G",6:"Z",7:"X",8:"C",9:"V",11:"B",12:"Q",13:"W",14:"E",15:"R",
        16:"Y",17:"T",18:"1",19:"2",20:"3",21:"4",22:"6",23:"5",24:"=",25:"9",26:"7",27:"-",28:"8",29:"0",
        30:"]",31:"O",32:"U",33:"[",34:"I",35:"P",36:"Enter",37:"L",38:"J",39:"'",40:"K",41:";",42:"\\",
        43:",",44:"/",45:"N",46:"M",47:".",48:"Tab",49:"Space",50:"`",51:"Backspace",53:"Escape",
        122:"F1",120:"F2",99:"F3",118:"F4",96:"F5",97:"F6",98:"F7",100:"F8",101:"F9",109:"F10",103:"F11",111:"F12",
        123:"ArrowLeft",124:"ArrowRight",125:"ArrowDown",126:"ArrowUp"
    ]

    init(filePath: String, mcpToken: String?, initialHash: String = "") {
        self.mcpToken = mcpToken
        self.initialHash = initialHash
        self.pageURL = URL(fileURLWithPath: filePath).standardizedFileURL.resolvingSymlinksInPath()
    }

    private func isViewerPage(_ url: URL?) -> Bool {
        guard let url, url.isFileURL, (url.host ?? "").isEmpty else { return false }
        return url.standardizedFileURL.resolvingSymlinksInPath().path == pageURL.path
    }

    private func isViewerMessage(_ message: WKScriptMessage) -> Bool {
        let frame = message.frameInfo
        return message.webView === webView && frame.isMainFrame && frame.securityOrigin.protocol == "file"
            && isViewerPage(frame.request.url)
    }

    func setupMenuBar() {
        let mainMenu = NSMenu()

        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Quit Raycast Hotkeys Map", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)

        let fileMenuItem = NSMenuItem()
        let fileMenu = NSMenu(title: "File")
        fileMenu.addItem(withTitle: "Print / Save as PDF…", action: #selector(printDocument(_:)), keyEquivalent: "p")
        fileMenu.addItem(NSMenuItem.separator())
        fileMenu.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        fileMenuItem.submenu = fileMenu
        mainMenu.addItem(fileMenuItem)

        let editMenuItem = NSMenuItem()
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu
        mainMenu.addItem(editMenuItem)

        NSApp.mainMenu = mainMenu
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMenuBar()
        let frame = NSRect(x: 0, y: 0, width: 1360, height: 860)
        window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Raycast Hotkeys Map"
        window.minSize = NSSize(width: 960, height: 640)
        window.center()
        window.setFrameAutosaveName("RaycastHotkeysMapWindow")
        window.appearance = NSAppearance(named: .darkAqua)
        window.titlebarAppearsTransparent = true
        window.backgroundColor = NSColor(red: 0.047, green: 0.051, blue: 0.063, alpha: 1.0)

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        let stateURL = ViewerStorage.directory.appendingPathComponent("user-state.json")
        do {
            let source = try ViewerStorage.startupScript(at: stateURL)
            config.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        } catch CocoaError.fileReadNoSuchFile {
            // First launch.
        } catch {
            NSLog("Ignoring unreadable user-state.json: %@", error.localizedDescription)
        }
        for name in ["printPage", "saveHotkeysJson", "saveUserState", "saveExportFile", "setKeyCapture",
                     "setPracticeIntercept", "listRunningApps", "scanAppShortcuts", "scanMacosShortcuts"] {
            config.userContentController.add(self, name: name)
        }
        for name in ["mcpFetch", "mcpTokenExists"] {
            config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: name)
        }
        webView = WKWebView(frame: window.contentView!.bounds, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.autoresizingMask = [.width, .height]
        window.contentView?.addSubview(webView)

        var loadURL = pageURL
        if !initialHash.isEmpty, var comps = URLComponents(url: pageURL, resolvingAgainstBaseURL: false) {
            comps.fragment = initialHash
            if let withHash = comps.url {
                loadURL = withHash
            }
        }
        let iconURL = pageURL.deletingLastPathComponent().appendingPathComponent("app-icon.png")
        if let icon = NSImage(contentsOf: iconURL) {
            NSApp.applicationIconImage = icon
        }
        webView.loadFileURL(loadURL, allowingReadAccessTo: pageURL.deletingLastPathComponent())

        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        DistributedNotificationCenter.default().addObserver(
            self,
            selector: #selector(handleSelectKeyNotification(_:)),
            name: selectKeyNotification,
            object: nil
        )

        NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self = self, self.isCapturingKey else { return event }
            let code = Int(event.keyCode)
            guard let keyStr = AppDelegate.macKeyCodes[code] else { return event }
            let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
            if self.isPracticeMode &&
                (self.practiceControlsFocused ||
                 (keyStr == "Tab" && flags.intersection([.control, .option, .command]).isEmpty)) {
                return event
            }
            let sourcePID = event.cgEvent?.getIntegerValueField(.eventSourceUnixProcessID) ?? 0
            if sourcePID != 0 && !(flags.contains(.control) && flags.contains(.option) && flags.contains(.command)) {
                return event
            }
            if code == 8 && flags == .command && (Date().timeIntervalSince1970 - self.captureStartedAt) < 0.35 {
                return event
            }
            let payload: [String: Any] = [
                "key": keyStr,
                "ctrl": flags.contains(.control),
                "opt": flags.contains(.option),
                "shift": flags.contains(.shift),
                "cmd": flags.contains(.command)
            ]
            self.notifyPage("__onNativeKeyCapture", payload)
            return nil
        }
    }

    @objc private func handleSelectKeyNotification(_ notification: Notification) {
        if let hash = notification.object as? String, !hash.isEmpty {
            notifyPage("__onSelectKeyHash", hash)
        }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func notifyPage(_ callback: String, _ payload: Any) {
        webView.callAsyncJavaScript("window[callback]?.(payload)", arguments: ["callback": callback, "payload": payload],
                                    in: nil, in: .page, completionHandler: nil)
    }

    func stopPracticeEventTap() {
        if let src = practiceRunLoopSource {
            CFRunLoopRemoveSource(CFRunLoopGetMain(), src, .commonModes)
            practiceRunLoopSource = nil
        }
        if let tap = practiceEventTap {
            CGEvent.tapEnable(tap: tap, enable: false)
            CFMachPortInvalidate(tap)
            practiceEventTap = nil
        }
        isPracticeIntercept = false
    }

    func startPracticeEventTap(prompt: Bool) -> Bool {
        stopPracticeEventTap()
        let trusted: Bool
        if prompt {
            let opts = ["AXTrustedCheckOptionPrompt": true] as CFDictionary
            trusted = AXIsProcessTrustedWithOptions(opts)
        } else {
            trusted = AXIsProcessTrusted()
        }
        guard trusted else { return false }

        let mask = CGEventMask(1 << CGEventType.keyDown.rawValue)
        let refcon = Unmanaged.passUnretained(self).toOpaque()
        guard let tap = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .tailAppendEventTap,
            options: .defaultTap,
            eventsOfInterest: mask,
            callback: practiceEventTapCallback,
            userInfo: refcon
        ) else {
            return false
        }

        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
        practiceEventTap = tap
        practiceRunLoopSource = source
        isPracticeIntercept = true
        return true
    }

    func handlePracticeTapKey(code: Int, flags: CGEventFlags) -> Bool {
        guard isPracticeIntercept, isPracticeMode, NSApp.isActive, window?.isKeyWindow == true,
              !practiceControlsFocused else { return false }
        guard let keyStr = AppDelegate.macKeyCodes[code] else { return false }
        if keyStr == "Tab" && flags.intersection([.maskControl, .maskAlternate, .maskCommand]).isEmpty {
            return false
        }
        let hasModifier = flags.contains(.maskControl) || flags.contains(.maskAlternate)
            || flags.contains(.maskCommand) || flags.contains(.maskShift)
        let uiNavKeys: Set<String> = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", "Space", "Tab", "Escape"]
        if !hasModifier && uiNavKeys.contains(keyStr) {
            return false
        }
        let payload: [String: Any] = [
            "key": keyStr,
            "ctrl": flags.contains(.maskControl),
            "opt": flags.contains(.maskAlternate),
            "shift": flags.contains(.maskShift),
            "cmd": flags.contains(.maskCommand)
        ]
        self.notifyPage("__onNativeKeyCapture", payload)
        return true
    }

    private func reportSaveError(_ message: String) {
        notifyPage("__onNativeSaveError", ["message": message])
    }

    @objc func printDocument(_ sender: Any?) {
        let printInfo = NSPrintInfo.shared.copy() as! NSPrintInfo
        printInfo.orientation = .landscape
        printInfo.horizontalPagination = .fit
        printInfo.verticalPagination = .automatic
        printInfo.isHorizontallyCentered = true
        let op = webView.printOperation(with: printInfo)
        op.showsPrintPanel = true
        op.showsProgressPanel = true
        op.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard isViewerMessage(message), let body = message.body as? [String: Any] else { return }
        switch message.name {
        case "printPage" where body.isEmpty:
            printDocument(nil)
        case "saveExportFile":
            let forbidden = CharacterSet.controlCharacters.union(CharacterSet(charactersIn: "/\\:"))
            guard body.count == 2, let filename = body["filename"] as? String,
                  !filename.isEmpty, !filename.hasPrefix("."), filename.utf8.count <= 255,
                  filename.rangeOfCharacter(from: forbidden) == nil,
                  let content = body["content"] as? String, content.utf8.count <= ViewerStorage.byteLimit else {
                reportSaveError("Invalid export filename or content exceeds 5 MiB.")
                return
            }
            let panel = NSSavePanel()
            panel.nameFieldStringValue = filename
            panel.canCreateDirectories = true
            panel.beginSheetModal(for: window) { [weak self] resp in
                guard resp == .OK, let dest = panel.url else { return }
                do {
                    try content.write(to: dest, atomically: true, encoding: .utf8)
                } catch {
                    guard let self = self else { return }
                    let alert = NSAlert()
                    alert.alertStyle = .warning
                    alert.messageText = "Could not save \(filename)"
                    alert.informativeText = error.localizedDescription
                    alert.addButton(withTitle: "OK")
                    alert.beginSheetModal(for: self.window, completionHandler: nil)
                }
            }
        case "saveHotkeysJson", "saveUserState":
            let filename = message.name == "saveHotkeysJson" ? "hotkeys.json" : "user-state.json"
            do {
                guard body.count == 1, let json = body["json"] as? String else {
                    throw ViewerError.invalid("Expected a JSON string.")
                }
                try ViewerStorage.save(json, to: ViewerStorage.directory.appendingPathComponent(filename))
            } catch {
                reportSaveError("Could not save \(filename): \(error.localizedDescription)")
            }
        case "setKeyCapture":
            guard body.count == 3,
                  let number = body["active"] as? NSNumber, CFGetTypeID(number) == CFBooleanGetTypeID(),
                  let practice = body["practice"] as? NSNumber, CFGetTypeID(practice) == CFBooleanGetTypeID(),
                  let controlsFocused = body["controlsFocused"] as? NSNumber,
                  CFGetTypeID(controlsFocused) == CFBooleanGetTypeID() else { return }
            self.isPracticeMode = practice.boolValue
            self.practiceControlsFocused = practice.boolValue && controlsFocused.boolValue
            let active = number.boolValue
            if active && !self.isCapturingKey {
                self.captureStartedAt = Date().timeIntervalSince1970
            }
            self.isCapturingKey = active
        case "setPracticeIntercept":
            guard let activeNum = body["active"] as? NSNumber,
                  CFGetTypeID(activeNum) == CFBooleanGetTypeID() else { return }
            let active = activeNum.boolValue
            if active {
                let promptNum = body["prompt"] as? NSNumber
                let prompt = (promptNum != nil && CFGetTypeID(promptNum!) == CFBooleanGetTypeID()) ? promptNum!.boolValue : false
                let ok = self.startPracticeEventTap(prompt: prompt)
                self.notifyPage("__onPracticeInterceptStatus", ["active": ok])
            } else {
                self.stopPracticeEventTap()
                self.notifyPage("__onPracticeInterceptStatus", ["active": false])
            }
        case "listRunningApps" where body.isEmpty:
            let apps = NSWorkspace.shared.runningApplications
                .filter { $0.activationPolicy == .regular && $0.localizedName != nil && $0.executableURL?.lastPathComponent != "HotkeysViewer" }
                .map { ["name": $0.localizedName!, "pid": Int($0.processIdentifier)] as [String: Any] }
                .sorted { ($0["name"] as! String).localizedCaseInsensitiveCompare($1["name"] as! String) == .orderedAscending }
            notifyPage("__onRunningApps", apps)
        case "scanMacosShortcuts" where body.isEmpty:
            notifyPage("__onMacosScanned", ["items": scanMacosSymbolicHotkeys()])
        case "scanAppShortcuts":
            guard body.count == 1, let number = body["pid"] as? NSNumber,
                  CFGetTypeID(number) != CFBooleanGetTypeID(), let pid = pid_t(exactly: number.doubleValue),
                  pid > 0, NSRunningApplication(processIdentifier: pid)?.activationPolicy == .regular else { return }
            DispatchQueue.global(qos: .userInitiated).async {
                let result = AppDelegate.scanMenus(pid: pid)
                DispatchQueue.main.async { self.notifyPage("__onScannedShortcuts", result) }
            }
        default:
            return
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard isViewerMessage(message), let body = message.body as? [String: Any] else {
            replyHandler(nil, "Invalid bridge message.")
            return
        }
        do {
            switch message.name {
            case "mcpTokenExists" where body.isEmpty:
                replyHandler(mcpToken != nil, nil)
            case "mcpFetch":
                var request = try MCPTransport.request(body)
                guard let token = mcpToken else { throw ViewerError.invalid("Set the MCP Bearer Token in Raycast extension settings, then reopen the viewer.") }
                request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
                Task {
                    do {
                        let (status, sessionID, text) = try await MCPTransport.send(request)
                        replyHandler(["status": status, "sessionId": sessionID, "text": text], nil)
                    } catch {
                        replyHandler(nil, error.localizedDescription)
                    }
                }
            default:
                replyHandler(nil, "Invalid bridge message.")
            }
        } catch {
            replyHandler(nil, error.localizedDescription)
        }
    }

    func scanMacosSymbolicHotkeys() -> [[String: String]] {
        let defaults: [String: (String, String)] = [
            "64": ("Spotlight Search", "⌘Space"),
            "65": ("Finder Search Window", "⌥⌘Space"),
            "28": ("Screenshot Full (File)", "⇧⌘3"),
            "29": ("Screenshot Full (Clipboard)", "⌃⇧⌘3"),
            "30": ("Screenshot Area (File)", "⇧⌘4"),
            "31": ("Screenshot Area (Clipboard)", "⌃⇧⌘4"),
            "184": ("Screenshot & Recording UI", "⇧⌘5"),
            "32": ("Mission Control", "⌃ArrowUp"),
            "33": ("Application Windows", "⌃ArrowDown"),
            "36": ("Show Desktop", "F11"),
            "60": ("Previous Input Source", "⌃Space"),
            "61": ("Next Input Source", "⌃⌥Space"),
            "52": ("Turn Dock Hiding On/Off", "⌥⌘D"),
            "79": ("Move Left a Space", "⌃ArrowLeft"),
            "81": ("Move Right a Space", "⌃ArrowRight")
        ]
        let plistPath = (NSHomeDirectory() as NSString).appendingPathComponent("Library/Preferences/com.apple.symbolichotkeys.plist")
        let plist = NSDictionary(contentsOfFile: plistPath)
        let overrides = (plist?["AppleSymbolicHotKeys"] as? [String: Any]) ?? [:]

        var result: [[String: String]] = []
        for (id, (title, defaultCombo)) in defaults {
            if let entry = overrides[id] as? [String: Any] {
                if let enabled = entry["enabled"] as? Bool, !enabled { continue }
                if let val = entry["value"] as? [String: Any],
                   let params = val["parameters"] as? [Int], params.count >= 3,
                   let keyStr = AppDelegate.macKeyCodes[params[1]] {
                    let mods = params[2]
                    var combo = ""
                    if (mods & 262144) != 0 { combo += "⌃" }
                    if (mods & 524288) != 0 { combo += "⌥" }
                    if (mods & 131072) != 0 { combo += "⇧" }
                    if (mods & 1048576) != 0 { combo += "⌘" }
                    if !combo.isEmpty {
                        result.append(["title": title, "combo": combo + keyStr])
                        continue
                    }
                }
            }
            result.append(["title": title, "combo": defaultCombo])
        }
        return result.sorted { $0["title"]! < $1["title"]! }
    }

    nonisolated static func scanMenus(pid: pid_t) -> [String: Any] {
        let opts = ["AXTrustedCheckOptionPrompt": true] as CFDictionary
        if !AXIsProcessTrustedWithOptions(opts) {
            return ["error": "Accessibility permission required. Enable Raycast in System Settings → Privacy & Security → Accessibility, then click Scan again."]
        }
        let appEl = AXUIElementCreateApplication(pid)
        var menuBarRef: CFTypeRef?
        let err = AXUIElementCopyAttributeValue(appEl, kAXMenuBarAttribute as CFString, &menuBarRef)
        guard err == .success, let menuBar = menuBarRef else {
            return ["error": "Could not read menu bar for this app (it may not expose native macOS menus)."]
        }
        var items: [[String: String]] = []
        var seen = Set<String>()
        func walk(_ el: AXUIElement, depth: Int) {
            if depth > 6 { return }
            var titleRef: CFTypeRef?
            var cmdRef: CFTypeRef?
            var modsRef: CFTypeRef?
            AXUIElementCopyAttributeValue(el, kAXTitleAttribute as CFString, &titleRef)
            AXUIElementCopyAttributeValue(el, kAXMenuItemCmdCharAttribute as CFString, &cmdRef)
            AXUIElementCopyAttributeValue(el, kAXMenuItemCmdModifiersAttribute as CFString, &modsRef)
            if let title = titleRef as? String, !title.isEmpty,
               let cmd = cmdRef as? String, !cmd.isEmpty {
                let modMask = (modsRef as? Int) ?? 0
                var combo = ""
                if (modMask & 4) != 0 { combo += "⌃" }
                if (modMask & 2) != 0 { combo += "⌥" }
                if (modMask & 1) != 0 { combo += "⇧" }
                if (modMask & 8) == 0 { combo += "⌘" }
                combo += cmd.uppercased()
                let dedup = "\(title)|\(combo)"
                if !seen.contains(dedup) {
                    seen.insert(dedup)
                    items.append(["title": title, "combo": combo])
                }
            }
            var childrenRef: CFTypeRef?
            if AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &childrenRef) == .success,
               let children = childrenRef as? [AXUIElement] {
                for child in children { walk(child, depth: depth + 1) }
            }
        }
        walk(menuBar as! AXUIElement, depth: 0)
        return ["items": items]
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { resp in completionHandler(resp == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (String?) -> Void) {
        let alert = NSAlert()
        alert.messageText = prompt
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24))
        input.stringValue = defaultText ?? ""
        alert.accessoryView = input
        alert.window.initialFirstResponder = input
        alert.beginSheetModal(for: window) { resp in
            completionHandler(resp == .alertFirstButtonReturn ? input.stringValue : nil)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if navigationAction.targetFrame?.isMainFrame == true, isViewerPage(url),
           navigationAction.navigationType == .other || navigationAction.navigationType == .reload {
            decisionHandler(.allow)
            return
        }
        let raycastLinks = ["raycast://settings/mcp", "raycast://settings/shortcuts", "raycast://extensions/raycast/raycast-ai/ai-chat"]
        if navigationAction.navigationType == .linkActivated, navigationAction.sourceFrame.isMainFrame,
           isViewerPage(navigationAction.sourceFrame.request.url),
           url.scheme?.lowercased() == "https" || raycastLinks.contains(url.absoluteString) {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(.cancel)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        DistributedNotificationCenter.default().removeObserver(self, name: selectKeyNotification, object: nil)
        stopPracticeEventTap()
        return true
    }
}

private func practiceEventTapCallback(
    proxy: CGEventTapProxy,
    type: CGEventType,
    event: CGEvent,
    refcon: UnsafeMutableRawPointer?
) -> Unmanaged<CGEvent>? {
    guard let refcon = refcon else { return Unmanaged.passUnretained(event) }
    let delegate = Unmanaged<AppDelegate>.fromOpaque(refcon).takeUnretainedValue()
    if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
        MainActor.assumeIsolated {
            if let tap = delegate.practiceEventTap {
                CGEvent.tapEnable(tap: tap, enable: true)
            }
        }
        return Unmanaged.passUnretained(event)
    }
    guard type == .keyDown else { return Unmanaged.passUnretained(event) }
    let code = Int(event.getIntegerValueField(.keyboardEventKeycode))
    let flags = event.flags
    let consumed = MainActor.assumeIsolated {
        delegate.handlePracticeTapKey(code: code, flags: flags)
    }
    return consumed ? nil : Unmanaged.passUnretained(event)
}

nonisolated(unsafe) private var activeDelegate: AppDelegate?

@raycast
func runViewer(htmlPath: String, tokenSocketPath: String, initialHash: String) {
    let startApp: @MainActor () -> Void = {
        let currentPID = ProcessInfo.processInfo.processIdentifier
        for running in NSWorkspace.shared.runningApplications {
            if running.processIdentifier != currentPID,
               running.executableURL?.lastPathComponent == "HotkeysViewer" {
                if !initialHash.isEmpty {
                    DistributedNotificationCenter.default().postNotificationName(
                        selectKeyNotification,
                        object: initialHash,
                        userInfo: nil,
                        deliverImmediately: true
                    )
                }
                running.activate(options: [.activateAllWindows])
                return
            }
        }
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        let delegate = AppDelegate(filePath: htmlPath, mcpToken: ViewerToken.read(from: tokenSocketPath), initialHash: initialHash)
        activeDelegate = delegate
        app.delegate = delegate
        app.run()
    }
    if Thread.isMainThread {
        MainActor.assumeIsolated { startApp() }
    } else {
        DispatchQueue.main.sync {
            MainActor.assumeIsolated { startApp() }
        }
    }
}
