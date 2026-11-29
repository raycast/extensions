// Executed by macOS osascript (JavaScript for Automation), not Node.
/* global ObjC, $ */
ObjC.import("AppKit");
ObjC.import("CoreGraphics");

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- osascript calls run by convention.
function run() {
  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  // Command-key equivalents should go to the recorder, not the launcher.
  const window = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer(
    $.NSMakeRect(0, 0, 320, 128),
    $.NSWindowStyleMaskTitled,
    $.NSBackingStoreBuffered,
    false
  );
  window.title = "Record Hotkey";
  window.becomesKeyOnlyIfNeeded = false;
  window.hidesOnDeactivate = false;
  window.level = $.NSPopUpMenuWindowLevel;
  function centerLabel(label, y, height) {
    const panelWidth = window.contentView.bounds.size.width;
    const width = Math.min(Math.ceil(label.intrinsicContentSize.width), panelWidth - 24);
    label.frame = $.NSMakeRect((panelWidth - width) / 2, y, width, height);
  }
  const hint = $.NSTextField.labelWithString("");
  function showRemaining(seconds) {
    hint.stringValue = `Press the keys together. ${seconds}s remaining.`;
    centerLabel(hint, 92, 20);
  }
  showRemaining(10);
  window.contentView.addSubview(hint);
  const idle = "Waiting for keys…";
  const preview = $.NSTextField.labelWithString(idle);
  preview.font = $.NSFont.systemFontOfSize(22);
  function updatePreview(text) {
    preview.stringValue = text;
    centerLabel(preview, 48, 36);
  }
  updatePreview(idle);
  window.contentView.addSubview(preview);
  const cancel = $.NSButton.buttonWithTitleTargetAction("Cancel", window, "orderOut:");
  const escape = $.NSButton.buttonWithTitleTargetAction("Use Esc", window, "orderOut:");
  escape.setButtonType($.NSButtonTypePushOnPushOff);
  escape.frame = $.NSMakeRect(68, 10, 88, 30);
  window.contentView.addSubview(escape);
  cancel.frame = $.NSMakeRect(164, 10, 88, 30);
  window.contentView.addSubview(cancel);
  void window.center; // JXA invokes zero-argument Cocoa methods on property access.
  app.activateIgnoringOtherApps(true);
  window.makeKeyAndOrderFront(null);

  const special = {
    // macOS virtual key codes for F1–F20, in function-key order.
    ...Object.fromEntries([122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90]
      .map((keyCode, i) => [keyCode, `F${i + 1}`])),
    36: "Return",
    48: "Tab",
    49: "Space",
    51: "Delete",
    53: "Esc",
    117: "Forward Delete",
    123: "←",
    124: "→",
    125: "↓",
    126: "↑",
    115: "Home",
    119: "End",
    116: "Page Up",
    121: "Page Down",
  };
  function modifierPrefix(flags) {
    return [
      [18, "⌃"],
      [19, "⌥"],
      [17, "⇧"],
      [20, "⌘"],
    ]
      .filter(([bit]) => flags & (1 << bit))
      .map(([, symbol]) => symbol)
      .join("");
  }
  let captured = "";
  let deadline = $.NSDate.dateWithTimeIntervalSinceNow(10);
  let displayedSeconds = 10;
  // Some shortcuts never reach AppKit as keyDown. Check only Escape, while this panel has focus.
  const session = $.kCGEventSourceStateCombinedSessionState;
  let escapeWasDown = $.CGEventSourceKeyState(session, 53);
  function finishChord(chord) {
    captured = chord;
    updatePreview(chord);
    void window.displayIfNeeded;
    deadline = $.NSDate.dateWithTimeIntervalSinceNow(0.55);
  }
  try {
    while (window.isVisible) {
      const remaining = deadline.timeIntervalSinceNow;
      if (remaining <= 0) return captured || ":timeout";
      if (!captured && window.isKeyWindow) {
        const down = $.CGEventSourceKeyState(session, 53);
        if (down && !escapeWasDown) finishChord(modifierPrefix($.CGEventSourceFlagsState(session)) + "Esc");
        escapeWasDown = down;
      }
      const seconds = Math.ceil(remaining);
      if (!captured && seconds !== displayedSeconds) {
        displayedSeconds = seconds;
        showRemaining(seconds);
        void window.displayIfNeeded;
      }
      const event = app.nextEventMatchingMaskUntilDateInModeDequeue(
        0xffffffff, // Include keyboard, mouse and window events without rounding a 64-bit mask in JS.
        captured ? deadline : $.NSDate.dateWithTimeIntervalSinceNow(Math.min(remaining, 0.016)),
        $.NSDefaultRunLoopMode,
        true
      );
      if (!event || event.isNil()) continue;
      if (
        event.type === $.NSEventTypeKeyDown ||
        event.type === $.NSEventTypeFlagsChanged ||
        (event.type === $.NSEventTypeKeyUp && event.keyCode === 53)
      ) {
        const prefix = modifierPrefix(event.modifierFlags);
        if (event.type === $.NSEventTypeFlagsChanged) {
          if (!captured) {
            updatePreview(prefix || idle);
            void window.displayIfNeeded;
          }
          continue;
        }

        if (captured || (event.type === $.NSEventTypeKeyDown && event.isARepeat)) continue;
        const raw = special[event.keyCode] ? "" : ObjC.unwrap(event.charactersByApplyingModifiers(0)) || "";
        const code = raw.charCodeAt(0);
        const key =
          special[event.keyCode] || (code >= 0xf704 && code <= 0xf726 ? "F" + (code - 0xf703) : raw.toUpperCase());
        if (
          special[event.keyCode] ||
          (key && code >= 32 && !(code >= 127 && code < 160) && !/[\uf700-\uf8ff]/.test(key))
        ) {
          finishChord(prefix + key);
        }
      } else {
        app.sendEvent(event);
        if (escape.state === 1) return modifierPrefix(event.modifierFlags) + "Esc";
      }
    }
  } finally {
    window.orderOut(null);
  }
  return "";
}
