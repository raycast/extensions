import AppKit
import ApplicationServices
import Foundation

enum SearchBrowserHelper {
  private static var tabHandles = SearchSpaces.TabHandles()
  private static let bundle = "com.officecommun.search"
  private static var lastPID: pid_t?
  private static func failure(_ message: String, code: Int = 1) -> NSError {
    NSError(domain: "SearchBrowser", code: code, userInfo: [NSLocalizedDescriptionKey: message])
  }

  private static func runningBrowser() -> NSRunningApplication? {
    // Launch Services can briefly omit an existing process from its bundle query
    // between list and focus. Reopen the PID and check its bundle on every use.
    if let pid = lastPID, let app = NSRunningApplication(processIdentifier: pid),
       !app.isTerminated, app.bundleIdentifier == bundle { return app }
    let app = NSWorkspace.shared.runningApplications.first { !$0.isTerminated && $0.bundleIdentifier == bundle }
    lastPID = app?.processIdentifier
    return app
  }

  // Request only the windows in this scripting response, including hidden ones.
  private static func windowDescriptions(_ ids: [Int32], pid: pid_t) -> [Int32: [String: Any]] {
    let requested = Set(ids.filter { $0 > 0 })
    guard !requested.isEmpty else { return [:] }
    // CoreGraphics takes raw window IDs in a CFArray without object callbacks.
    var rawIDs = requested.map { UnsafeRawPointer(bitPattern: Int($0)) }
    guard let array = CFArrayCreate(nil, &rawIDs, rawIDs.count, nil),
          let descriptions = CGWindowListCreateDescriptionFromArray(array) as? [[String: Any]]
    else { return [:] }
    var result: [Int32: [String: Any]] = [:]
    for entry in descriptions {
      guard entry[kCGWindowOwnerPID as String] as? Int32 == pid,
            let id = entry[kCGWindowNumber as String] as? Int32, requested.contains(id) else { continue }
      result[id] = entry
    }
    return result
  }

  // Search's dictionary excludes private tabs. Never fill missing pages from the AX web area.
  private static func readWindows(_ app: NSRunningApplication, windowID: UInt32? = nil) throws -> [SearchSpaces.LiveWindow] {
    let targetIDs = windowID.map { "{\($0)}" } ?? "get id of every window"
    let script = NSAppleScript(source: """
      tell application id "com.officecommun.search"
        set rows to {}
        with timeout of 2 seconds
          set ids to \(targetIDs)
          repeat with ident in ids
            set wid to contents of ident
            try
              set w to a reference to window id wid
              set names to get name of every tab of w
              set addresses to get URL of every tab of w
              set selected to get current tab of w
              set frontPage to {}
              if selected is not missing value then set frontPage to {(get name of selected), (get URL of selected), selected}
              set end of rows to {wid, (get space of w), (get profile of w), names, addresses, frontPage}
            on error errText number errNo
              if errNo is not -1728 then error errText number errNo
            end try
          end repeat
        end timeout
        return rows
      end tell
      """)
    var error: NSDictionary?
    guard !app.isTerminated, let rows = script?.executeAndReturnError(&error), error == nil else {
      if error?[NSAppleScript.errorNumber] as? Int == -1743 {
        throw failure("Allow Raycast to read Search in System Settings → Privacy & Security → Automation.", code: -1743)
      }
      if error?[NSAppleScript.errorNumber] as? Int == -1712 {
        throw failure("Search did not respond. Check for a macOS Automation prompt, then refresh the list.", code: -1712)
      }
      throw failure("Unable to read Search tabs. Refresh the list.")
    }
    func text(_ item: NSAppleEventDescriptor?) -> String? {
      guard let item, item.descriptorType != typeType else { return nil }
      return item.stringValue
    }
    let ids = (0..<rows.numberOfItems).compactMap { rows.atIndex($0 + 1)?.atIndex(1)?.int32Value }
    let native = windowDescriptions(ids, pid: app.processIdentifier)
    let screenTop = NSScreen.screens.first?.frame.maxY
    var result: [SearchSpaces.LiveWindow] = []
    for i in 0..<rows.numberOfItems {
      guard let row = rows.atIndex(i + 1), let wid = row.atIndex(1)?.int32Value, wid > 0,
            let names = row.atIndex(4), let addresses = row.atIndex(5), names.numberOfItems == addresses.numberOfItems
      else { continue }
      let current = row.atIndex(6)
      let pages = (0..<names.numberOfItems).map { i in
        SearchSpaces.Page(title: text(names.atIndex(i + 1)) ?? "", url: text(addresses.atIndex(i + 1)) ?? "")
      }
      let space = text(row.atIndex(2))
      guard !pages.isEmpty || space != nil else { continue }
      let info = native[wid]
      var frame: CGRect?
      if let bounds = info?[kCGWindowBounds as String] as? NSDictionary, let top = screenTop,
         let rect = CGRect(dictionaryRepresentation: bounds) {
        frame = CGRect(x: rect.minX, y: top - rect.maxY, width: rect.width, height: rect.height)
      }
      let front = current?.numberOfItems == 3 ? SearchSpaces.Page(
        title: text(current?.atIndex(1)) ?? "", url: text(current?.atIndex(2)) ?? "") : nil
      let position = current?.atIndex(3)?.forKeyword(AEKeyword(keyAEKeyData))?.int32Value
      result.append(.init(id: UInt32(wid), title: info?[kCGWindowName as String] as? String ?? front?.title ?? "Search",
                          workspace: space, profile: text(row.atIndex(3)), pages: pages, current: front, frame: frame,
                          selectedIndex: position.map { Int($0) - 1 }))
    }
    return result
  }

