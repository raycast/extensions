// Executed by macOS osascript (JavaScript for Automation).
/* global ObjC, $ */
ObjC.import("AppKit");
ObjC.import("ApplicationServices");

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- osascript entry point.
function run([bundleId, chord]) {
  if (!$.AXIsProcessTrusted()) return "Allow Raycast in Privacy & Security → Accessibility.";
  const target = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  if (ObjC.unwrap(target.bundleIdentifier) !== bundleId) return "The selected app is no longer active.";
  const { flags, character, code } = JSON.parse(chord);
  let key = code;
  let eventFlags = flags;
  if (key === undefined) {
    // Resolve the printable key on the current keyboard layout, not a US key-code table.
    // Prefer the base key before inferring modifiers needed to type a symbol.
    const shift = $.NSEventModifierFlagShift;
    const option = $.NSEventModifierFlagOption;
    for (const layoutFlags of [0, shift, option, shift | option]) {
      for (let i = 0; i <= 50; i++) {
        if ([36, 48, 49].includes(i)) continue;
        const event = $.CGEventCreateKeyboardEvent(null, i, true);
        const text = ObjC.unwrap($.NSEvent.eventWithCGEvent(event).charactersByApplyingModifiers(layoutFlags));
        if (text && text.toLowerCase() === character) {
          key = i;
          eventFlags |= layoutFlags;
          break;
        }
      }
      if (key !== undefined) break;
    }
    if (key === undefined) return "This key is not available on the current keyboard layout.";
  }
  for (const down of [true, false]) {
    const event = $.CGEventCreateKeyboardEvent(null, key, down);
    $.CGEventSetFlags(event, eventFlags);
    $.CGEventPostToPid(target.processIdentifier, event);
  }
  return "";
}
