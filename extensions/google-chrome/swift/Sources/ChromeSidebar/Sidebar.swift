import AppKit
import ApplicationServices
import RaycastSwiftMacros

private func value(_ element: AXUIElement, _ attribute: String) -> CFTypeRef? {
    var result: CFTypeRef?
    AXUIElementCopyAttributeValue(element, attribute as CFString, &result)
    return result
}

private func sidebarButton(in element: AXUIElement) -> AXUIElement? {
    // Only traverse Chrome's controls. Never inspect the page's accessibility tree.
    for child in value(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] {
        switch value(child, kAXRoleAttribute) as? String {
        case kAXGroupRole:
            if let button = sidebarButton(in: child) { return button }
        case kAXButtonRole:
            let name = value(child, kAXDescriptionAttribute) as? String ?? ""
            if name.hasSuffix("(⇧⌘L)") || name == "Collapse Tabs" || name == "Expand Tabs" {
                return child
            }
        default:
            continue
        }
    }
    return nil
}

@raycast func toggleSidebar() throws {
    guard let chrome = NSRunningApplication.runningApplications(withBundleIdentifier: "com.google.Chrome").first else {
        throw SidebarError("Open a Chrome window first.")
    }
    let app = AXUIElementCreateApplication(chrome.processIdentifier)
    guard let window = value(app, kAXFocusedWindowAttribute) else {
        // A successful window lookup already confirms Accessibility access.
        guard AXIsProcessTrusted() else {
            throw SidebarError("Allow Raycast in System Settings > Privacy & Security > Accessibility.")
        }
        throw SidebarError("Open a Chrome window first.")
    }
    guard let button = sidebarButton(in: window as! AXUIElement) else {
        throw SidebarError("Could not find the sidebar button. Check that vertical tabs are enabled.")
    }
    if !chrome.isActive { chrome.activate(options: []) }
    guard AXUIElementPerformAction(button, kAXPressAction as CFString) == .success else {
        throw SidebarError("Chrome could not press the sidebar button.")
    }
}

private struct SidebarError: Error, CustomStringConvertible {
    let description: String

    init(_ message: String) { description = message }
}