  private static func snapshot(_ live: [SearchSpaces.LiveWindow], app: NSRunningApplication) -> [SearchSpaces.Window] {
    let spacesEnabled = UserDefaults(suiteName: bundle)?.bool(forKey: "spaces") == true
    let directory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("Search", isDirectory: true)
    let saved = SearchSpaces.Saved(directory: directory, includeBackground: spacesEnabled)
    return tabHandles.snapshot(live, saved: saved, launch: "\(app.processIdentifier):\(app.launchDate?.timeIntervalSince1970 ?? 0)",
                               includeBackground: spacesEnabled)
  }

  static func list(_ args: [String]) throws {
    guard let app = runningBrowser() else {
      tabHandles = SearchSpaces.TabHandles()
      print("[]")
      return
    }
    let native = (try? JSONDecoder().decode([NativeWindowInput].self, from: Data((args.dropFirst().first ?? "[]").utf8))) ?? []
    let windows = try listWindows(native: native, pid: app.processIdentifier) {
      snapshot(try readWindows(app), app: app)
    }
    print(String(decoding: try JSONEncoder().encode(windows), as: UTF8.self))
  }

  static func listWindows(native: [NativeWindowInput], pid: Int32,
                          read: () throws -> [SearchSpaces.Window]) throws -> [SearchSpaces.Window] {
    let owned = native.filter { $0.pid == pid && $0.id > 0 }
    var windows: [SearchSpaces.Window]
    let automationDenied: Bool
    do {
      windows = try read()
      automationDenied = false
    } catch let error as NSError where error.domain == "SearchBrowser" && error.code == -1743 && !owned.isEmpty {
      tabHandles = SearchSpaces.TabHandles()
      windows = []
      automationDenied = true
    }
    var listed = Set(windows.map(\.id))
    for index in windows.indices {
      windows[index].space = owned.first { String($0.id) == windows[index].id }?.space
    }
    for window in owned where listed.insert(String(window.id)).inserted {
      // A private-only window has a native focus target but no public page title.
      windows.append(.init(id: String(window.id), title: automationDenied ? window.title ?? "Search" : "Search",
                           tabs: [], space: window.space, windowOnlyPID: pid, noPublicTabs: automationDenied ? nil : true))
    }
    return windows
  }

  private static func children(_ element: AXUIElement) -> [AXUIElement] {
    copyAttr(element, kAXChildrenAttribute) as? [AXUIElement] ?? []
  }

  private static func controls(_ root: AXUIElement,
                               where matches: (AXUIElement, String) -> Bool) -> [AXUIElement] {
    var found: [AXUIElement] = []
    var stack = [root]
    var count = 0
    while let node = stack.popLast(), count < 600 {
      count += 1
      let role = stringAttr(node, kAXRoleAttribute)
      if ["AXWebArea", "AXMenuBar", "AXHTMLContent"].contains(role) { continue }
      if matches(node, role) { found.append(node); continue }
      if !["AXStaticText", "AXImage", "AXTextField", "AXTextArea"].contains(role) {
        stack.append(contentsOf: children(node).reversed())
      }
    }
    return found
  }

