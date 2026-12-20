import { runScript } from "./automation";

// Only adapter code may supply the body. Window values stay data, including URLs and titles.
export function readWindow<T>(
  bundleId: string,
  body: string,
  requireWindow = true,
  ...args: string[]
): Promise<T | null> {
  return runScript(
    bundleId,
    `
function run(argv) {
  ObjC.import("AppKit");
  ObjC.import("ApplicationServices");
  ObjC.bindFunction("AXUIElementCreateApplication", ["id", ["int"]]);
  ObjC.bindFunction("AXUIElementCopyAttributeValue", ["int", ["id", "id", "id*"]]);
  ObjC.bindFunction("AXUIElementPerformAction", ["int", ["id", "id"]]);

  function attribute(element, name) {
    const value = Ref();
    const status = $.AXUIElementCopyAttributeValue(element, $(name), value);
    if (status === -25211) throw new Error("AX_ACCESS_DENIED");
    return status === 0 ? value[0] : null;
  }

  const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier($(argv[0]));
  // JXA can expose NSUInteger as a decimal string.
  if (Number(apps.count) !== 1) return "null";
  const runningApp = apps.objectAtIndex(0);
  const app = $.AXUIElementCreateApplication(runningApp.processIdentifier);
  let window = attribute(app, "AXFocusedWindow") || attribute(app, "AXMainWindow");
  if (!window) {
    const windows = attribute(app, "AXWindows");
    if (windows && Number(windows.count) === 1) window = windows.objectAtIndex(0);
  }
  if (${requireWindow} && !window) return "null";

  function text(node, name) {
    if (!node) return "";
    const value = attribute(node, name);
    if (!value) return "";
    const result = ObjC.unwrap(value.isKindOfClass($.NSURL) ? value.absoluteString : value);
    return typeof result === "string" ? result : "";
  }

  function children(node) {
    const list = node && attribute(node, "AXChildren");
    const result = [];
    if (list) for (let i = 0; i < Math.min(list.count, 100); i++) result.push(list.objectAtIndex(i));
    return result;
  }

  function press(node, modalTimeout = 0) {
    if (!node) return false;
    if (modalTimeout) {
      ObjC.bindFunction("AXUIElementSetMessagingTimeout", ["int", ["id", "float"]]);
      $.AXUIElementSetMessagingTimeout(node, modalTimeout);
    }
    const status = $.AXUIElementPerformAction(node, $("AXPress"));
    // A modal action may have started even if AX reports kAXErrorCannotComplete. Never press twice.
    return status === 0 || (modalTimeout > 0 && status === -25204);
  }

  function copiedLink(board) {
    return {
      url: ObjC.unwrap(board.stringForType($("public.url"))) || ObjC.unwrap(board.stringForType($("public.utf8-plain-text"))) || "",
      title: ObjC.unwrap(board.stringForType($("public.url-name"))) || ""
    };
  }

  function protectedTypes(types) {
    return types.containsObject($("org.nspasteboard.ConcealedType")) ||
           types.containsObject($("org.nspasteboard.TransientType"));
  }

  // Calendar and some apps expose an item's link only through a Copy action.
  // Keep old formats in native memory, never decode them or send them to Node.
  function withTemporaryClipboard(action, read, waitForCopy) {
    const board = $.NSPasteboard.generalPasteboard;
    const before = board.changeCount;
    const previous = $.NSMutableArray.alloc.init;
    const items = board.pasteboardItems;
    for (let i = 0; i < items.count; i++) {
      const item = items.objectAtIndex(i);
      const types = item.types;
      if (protectedTypes(types)) return null;
      const copy = $.NSPasteboardItem.alloc.init;
      for (let j = 0; j < types.count; j++) {
        const type = types.objectAtIndex(j);
        const data = item.dataForType(type);
        if (!data || data.isNil() || !copy.setDataForType(data, type)) return null;
      }
      previous.addObject(copy);
    }
    if (board.changeCount !== before || action() === false) return null;
    if (waitForCopy) {
      waitForCopy(board, before);
    } else {
      for (let i = 0; i < 30 && board.changeCount === before; i++) delay(0.04);
    }
    const change = board.changeCount;
    if (change === before) return null;
    // Another app can take over the clipboard while a menu or confirmation dialog is open.
    const updated = board.pasteboardItems;
    const sourceType = $("org.nspasteboard.source");
    for (let i = 0; i < updated.count; i++) {
      const item = updated.objectAtIndex(i);
      if (protectedTypes(item.types)) return null;
      if (item.types.containsObject(sourceType)) {
        const source = ObjC.unwrap(item.stringForType(sourceType));
        if (source && source !== argv[0]) return null;
      }
    }
    if (board.changeCount !== change) return null;
    let result;
    try {
      result = read(board);
      return board.changeCount === change ? result : null;
    } finally {
      // A delayed copy may instead have come from a different app. A null result declines it.
      if (result !== null && board.changeCount === change) {
        board.clearContents;
        if (Number(previous.count)) board.writeObjects(previous);
      }
    }
  }

  return JSON.stringify((() => { ${body} })());
}`,
    ...args,
  );
}
