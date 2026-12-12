import AppKit
import SwiftUI

/// A single window stays anchored when a slow refresh finishes.
@MainActor
final class ResultPanel {
  private let panel = NSPanel(
    contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered,
    defer: false)
  private let screen: NSScreen
  private let replacement = Notification.Name("com.raycast.bellhop.newSummary")
  private let owner = String(ProcessInfo.processInfo.processIdentifier)
  private var observer: NSObjectProtocol?
  private var dismissal: DispatchWorkItem?

  /// Configure a mouse-transparent panel outside the normal keyboard window cycle.
  init(screen: NSScreen) {
    self.screen = screen
    panel.isOpaque = false
    panel.hasShadow = true
    panel.backgroundColor = .clear
    panel.hidesOnDeactivate = false
    panel.ignoresMouseEvents = true
    panel.level = .statusBar
    panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient, .ignoresCycle]
    panel.isReleasedWhenClosed = false
  }

  /// Replace content without activating the app. Acknowledge the frame only after
  /// ordering the panel and verifying the window did not become key.
  func show(_ summary: Summary) {
    dismissal?.cancel()
    let card = NSHostingView(rootView: SummaryCard(summary: summary, animate: !panel.isVisible))
    let size = card.fittingSize
    let rect = (summary.placement ?? .bottom).frame(in: screen.visibleFrame, size: size)
    let first = !panel.isVisible
    panel.contentView = card
    panel.setFrame(rect, display: true)
    // Post only the process ID. Do not include names, app identifiers or counts
    // in a distributed notification visible to other processes.
    if first {
      let center = DistributedNotificationCenter.default()
      let ownID = owner
      observer = center.addObserver(forName: replacement, object: nil, queue: .main) { event in
        if let sender = event.object as? String, sender != ownID { exit(0) }
      }
      center.postNotificationName(
        replacement, object: owner, userInfo: nil, deliverImmediately: true)
      panel.orderFrontRegardless()
    }
    panel.displayIfNeeded()
    guard panel.isVisible, !panel.isKeyWindow else { exit(70) }
    let pending = summary.kind == .pending
    FileHandle.standardOutput.write(Data((pending ? "pending\n" : "ready\n").utf8))
    // The pending deadline also closes an abandoned panel if its writer stalls.
    let item = DispatchWorkItem { [weak self] in
      guard let self else { return }
      NSAnimationContext.runAnimationGroup { animation in
        animation.duration = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? 0 : 0.18
        self.panel.animator().alphaValue = 0
      } completionHandler: {
        Task { @MainActor in NSApp.terminate(nil) }
      }
    }
    dismissal = item
    DispatchQueue.main.asyncAfter(
      deadline: .now() + (pending ? 40 : summary.lifetime), execute: item)
  }
}