  private static func named(_ node: AXUIElement, _ label: String) -> Bool {
    stringAttr(node, kAXTitleAttribute) == label || stringAttr(node, kAXDescriptionAttribute) == label
  }

  private static func press(_ node: AXUIElement) throws {
    AXUIElementSetMessagingTimeout(node, 0.2)
    let result = AXUIElementPerformAction(node, kAXPressAction as CFString)
    // An AppKit popup may start its modal menu loop before replying.
    guard result == .success || result == .cannotComplete else { throw failure("Search could not select that item.") }
  }

  private static func menuItems(_ name: String, app: AXUIElement) -> [AXUIElement] {
    guard let bar = copyAttr(app, kAXMenuBarAttribute),
          let item = children(bar as! AXUIElement).first(where: { named($0, name) }),
          let menu = children(item).first else { return [] }
    return children(menu)
  }

  private static func dismissField(_ field: AXUIElement, in window: AXUIElement, pid: pid_t, wid: UInt32) {
    guard isFocusedWindow(pid: pid, windowId: wid),
          let raw = copyAttr(AXUIElementCreateApplication(pid), kAXFocusedUIElementAttribute),
          CFEqual(raw as CFTypeRef, field), controls(window, where: { e, _ in CFEqual(e, field) }).count == 1 else { return }
    for down in [true, false] {
      let event = CGEvent(keyboardEventSource: nil, virtualKey: 53, keyDown: down)
      event?.flags = []
      event?.postToPid(pid)
    }
  }

