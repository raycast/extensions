import AppKit
import ApplicationServices

/// Zen exposes background Space tabs sideways in the sidebar's AX tree.
enum ZenSpaceAccessibility {
  struct Tab {
    let element: AXUIElement
    let space: String
    let switchButton: AXUIElement
  }

  struct Sidebar {
    let strip: AXUIElement
    let tabs: [Tab]
  }

  private static func children(_ node: AXUIElement) -> [AXUIElement] {
    copyAttr(node, kAXChildrenAttribute) as? [AXUIElement] ?? []
  }

  private static func sidebar(_ window: AXUIElement) -> Sidebar? {
    func findToolbar(_ node: AXUIElement, _ depth: Int) -> AXUIElement? {
      let (role, id) = FirefoxHelper.roleAndDomId(node)
      if role == "AXToolbar" && id == "TabsToolbar" { return node }
      guard depth < 8, ["AXWindow", "AXGroup", "AXSplitGroup", "AXScrollArea"].contains(role),
        id != "tabbrowser-tabpanels" else { return nil }
      for child in children(node) {
        if let toolbar = findToolbar(child, depth + 1) { return toolbar }
      }
      return nil
    }
    guard let toolbar = findToolbar(window, 0) else { return nil }
    let controls = children(toolbar)
    guard let group = controls.first(where: { stringAttr($0, "AXDOMIdentifier") == "tabbrowser-tabs" }),
      let strip = children(group).first(where: { stringAttr($0, "AXDOMIdentifier") == "zen-tabs-wrapper" }),
      let footer = controls.first(where: { stringAttr($0, "AXDOMIdentifier") == "zen-sidebar-foot-buttons" })
    else { return nil }
    let buttons = children(footer).filter {
      stringAttr($0, kAXRoleAttribute) == "AXButton" && stringAttr($0, "AXDOMIdentifier").isEmpty
    }
    let byName = Dictionary(grouping: buttons) { stringAttr($0, kAXTitleAttribute) }
    var tabs: [Tab] = []
    var space: (name: String, button: AXUIElement)?
    var seenHeaders = Set<String>()
    for child in children(strip) {
      let (role, id) = FirefoxHelper.roleAndDomId(child)
      if id == "tabs-newtab-button" { space = nil; continue }
      if role == "AXGroup" {
        let contents = children(child)
        if contents.count == 1, stringAttr(contents[0], kAXRoleAttribute) == "AXStaticText" {
          let name = stringAttr(contents[0], kAXValueAttribute)
          space = nil
          if let matching = byName[name], !name.isEmpty {
            guard matching.count == 1, seenHeaders.insert(name).inserted else { return nil }
            space = (name, matching[0])
          }
        }
      }
      if let space, stringAttr(child, kAXSubroleAttribute) == "AXTabButton" {
        tabs.append(Tab(element: child, space: space.name, switchButton: space.button))
      }
    }
    return tabs.isEmpty ? nil : Sidebar(strip: strip, tabs: tabs)
  }

  static func list(window: AXUIElement, windowID: CGWindowID, references: TabReferenceStore,
                   activeURL: String) -> [FirefoxHelper.BrowserTabOutput]? {
    guard let sidebar = sidebar(window) else { return nil }
    return sidebar.tabs.enumerated().compactMap { index, tab in
      let id = references.register(windowId: windowID, element: tab.element, fallbackIndex: index)
      guard TabReferenceStore.isRetainedID(id) else { return nil }
      let info = FirefoxHelper.readTabInfo(tab.element)
      return FirefoxHelper.BrowserTabOutput(id: id, title: info.title, url: info.selected ? activeURL : "",
                                            workspace: tab.space)
    }
  }

  private static func frame(_ node: AXUIElement) -> CGRect? {
    guard let raw = copyAttr(node, "AXFrame"), CFGetTypeID(raw as CFTypeRef) == AXValueGetTypeID() else { return nil }
    var rect = CGRect.zero
    guard AXValueGetValue(raw as! AXValue, .cgRect, &rect), rect.width > 0 else { return nil }
    return rect
  }

  private static func inCurrentSpace(_ element: AXUIElement, strip: AXUIElement) -> Bool {
    guard let tab = frame(element), let viewport = frame(strip) else { return false }
    return tab.midX >= viewport.minX && tab.midX <= viewport.maxX
  }

  static func focus(window: AXUIElement, windowID: CGWindowID, tabID: String,
                    references: TabReferenceStore) throws {
    let failure = NSError(domain: "ZenAccessibility", code: 1, userInfo: [
      NSLocalizedDescriptionKey: "Could not verify the Zen Space and tab. Show the sidebar and refresh App Hopper."
    ])
    func locate() -> (Sidebar, Tab)? {
      guard TabReferenceStore.isRetainedID(tabID), let sidebar = sidebar(window),
        let index = references.resolve(tabId: tabID, windowId: windowID, tabs: sidebar.tabs.map(\.element),
                                       expectedTitle: "", title: FirefoxHelper.tabTitle) else { return nil }
      return (sidebar, sidebar.tabs[index])
    }
    guard let (before, original) = locate() else { throw failure }
    if !inCurrentSpace(original.element, strip: before.strip) {
      guard AXUIElementPerformAction(original.switchButton, kAXPressAction as CFString) == .success else { throw failure }
      for _ in 0..<25 {
        if inCurrentSpace(original.element, strip: before.strip) { break }
        Thread.sleep(forTimeInterval: 0.025)
      }
    }
    guard let (after, target) = locate(), original.space == target.space,
      inCurrentSpace(target.element, strip: after.strip),
      AXUIElementPerformAction(target.element, kAXPressAction as CFString) == .success else { throw failure }
    for _ in 0..<25 {
      if FirefoxHelper.isTabSelected(target.element), inCurrentSpace(target.element, strip: after.strip) { return }
      Thread.sleep(forTimeInterval: 0.025)
    }
    throw failure
  }
}
