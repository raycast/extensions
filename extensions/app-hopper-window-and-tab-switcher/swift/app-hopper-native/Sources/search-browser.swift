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
        throw failure("Search did not respond. Check for a macOS Automation prompt, then refresh the list.")
      }
      throw failure("Unable to read Search tabs. Refresh the list.")
    }
    func text(_ item: NSAppleEventDescriptor?) -> String? {
      guard let item, item.descriptorType != typeType else { return nil }
      return item.stringValue
    }
    let cgWindows = CGWindowListCopyWindowInfo(.optionAll, kCGNullWindowID) as? [[String: Any]] ?? []
    let native = cgWindows.filter { ($0[kCGWindowOwnerPID as String] as? Int32) == app.processIdentifier }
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
      let info = native.first { ($0[kCGWindowNumber as String] as? Int32) == wid }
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

  private static func controls(_ root: AXUIElement, excluding subtree: AXUIElement? = nil,
                               where matches: (AXUIElement, String) -> Bool) -> [AXUIElement] {
    var found: [AXUIElement] = []
    var stack = [root]
    var count = 0
    while let node = stack.popLast(), count < 600 {
      count += 1
      if let subtree, CFEqual(node, subtree) { continue }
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

  private static func showTabStrip(app: AXUIElement) throws -> String? {
    let items = menuItems("View", app: app)
    for (show, hide) in [("Show Sidebar", "Hide Sidebar"), ("Show Tab Bar", "Hide Tab Bar")] {
      guard let item = items.first(where: { named($0, show) && boolAttr($0, kAXEnabledAttribute) }) else { continue }
      // The icons-only preference changes this menu into a width toggle after
      // showing the sidebar, so it cannot restore a folded sidebar.
      let prefs = UserDefaults(suiteName: bundle)
      if show == "Show Sidebar", prefs?.bool(forKey: "sidebar.foldIcons") == true,
         prefs?.bool(forKey: "sidebar.hides") != true { return nil }
      try press(item)
      _ = wait { menuItems("View", app: app).first { named($0, hide) } }
      return hide
    }
    return nil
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

  private static func switchSpace(_ next: String, from current: String, window: AXUIElement, app: AXUIElement) throws {
    // In the one-button-per-Space layout, the current button is marked selected.
    let spaceButtons = controls(window) { node, role in
      role == "AXButton" && named(node, current) && stringAttr(node, kAXHelpAttribute).contains("click for the space’s menu")
    }
    if spaceButtons.count == 1, let container = copyAttr(spaceButtons[0], kAXParentAttribute) {
      let direct = children(container as! AXUIElement).filter { named($0, next) && stringAttr($0, kAXRoleAttribute) == "AXButton" }
      if direct.count == 1 { try press(direct[0]); return }
    }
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

  private static func suggestionRows(_ picker: AXUIElement) -> [[String]] {
    // Search draws each suggestion as a horizontal line of labels. A favicon can
    // also be a letter. Count whole lines, including ones with identical text.
    var rows: [[String]] = []
    var lastY: CGFloat?
    for node in children(picker) where stringAttr(node, kAXRoleAttribute) == "AXStaticText" {
      guard let raw = copyAttr(node, kAXPositionAttribute), CFGetTypeID(raw as CFTypeRef) == AXValueGetTypeID()
      else { return [] }
      var point = CGPoint.zero
      guard AXValueGetValue(raw as! AXValue, .cgPoint, &point) else { return [] }
      if let y = lastY, abs(point.y - y) <= 6 {
        rows[rows.count - 1].append(stringAttr(node, kAXValueAttribute))
      } else {
        rows.append([stringAttr(node, kAXValueAttribute)])
        lastY = point.y
      }
    }
    return rows
  }

  private static func hasAction(_ element: AXUIElement, _ action: String) -> Bool {
    var actions: CFArray?
    return AXUIElementCopyActionNames(element, &actions) == .success && (actions as? [String])?.contains(action) == true
  }

  // The switcher mixes private and public tabs. Its address can also differ from
  // AppleScript's committed page URL. Use it only to read the tab's displayed name.
  private static func chooseTab(_ tab: SearchSpaces.Tab, live: SearchSpaces.LiveWindow,
                                window: AXUIElement, axApp: AXUIElement, app: NSRunningApplication) throws {
    let pid = app.processIdentifier
    let address = SearchTabPicker.displayAddress(tab.url)
    let ambiguous = failure("Search could not distinguish this tab. Select it in Search.")
    func stillListed() throws -> Bool {
      guard let fresh = try readWindows(app, windowID: live.id).first(where: { $0.id == live.id }) else { return false }
      return fresh.workspace == live.workspace && fresh.profile == live.profile &&
        tab.index(in: fresh.pages) != nil &&
        fresh.pages.filter { SearchTabPicker.displayAddress($0.url) == address && $0.title == tab.pageTitle }.count == 1
    }
    guard !address.isEmpty, try stillListed() else { throw ambiguous }
    guard let rawMenu = copyAttr(axApp, kAXMenuBarAttribute) else { throw failure("Search’s Tabs menu is unavailable.") }
    let bar = rawMenu as! AXUIElement
    let menu = children(bar).first { named($0, "Tabs") }.flatMap { children($0).first }
    guard let menu, let action = children(menu).first(where: { named($0, "Search Tabs…") }) else {
      throw failure("Search’s tab switcher is unavailable.")
    }

    try press(action)
    guard let field: AXUIElement = wait({
      controls(window) { node, role in role == "AXTextField" && named(node, "Switch to an open tab") }.first
    }), let parent = copyAttr(field, kAXParentAttribute) else { throw failure("Search did not open its tab switcher.") }
    defer {
      if named(field, "Switch to an open tab") { dismissField(field, in: window, pid: pid, wid: live.id) }
    }
    let picker = parent as! AXUIElement
    let titleQuery = tab.title.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    var queries = SearchTabPicker.queries(for: address)
    if !titleQuery.isEmpty && !queries.contains(titleQuery) { queries.insert(titleQuery, at: min(1, queries.count)) }
    for query in queries {
      guard AXUIElementSetAttributeValue(field, kAXValueAttribute as CFString, query as CFString) == .success else { break }
      func choice() -> SearchTabPicker.Choice? {
        SearchTabPicker.choice(rows: suggestionRows(picker), address: address, query: query, tab: tab)
      }
      guard let candidate = wait(seconds: 0.35, choice) else { continue }
      guard try stillListed() else { throw ambiguous }
      try ensureFocus(window, pid: pid, id: live.id)
      guard choice() == candidate else { continue }
      if candidate.fromBlank && children(menu).contains(where: { named($0, "Add Page to Split View") }) {
        throw failure("Select the tab in Search to keep the empty split pane in place.")
      }
      // Showing the sidebar or switching Spaces can rebuild the strip. Resolve
      // its labels after the picker settles, excluding the picker's own rows.
      func matchingLabels() -> [AXUIElement] {
        controls(window, excluding: picker) { label, role in
          let name: String
          if role == "AXUnknown", let parent = copyAttr(label, kAXParentAttribute),
             named(parent as! AXUIElement, "Split tabs") {
            name = stringAttr(label, kAXDescriptionAttribute)
          } else {
            guard role == "AXStaticText" || role == "AXImage", hasAction(label, kAXShowMenuAction) else { return false }
            let value = stringAttr(label, kAXValueAttribute)
            name = value.isEmpty ? stringAttr(label, kAXDescriptionAttribute) : value
          }
          return !name.isEmpty && SearchTabPicker.displayName(name) == candidate.caption
        }
      }
      let matches = matchingLabels()
      guard matches.count == 1 else { throw ambiguous }
      if stringAttr(matches[0], kAXRoleAttribute) == "AXUnknown" {
        // The switcher can cover the pane. Closing it can also rebuild the strip.
        dismissField(field, in: window, pid: pid, wid: live.id)
        guard try stillListed() else { throw ambiguous }
        let panes = matchingLabels()
        guard panes.count == 1, stringAttr(panes[0], kAXRoleAttribute) == "AXUnknown" else { throw ambiguous }
        try selectPublicTab(in: window) { try openSplitPaneMenu(panes[0], pid: pid, wid: live.id) }
      } else {
        try selectPublicTab(in: window) {
          AXUIElementSetMessagingTimeout(matches[0], 0.2)
          let result = AXUIElementPerformAction(matches[0], kAXShowMenuAction as CFString)
          guard result == .success || result == .cannotComplete else { throw ambiguous }
        }
      }
      return
    }
    throw ambiguous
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
  private static func selectPublicTab(in window: AXUIElement, openMenu: () throws -> Void) throws {
    let unavailable = failure("Show Search’s tab strip and select the tab in Search.")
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
    guard let index = SearchTabPicker.publicSelectionIndex(in: commands),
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
    try ensureFocus(window, pid: pid, id: wid)
    let axApp = AXUIElementCreateApplication(pid)
    let needsControls = target.workspace != live.workspace || (!manual && !target.isSelected(in: live, from: live))
    let restoreStrip = needsControls ? try showTabStrip(app: axApp) : nil
    defer {
      if let restoreStrip, isFocusedWindow(pid: pid, windowId: wid),
         let item = menuItems("View", app: axApp).first(where: { named($0, restoreStrip) }) { try? press(item) }
    }
    if let next = target.workspace, live.workspace != next {
      guard let current = live.workspace else { throw failure("Search did not report the window’s current Space.") }
      try switchSpace(next, from: current, window: window, app: axApp)
      guard let switched: SearchSpaces.LiveWindow = try wait(seconds: 3, {
        try readWindows(app, windowID: wid).first {
          $0.id == wid && $0.workspace == next && $0.profile == live.profile && (manual || target.index(in: $0.pages) != nil)
        }
      }) else { throw failure("Search did not expose the requested tab after switching Spaces. Refresh the list.") }
      live = switched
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
      // Site Information opens the tab’s address editor. Dismiss it after its
      // public tab is verified, while Search still owns the keyboard.
      if let raw = copyAttr(axApp, kAXFocusedUIElementAttribute),
         stringAttr(raw as! AXUIElement, kAXRoleAttribute) == "AXTextField",
         SearchTabPicker.isAddressEditorValue(stringAttr(raw as! AXUIElement, kAXValueAttribute), for: target.url) {
        dismissField(raw as! AXUIElement, in: window, pid: pid, wid: wid)
      }
    }
    try ensureFocus(window, pid: pid, id: wid)
    print("ok")
  }
}

// Search 1.0.23 filters its switcher by the displayed address and the tab’s
// custom label. Its last row always describes what submitting the typed query
// would open. A second candidate at the same address can be a private tab.
enum SearchTabPicker {
  struct Choice: Equatable {
    let caption: String
    let fromBlank: Bool
  }

  static func publicSelectionIndex(in items: [(title: String, enabled: Bool)]) -> Int? {
    let publicPinCommands = ["Pin", "Unpin", "Pin Split View"]
    guard items.contains(where: { $0.enabled && publicPinCommands.contains($0.title) }) else { return nil }
    let matches = items.indices.filter { items[$0].title == "Site Information…" && items[$0].enabled }
    return matches.count == 1 ? matches[0] : nil
  }

  static func displayName(_ name: String) -> String {
    name.lowercased().hasPrefix("www.") ? String(name.dropFirst(4)) : name
  }

  static func matchesCaption(_ caption: String, tab: SearchSpaces.Tab) -> Bool {
    let names = [tab.title, tab.pageTitle].filter { !$0.isEmpty }
    if names.isEmpty { return !caption.isEmpty && displayAddress(tab.url) == caption }
    return names.contains { displayName($0) == caption }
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

  static func queries(for address: String) -> [String] {
    // The switcher lowercases the query, but compares it with the original URL.
    // Keep the distinguishing suffix, including when two pages differ only there.
    let pieces = address.split { String($0).lowercased() != String($0) }
    var queries: [String] = []
    for part in pieces.sorted(by: { $0.count > $1.count }) {
      for value in [part, part.dropFirst(), part.dropLast()] {
        let query = String(value)
        if !query.isEmpty && !queries.contains(query) { queries.append(query) }
      }
    }
    return Array(queries.prefix(5))
  }

  static func choice(rows: [[String]], address: String, query: String, tab: SearchSpaces.Tab? = nil) -> Choice? {
    // Search caps results at three open tabs. At the cap, an indistinguishable
    // private tab could be outside the visible rows.
    guard !query.isEmpty, (address.contains(query) || tab?.title.lowercased().contains(query) == true), (2...3).contains(rows.count),
          let fallback = rows.last else { return nil }
    let open = rows.dropLast()
    let matches = open.filter { row in
      guard row.last == address, let caption = row.dropLast().last else { return false }
      return tab.map { matchesCaption(caption, tab: $0) } ?? true
    }
    guard open.allSatisfy({ (2...3).contains($0.count) }), matches.count == 1,
          let caption = matches[0].dropLast().last, !caption.isEmpty else { return nil }
    let displayed = displayName(query)
    let words = Array(fallback.suffix(2))
    // For an untitled page the full-address query and the open tab can have the
    // same row key. Search then renders its fallback twice. Try a shorter query.
    guard !open.contains(where: { Array($0.suffix(2)) == words }) else { return nil }
    if words == ["Open in a new tab", displayed] || words == [displayed, "Search in a new tab"] {
      return Choice(caption: caption, fromBlank: false)
    }
    if words == ["Open in this tab", displayed] || words == [displayed, "Search in this tab"] {
      return Choice(caption: caption, fromBlank: true)
    }
    return nil
  }
}