  private static func wait<T>(seconds: TimeInterval = 1, _ read: () throws -> T?) rethrows -> T? {
    let end = ProcessInfo.processInfo.systemUptime + seconds
    repeat {
      if let value = try read() { return value }
      RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.04))
    } while ProcessInfo.processInfo.systemUptime < end
    return nil
  }

  private static func ensureFocus(_ window: AXUIElement, pid: pid_t, id: UInt32) throws {
    if !isFocusedWindow(pid: pid, windowId: id) {
      try focusWindow(window, pid: pid, windowId: id, setFocused: true)
    }
  }

  static func canSkipSpaceAnimation(windowID: UInt32, windowIDs: [UInt32], onScreen: Bool?, active: Bool,
                                    hidden: Bool, minimized: Bool, fullscreen: Bool) -> Bool {
    // The caller verified a single scripted window and its CoreGraphics owner.
    // AX can omit that window on a different desktop. Any other AX window vetoes hiding.
    windowIDs.allSatisfy { $0 == windowID } && onScreen == false && !active && !hidden && !minimized && !fullscreen
  }

  private static func offscreenWindow(_ id: UInt32, window: AXUIElement, axApp: AXUIElement,
                                      app: NSRunningApplication) -> Bool {
    guard let number = Int32(exactly: id),
          let description = windowDescriptions([number], pid: app.processIdentifier)[number],
          let windows = copyAttr(axApp, kAXWindowsAttribute) as? [AXUIElement] else { return false }
    // CoreGraphics omits the on-screen key for windows on other desktops.
    return canSkipSpaceAnimation(windowID: id, windowIDs: windows.map { windowId(of: $0) },
      onScreen: description[kCGWindowIsOnscreen as String] as? Bool ?? false,
      active: app.isActive, hidden: app.isHidden, minimized: boolAttr(window, kAXMinimizedAttribute),
      fullscreen: boolAttr(window, "AXFullScreen"))
  }

  // While Search animates a Space change, asking for every tab repeatedly
  // competes with the switch. Poll only the Space, then verify the full row.
  private static func waitForSpace(_ name: String, windowID: UInt32) {
    guard let script = NSAppleScript(source: """
      tell application id "com.officecommun.search"
        with timeout of 1 second
          return get space of window id \(windowID)
        end timeout
      end tell
      """) else { return }
    _ = wait(seconds: 1) { () -> Bool? in
      var error: NSDictionary?
      let space = script.executeAndReturnError(&error).stringValue
      return error != nil || space == name ? true : nil
    }
  }

  private static func switchSpace(_ next: String, from current: String, window: AXUIElement, app: AXUIElement,
                                  needsStrip: Bool, beforeMenu: () throws -> Void) throws {
    // In the one-button-per-Space layout, the current button is marked selected.
    func selectedButtons(_ name: String) -> [AXUIElement] {
      controls(window) { node, role in
        role == "AXButton" && named(node, name) && stringAttr(node, kAXHelpAttribute).contains("click for the space’s menu")
      }
    }
    let spaceButtons = selectedButtons(current)
    if spaceButtons.count == 1, let container = copyAttr(spaceButtons[0], kAXParentAttribute) {
      let direct = children(container as! AXUIElement).filter { named($0, next) && stringAttr($0, kAXRoleAttribute) == "AXButton" }
      if direct.count == 1 {
        try press(direct[0])
        if !needsStrip { return }
        // The scripting dictionary can report the new Space while the old
        // Space's pin grid is still in the accessibility tree.
        guard wait({ selectedButtons(next).count == 1 ? true : nil }) == true else {
          throw failure("Search did not show the requested Space. Refresh the list.")
        }
        return
      }
    }
    try beforeMenu()
    let buttons = controls(window) { node, role in
      guard role == "AXButton" else { return false }
      let help = stringAttr(node, kAXHelpAttribute)
      return help.hasPrefix(current + " — ") && (help.hasSuffix("to switch") || help.contains("space’s menu"))
        || (named(node, current) && help.contains("click for the space’s menu"))
    }
    guard buttons.count == 1 else { throw failure("Show Search’s Space controls, then try again.") }
    try press(buttons[0])
    // The Space popup lists the Spaces before the first separator. Later sections contain commands.
    guard let item: AXUIElement = wait({
      let menus = controls(app) { _, role in role == "AXMenu" }
      for menu in menus {
        let entries = children(menu)
        guard entries.contains(where: { named($0, "New Space…") }) else { continue }
        let spaces = entries.prefix { node in
          stringAttr(node, kAXRoleAttribute) == "AXMenuItem" && !stringAttr(node, kAXTitleAttribute).isEmpty
        }
        let matches = spaces.filter { named($0, next) && boolAttr($0, kAXEnabledAttribute) }
        if matches.count == 1 { return matches[0] }
      }
      return nil
    }) else { throw failure("Search could not identify that Space. Refresh the list.") }
    try press(item)
  }

  private static func hasAction(_ element: AXUIElement, _ action: String) -> Bool {
    var actions: CFArray?
    return AXUIElementCopyActionNames(element, &actions) == .success && (actions as? [String])?.contains(action) == true
  }

  private static func stripTarget(_ tab: SearchSpaces.Tab, pages: [SearchSpaces.Page],
                                  window: AXUIElement) -> (element: AXUIElement, kind: SearchTabStrip.Kind)? {
    let elements = controls(window) { node, role in
      if role == "AXUnknown", let parent = copyAttr(node, kAXParentAttribute) {
        return named(parent as! AXUIElement, "Split tabs")
      }
      return (role == "AXStaticText" || role == "AXImage") && hasAction(node, kAXShowMenuAction)
    }
    let items = elements.map { element -> SearchTabStrip.Item in
      let value = stringAttr(element, kAXValueAttribute)
      var frame = CGRect.zero
      if let raw = copyAttr(element, "AXFrame"), CFGetTypeID(raw as CFTypeRef) == AXValueGetTypeID() {
        _ = AXValueGetValue(raw as! AXValue, .cgRect, &frame)
      }
      return .init(label: value.isEmpty ? stringAttr(element, kAXDescriptionAttribute) : value,
                   frame: frame, image: stringAttr(element, kAXRoleAttribute) == "AXImage")
    }
    guard let target = SearchTabStrip.target(tab, pages: pages, items: items) else { return nil }
    return (elements[target.index], target.kind)
  }

  private static func chooseTab(_ tab: SearchSpaces.Tab, live: SearchSpaces.LiveWindow,
                                window: AXUIElement, axApp: AXUIElement, app: NSRunningApplication) throws {
    let pid = app.processIdentifier
    let ambiguous = failure("Search could not distinguish this tab. Select it in Search.")
    if live.current?.url.isEmpty != false,
       menuItems("Tabs", app: axApp).contains(where: { named($0, "Add Page to Split View") }) {
      throw failure("Select the tab in Search to keep the empty split pane in place.")
    }

    // The public tab list can change before Search finishes rebuilding its
    // controls. Never type a title or URL into the browser's search field.
    guard let target = wait(seconds: 0.6, {
      stripTarget(tab, pages: live.pages, window: window)
    }) else {
      // A collapsed group leaves no control to select. Say so instead of reporting an ambiguous tab.
      if let group = SearchTabStrip.collapsedGroup(of: tab, pages: live.pages) {
        let name = group.name.isEmpty ? "a collapsed group" : "the collapsed group “\(group.name)”"
        throw failure("This tab is in \(name). Expand the group in Search, then try again.")
      }
      throw ambiguous
    }
    try ensureFocus(window, pid: pid, id: live.id)
    // Search stops answering Apple events while the tab menu is open.
    guard let fresh = try readWindows(app, windowID: live.id).first(where: { $0.id == live.id }),
          tab.isStillListed(in: fresh, from: live) else { throw ambiguous }
    try selectPublicTab(in: window, kind: target.kind) {
      if stringAttr(target.element, kAXRoleAttribute) == "AXUnknown" {
        try openSplitPaneMenu(target.element, pid: pid, wid: live.id)
      } else {
        try openTabMenu(target.element)
      }
    }
  }

  private static func openTabMenu(_ element: AXUIElement) throws {
    AXUIElementSetMessagingTimeout(element, 0.2)
    let result = AXUIElementPerformAction(element, kAXShowMenuAction as CFString)
    guard result == .success || result == .cannotComplete else {
      throw failure("Search could not open that tab’s menu. Refresh the list.")
    }
  }

  // Split panes expose a Focus action even on private pages, but no AX action
  // for their menu. Right-click only if the visible point hits the exact pane.
  private static func openSplitPaneMenu(_ pane: AXUIElement, pid: pid_t, wid: UInt32) throws {
    let unavailable = failure("Show the split pane in Search’s tab strip, then try again.")
    guard let raw = copyAttr(pane, "AXFrame"), CFGetTypeID(raw as CFTypeRef) == AXValueGetTypeID() else { throw unavailable }
    var frame = CGRect.zero
    guard AXValueGetValue(raw as! AXValue, .cgRect, &frame), !frame.isEmpty else { throw unavailable }
    let point = CGPoint(x: frame.midX, y: frame.midY)
    var hit: AXUIElement?
    guard isFocusedWindow(pid: pid, windowId: wid),
          AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(point.x), Float(point.y), &hit) == .success,
          let hit, CFEqual(hit, pane),
          let down = CGEvent(mouseEventSource: nil, mouseType: .rightMouseDown, mouseCursorPosition: point, mouseButton: .right),
          let up = CGEvent(mouseEventSource: nil, mouseType: .rightMouseUp, mouseCursorPosition: point, mouseButton: .right)
    else { throw unavailable }
    for event in [down, up] {
      event.flags = []
      event.setIntegerValueField(.mouseEventClickState, value: 1)
      event.post(tap: .cghidEventTap)
    }
  }

  // Site Information selects the tab that owns this menu. A private tab
  // cannot be pinned, and Pin Split View requires every pane to be public.
  private static func selectPublicTab(in window: AXUIElement, kind: SearchTabStrip.Kind, openMenu: () throws -> Void) throws {
    let unavailable = failure("Search could not confirm the tab’s menu. Select the tab in Search.")
    func tabMenus() -> [AXUIElement] {
      controls(window) { node, role in
        role == "AXMenu" && children(node).contains { named($0, "Site Information…") }
      }
    }
    guard tabMenus().isEmpty else { throw unavailable }
    try openMenu()
    guard let menu: AXUIElement = wait({
      let menus = tabMenus()
      return menus.count == 1 ? menus[0] : nil
    }) else { throw unavailable }
    defer { _ = AXUIElementPerformAction(menu, kAXCancelAction as CFString) }
    let items = children(menu).filter { stringAttr($0, kAXRoleAttribute) == "AXMenuItem" }
    let commands = items.map { (stringAttr($0, kAXTitleAttribute), boolAttr($0, kAXEnabledAttribute)) }
    // A transient panel can own keyboard focus while its parent window's tab
    // menu is open. Invoke only the item in the menu still attached to that window.
    guard let index = SearchTabStrip.publicSelectionIndex(in: commands, kind: kind),
          tabMenus().contains(where: { CFEqual($0, menu) }) else { throw unavailable }
    try press(items[index])
  }

  static func focus(_ args: [String]) throws {
    let changed = failure("The Search tab changed since the list was opened. Refresh the list.")
    guard args.count >= 3, let wid = UInt32(args[1]) else { throw changed }
    guard let app = wait(seconds: 0.5, runningBrowser) else { throw failure("Search is no longer running.") }
    // Search can omit a window briefly while it brings its new Space on screen.
    // Wait for the owning window before updating the retained tab references.
    guard let (windows, initial): ([SearchSpaces.LiveWindow], SearchSpaces.LiveWindow) = try wait(seconds: 0.8, {
      let windows = try readWindows(app)
      return windows.first(where: { $0.id == wid }).map { (windows, $0) }
    }) else { throw failure("The Search window is no longer available. Refresh the list.") }
    var live = initial
    guard let target = snapshot(windows, app: app).first(where: { $0.id == String(wid) })?.tabs.first(where: { $0.id == args[2] })
    else { throw failure("The Search tab is no longer in this window or Space. Refresh the list.") }
    let manual = target.url.isEmpty || URL(string: target.url)?.scheme?.lowercased() == "search"
    guard manual || !target.ambiguous else { throw failure("Multiple tabs share this title and address. Select the tab in Search.") }
    let pid = app.processIdentifier
    guard let window = discoverAXWindows(pid: pid, expectedWindowIds: [wid])[wid] else {
      throw failure("The Search window is unavailable. Refresh the list.")
    }
    let prepareBridge = !manual && args.count > 4 && args[4] == "prepare-bridge"
    // Direct Space buttons work in the background. Keep the window there
    // until the companion has selected the destination's newly exposed tab.
    if !prepareBridge { try ensureFocus(window, pid: pid, id: wid) }
    let axApp = AXUIElementCreateApplication(pid)
    // Search keeps the folded strip in its accessibility tree. Use those
    // controls in place so switching does not resize the page or change View.
    if let next = target.workspace, live.workspace != next {
      guard let current = live.workspace else { throw failure("Search did not report the window’s current Space.") }
      // Search animates even on a different desktop, but switches immediately
      // when hidden. Only suspend that animation for a single offscreen window.
      // hide() can take effect asynchronously even when it returns false.
      var restoreVisibility = prepareBridge && windows.count == 1 &&
        offscreenWindow(wid, window: window, axApp: axApp, app: app)
      if restoreVisibility { app.hide() }
      defer { if restoreVisibility { app.unhide() } }
      try switchSpace(next, from: current, window: window, app: axApp, needsStrip: !prepareBridge) {
        if restoreVisibility {
          app.unhide()
          restoreVisibility = false
        }
        try ensureFocus(window, pid: pid, id: wid)
      }
      if prepareBridge { waitForSpace(next, windowID: wid) }
      guard let switched: SearchSpaces.LiveWindow = try wait(seconds: 3, {
        try readWindows(app, windowID: wid).first {
          $0.id == wid && $0.workspace == next && $0.profile == live.profile && (manual || target.index(in: $0.pages) != nil)
        }
      }) else { throw failure("Search did not expose the requested tab after switching Spaces. Refresh the list.") }
      live = switched
    }

    if prepareBridge {
      guard let index = target.index(in: live.pages), live.workspace == target.workspace else { throw changed }
      // Search may have restored exactly the requested tab. Skip another
      // list and activation round trip through the background extension.
      if target.isSelected(in: live, from: live) {
        try ensureFocus(window, pid: pid, id: wid)
        print("ok")
        return
      }
      let row = BridgeRow(index: index, urls: live.pages.map(\.publicURL))
      print(String(decoding: try JSONEncoder().encode(row), as: UTF8.self))
      return
    }

    if manual {
      try ensureFocus(window, pid: pid, id: wid)
      print("ok")
      return
    }

    func currentWindow() throws -> SearchSpaces.LiveWindow? {
      try readWindows(app, windowID: wid).first { $0.id == wid }
    }
    guard let refreshed: SearchSpaces.LiveWindow = try wait(seconds: 0.6, {
      guard let current = try currentWindow(), current.workspace == live.workspace, current.profile == live.profile,
            target.index(in: current.pages) != nil else { return nil }
      return current
    }) else { throw changed }
    try ensureFocus(window, pid: pid, id: wid)
    if !target.isSelected(in: refreshed, from: live) {
      try chooseTab(target, live: refreshed, window: window, axApp: axApp, app: app)
      guard let _: Bool = try wait(seconds: 2, {
        guard let latest = try currentWindow() else { return nil }
        return target.isSelected(in: latest, from: refreshed, afterActivation: true) ? true : nil
      }) else { throw failure("Search did not confirm selection of the requested tab.") }
      // The address editor may receive focus a little after the public page
      // changes. Dismiss only Search's own field containing the verified URL.
      try ensureFocus(window, pid: pid, id: wid)
      if let field: AXUIElement = wait(seconds: 0.25, {
        guard let raw = copyAttr(axApp, kAXFocusedUIElementAttribute) else { return nil }
        let field = raw as! AXUIElement
        guard stringAttr(field, kAXRoleAttribute) == "AXTextField",
              SearchTabStrip.isAddressEditorValue(stringAttr(field, kAXValueAttribute), for: target.url) else { return nil }
        return field
      }) {
        dismissField(field, in: window, pid: pid, wid: wid)
      }
    }
    try ensureFocus(window, pid: pid, id: wid)
    print("ok")
  }

  private struct BridgeRow: Encodable {
    let index: Int
    let urls: [String]
  }
}

