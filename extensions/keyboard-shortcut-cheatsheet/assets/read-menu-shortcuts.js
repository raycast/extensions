// Executed by macOS osascript (JavaScript for Automation).
/* global ObjC, $, Ref */
ObjC.import("AppKit");
ObjC.import("ApplicationServices");

function attribute(element, name) {
  const value = Ref();
  if ($.AXUIElementCopyAttributeValue(element, $(name), value) !== 0) return undefined;
  // JXA can expose the CFTypeRef output as an opaque pointer, even for AX elements and NSArrays.
  const result = value[0];
  return result instanceof Ref ? ObjC.castRefToObject(result) : result;
}

function scalar(element, name) {
  const value = attribute(element, name);
  return value === undefined ? undefined : ObjC.unwrap(value);
}

const special = {
  " ": "Space",
  "\t": "⇥",
  "\r": "↩",
  "\u001b": "⎋",
  "\b": "⌫",
  "\u007f": "⌫",
  "\uf728": "⌦",
  "\uf729": "Home",
  "\uf72b": "End",
  "\uf72c": "Page Up",
  "\uf72d": "Page Down",
  "\uf700": "↑",
  "\uf701": "↓",
  "\uf702": "←",
  "\uf703": "→",
};
const virtual = {
  36: "↩",
  48: "⇥",
  49: "Space",
  51: "⌫",
  53: "⎋",
  115: "Home",
  116: "Page Up",
  117: "⌦",
  119: "End",
  121: "Page Down",
  123: "←",
  124: "→",
  125: "↓",
  126: "↑",
};
[122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90].forEach((code, i) => {
  special[String.fromCharCode(0xf704 + i)] = virtual[code] = `F${i + 1}`;
});

function shortcut(element) {
  const char = scalar(element, "AXMenuItemCmdChar");
  const label = special[char] ?? (char && !/[\ue000-\uf8ff]/.test(char) ? char : undefined);
  const key = label ?? virtual[scalar(element, "AXMenuItemCmdVirtualKey")];
  if (!key) return;
  const mods = scalar(element, "AXMenuItemCmdModifiers");
  if (mods === undefined) return;
  // AX modifier bits: Command is implicit unless bit 3 is set.
  return (mods & 4 ? "⌃" : "") + (mods & 2 ? "⌥" : "") + (mods & 1 ? "⇧" : "") + (mods & 8 ? "" : "⌘") + key;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- osascript entry point.
function run([bundleId, selection]) {
  const fail = (error) => JSON.stringify({ error });
  if (!$.AXIsProcessTrusted())
    return fail("Allow Raycast in System Settings → Privacy & Security → Accessibility, then reopen this command.");
  const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId);
  if (!apps.count) return fail("The selected application is no longer running.");
  if (apps.count > 1)
    return fail("Multiple instances of this app are running. Close the other instances and try again.");
  const selected = selection ? JSON.parse(selection) : undefined;
  const pid = apps.firstObject.processIdentifier;
  if (
    selected &&
    (selected.pid !== pid || $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier !== pid)
  )
    return fail("The selected app is no longer active. Focus it and reopen this command.");
  const app = $.AXUIElementCreateApplication(pid);
  const menu = attribute(app, "AXMenuBar");
  if (!menu) return fail("This application did not expose a readable menu bar.");
  if (selected) {
    let element = menu;
    const titles = [];
    for (const index of selected.indices) {
      const children = attribute(element, "AXChildren");
      if (!children || index >= children.count) return fail("The menu changed. Reopen this command.");
      element = children.objectAtIndex(index);
      const role = scalar(element, "AXRole");
      if (role === "AXMenuBarItem" || role === "AXMenuItem") {
        const title = scalar(element, "AXTitle");
        if (title) titles.push(title);
      }
    }
    if (
      scalar(element, "AXRole") !== "AXMenuItem" ||
      JSON.stringify(titles) !== JSON.stringify(selected.titles) ||
      shortcut(element) !== selected.keys
    )
      return fail("The menu changed. Reopen this command.");
    if (!scalar(element, "AXEnabled")) return fail("This menu item is not enabled.");
    if ($.AXUIElementPerformAction(element, $("AXPress")) !== 0)
      return fail("The application could not perform this menu action.");
    return JSON.stringify({ ok: true });
  }
  const items = [];
  function visit(element, path, indices) {
    const role = scalar(element, "AXRole");
    const title = role === "AXMenuBarItem" || role === "AXMenuItem" ? scalar(element, "AXTitle") : undefined;
    if (title && role === "AXMenuItem") {
      const keys = shortcut(element);
      if (keys) items.push({ pid, title, titles: path.concat(title), indices, keys });
    }
    const children = attribute(element, "AXChildren");
    const next = title ? path.concat(title) : path;
    for (let i = 0; children && i < children.count; i++) visit(children.objectAtIndex(i), next, indices.concat(i));
  }
  visit(menu, [], []);
  return JSON.stringify({ items });
}