enum SearchTabStrip {
  struct Item {
    let label: String
    let frame: CGRect
    let image: Bool
  }

  enum Kind { case square, listed, label }
  struct Target: Equatable {
    let index: Int
    let kind: Kind
  }

  static func target(_ tab: SearchSpaces.Tab, pages: [SearchSpaces.Page], items: [Item]) -> Target? {
    guard !tab.ambiguous, let index = tab.index(in: pages) else { return nil }
    let pins = tab.savedPins
    let squares = pins.prefix { $0.listed != true }
    let square = squares.contains { $0.publicURL == tab.url }

    // A shortened pin can display another pin's exact title. Only ordinary
    // tabs may use a caption without first validating the saved layout.
    if !pins.contains(where: { $0.publicURL == tab.url }) {
      let matches = items.indices.filter { !items[$0].image && matchesCaption(displayName(items[$0].label), tab: tab) }
      if matches.count == 1 {
        let caption = displayName(items[matches[0]].label)
        // A pin's saved alias can outlive its page title. Even if we cannot
        // attach it to a live page, another pin cannot claim that caption.
        let claimedByPin = pins.contains { $0.publicURL != tab.url && $0.name.map(displayName) == caption }
        let claimedByPage = pages.indices.contains { i in
          guard i != index else { return false }
          let name = pages[i].displayTitle(aliases: tab.savedAliases)
          return caption == (name.isEmpty ? displayAddress(pages[i].url) : displayName(name))
        }
        let claimedByGroup = tab.savedGroups.values.contains { displayName($0.name) == caption }
        if !claimedByPin && !claimedByPage && !claimedByGroup { return Target(index: matches[0], kind: .label) }
      }
    }

    // Only pins have a public positional mapping. Private tabs cannot be
    // pinned. Require the entire saved prefix to match this live Space.
    guard pins.indices.contains(index), pages.filter({ $0.url == tab.url }).count == 1,
          pages.prefix(pins.count).map(\.url) == pins.map(\.publicURL),
          items.count >= squares.count else { return nil }

    for i in squares.indices {
      let cell = items[i]
      guard !cell.frame.isEmpty, cell.image || cell.label == pins[i].pin else { return nil }
      if i > 0 {
        let previous = items[i - 1].frame
        guard cell.frame.height == previous.height,
              cell.frame.minY >= previous.maxY ||
              (cell.frame.minY == previous.minY && cell.frame.minX >= previous.maxX) else { return nil }
      }
    }

    // Search exposes a square as one image or letter. In a row the favicon
    // and text each have their own menu, aligned on the same line.
    func isRow(_ i: Int) -> Bool {
      guard items.indices.contains(i + 1) else { return false }
      let icon = items[i], title = items[i + 1]
      return icon.image && !title.image && !title.label.isEmpty && !icon.frame.isEmpty && !title.frame.isEmpty &&
        icon.frame.maxX <= title.frame.minX && (icon.frame.minY...icon.frame.maxY).contains(title.frame.midY)
    }
    if let next = items.dropFirst(squares.count).first {
      if !squares.isEmpty && next.frame.minY < items[squares.count - 1].frame.maxY { return nil }
      if next.image && !isRow(squares.count) { return nil }
    }
    if square { return Target(index: index, kind: .square) }

    // Search can shorten several pinned titles to the same site name.
    // Require a complete strip before mapping one of those rows by order.
    var cursor = squares.count
    var previousBottom = cursor == 0 ? -CGFloat.infinity : items[cursor - 1].frame.maxY
    var target: Target?
    for page in squares.count..<pages.count {
      if let group = tab.savedGroups[page] {
        // A group contributes one heading, followed by its rows only when open.
        // Never skip an arbitrary text control to make a pin position fit.
        if tab.savedGroups[page - 1]?.id != group.id {
          guard items.indices.contains(cursor) else { return nil }
          let header = items[cursor]
          guard !header.image, !group.name.isEmpty, header.label == group.name,
                !header.frame.isEmpty, header.frame.minY >= previousBottom else { return nil }
          previousBottom = header.frame.maxY
          cursor += 1
        }
        if group.collapsed { continue }
      }
      guard isRow(cursor) else { return nil }
      let row = items[cursor].frame.union(items[cursor + 1].frame)
      guard row.minY >= previousBottom else { return nil }
      if page == index { target = Target(index: cursor + 1, kind: .listed) }
      previousBottom = row.maxY
      cursor += 2
    }
    return cursor == items.count ? target : nil
  }

  /// Search removes the rows of a collapsed group from its strip, so those tabs have no control.
  static func collapsedGroup(of tab: SearchSpaces.Tab, pages: [SearchSpaces.Page]) -> SearchSpaces.Row.Group? {
    guard let index = tab.index(in: pages), let group = tab.savedGroups[index], group.collapsed else { return nil }
    return group
  }

  static func publicSelectionIndex(in items: [(title: String, enabled: Bool)], kind: Kind = .label) -> Int? {
    let enabled = Set(items.filter(\.enabled).map(\.title))
    switch kind {
    case .square: guard enabled.isSuperset(of: ["Unpin", "Change Letter"]) else { return nil }
    case .listed: guard enabled.isSuperset(of: ["Unpin", "Show as Square"]) else { return nil }
    case .label: guard !enabled.isDisjoint(with: ["Pin", "Unpin", "Pin Split View"]) else { return nil }
    }
    let matches = items.indices.filter { items[$0].title == "Site Information…" && items[$0].enabled }
    return matches.count == 1 ? matches[0] : nil
  }

  static func displayName(_ name: String) -> String {
    name.lowercased().hasPrefix("www.") ? String(name.dropFirst(4)) : name
  }

  static func matchesCaption(_ caption: String, tab: SearchSpaces.Tab) -> Bool {
    let name = tab.title.isEmpty ? tab.pageTitle : tab.title
    return !caption.isEmpty && (name.isEmpty ? displayAddress(tab.url) : displayName(name)) == caption
  }

  static func isAddressEditorValue(_ value: String, for url: String) -> Bool {
    guard !value.isEmpty else { return false }
    if value == url { return true }
    guard let separator = url.range(of: "://") else { return false }
    let withoutScheme = String(url[separator.upperBound...])
    return value == withoutScheme || (URL(string: url)?.path() == "/" && value + "/" == withoutScheme)
  }

  static func displayAddress(_ raw: String) -> String {
    guard let url = URL(string: raw), let host = url.host() else { return raw }
    let bare = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    return url.path() == "/" ? bare : bare + url.path()
  }
}
