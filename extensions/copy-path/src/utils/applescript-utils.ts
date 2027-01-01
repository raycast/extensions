import { runAppleScript } from "@raycast/utils";
import * as os from "node:os";
import { Application, Clipboard } from "@raycast/api";

const APPLESCRIPT_TIMEOUT_MS = 5000;
const VSCODE_SENTINEL_CLIPBOARD = "__raycast_copy_path_no_active_file__";
const NOTION_SENTINEL_CLIPBOARD = "__raycast_copy_path_no_notion_link__";
const NOTION_COPY_LINK_WAIT_MS = 400;
const NOTION_COPY_SELECTION_WAIT_MS = 600;
const NOTION_CLIPBOARD_POLL_MS = 50;

export const scriptFinderPath = `
if application "Finder" is not running then
    return "Finder not running"
end if

tell application "Finder"
    return POSIX path of ((insertion location) as alias)
end tell
`;

// finder path, with / at the end
export const getFocusFinderPath = async () => {
  try {
    return await runAppleScript(scriptFinderPath, { timeout: APPLESCRIPT_TIMEOUT_MS });
  } catch (e) {
    return os.homedir();
  }
};

export const scriptQSpacePath = `
tell application id "com.jinghaoshe.qspace.pro"
  set urlList to {}
  set hasUnifiedSelection to false
  set currentSelection to {}

  -- Newer QSpace versions choose the front window or active desktop for us.
  -- An empty selection is meaningful: do not pick up a stale desktop selection.
  try
    set currentSelection to get selection
    set hasUnifiedSelection to true
  end try

  if hasUnifiedSelection then
    repeat with itemRef in currentSelection
      set end of urlList to urlstr of itemRef
    end repeat
  else
    -- Retain compatibility with versions that only expose selected items.
    try
      repeat with itemRef in selected items
        set end of urlList to urlstr of itemRef
      end repeat
    end try
    if (count of urlList) = 0 then
      try
        repeat with desktopRef in qs desktops
          repeat with itemRef in selected items of desktopRef
            set end of urlList to urlstr of itemRef
          end repeat
        end repeat
      end try
    end if
  end if

  if (count of urlList) = 0 then
    try
      set end of urlList to urlstr of root item
    end try
  end if

  set AppleScript's text item delimiters to linefeed
  return urlList as text
end tell
`;

export const getQSpacePathUrls = async () => {
  try {
    return await runAppleScript(scriptQSpacePath, { timeout: APPLESCRIPT_TIMEOUT_MS });
  } catch (e) {
    return "";
  }
};

export const scriptWindowPath = (app: Application) => `
set windowPath to ""
tell application "System Events"
	tell process "${app.name}"
		tell (1st window whose value of attribute "AXMain" is true)
			try
				set windowPath to value of attribute "AXDocument"
			on error
				set windowPath to ""
			end try
		end tell
	end tell
end tell
return windowPath
`;

export const getFocusWindowPath = async (app: Application) => {
  try {
    let path = await runAppleScript(scriptWindowPath(app), { timeout: APPLESCRIPT_TIMEOUT_MS });
    if (path == "missing value" || path == "") {
      return "";
    }
    if (!path.startsWith("file://") && !path.startsWith("/")) {
      return "";
    }
    if (path.startsWith("file://")) {
      path = path.replace("file://", "");
    }
    try {
      return decodeURIComponent(path);
    } catch {
      return path;
    }
  } catch (e) {
    return "";
  }
};

export const scriptVSCodeActiveFilePath = (app: Application) => `
try
  tell application id "${app.bundleId}" to activate
  delay 0.1
  tell application "System Events"
    tell process "${app.name}"
      keystroke "c" using {option down, command down}
    end tell
  end tell
  delay 0.2
  return the clipboard
on error
  return ""
end try
`;

export const getVSCodeActiveFilePath = async (app: Application) => {
  if (!app.bundleId) {
    return "";
  }

  const previousClipboard = await Clipboard.read();
  let path = "";
  try {
    await Clipboard.copy(VSCODE_SENTINEL_CLIPBOARD);
    const clipboardPath = (
      await runAppleScript(scriptVSCodeActiveFilePath(app), { timeout: APPLESCRIPT_TIMEOUT_MS })
    ).trim();
    path = normalizeVSCodeFilePath(clipboardPath);
  } catch (e) {
    path = "";
  } finally {
    if (path === "") {
      await restoreClipboard(previousClipboard);
    }
  }

  return path;
};

const normalizeVSCodeFilePath = (path: string) => {
  try {
    if (path.startsWith("file://")) {
      return decodeURIComponent(new URL(path).pathname);
    }
  } catch {
    return "";
  }
  return path.startsWith("/") || path.startsWith("~") ? path : "";
};

const restoreClipboard = async (content: Clipboard.ReadContent) => {
  if (content.file) {
    await Clipboard.copy({ file: content.file });
  } else if (content.html) {
    await Clipboard.copy({ html: content.html, text: content.text });
  } else if (content.text) {
    await Clipboard.copy(content.text);
  } else {
    await Clipboard.clear();
  }
};

export const scriptWindowTitle = (app: Application) => {
  const processTarget = app.bundleId
    ? `(1st process whose bundle identifier is ${JSON.stringify(app.bundleId)})`
    : `process ${JSON.stringify(app.name)}`;
  return `
set windowTitle to ""
try
    tell application "System Events"
        tell ${processTarget}
            tell (1st window whose value of attribute "AXMain" is true)
                set windowTitle to value of attribute "AXTitle"
            end tell
        end tell
    end tell
on error errMsg
    set windowTitle to ""
end try

return windowTitle
`;
};

export const getFocusWindowTitle = async (app: Application) => {
  try {
    return await runAppleScript(scriptWindowTitle(app), { timeout: APPLESCRIPT_TIMEOUT_MS });
  } catch (e) {
    return "";
  }
};

// webkit browser
export const scriptWebkitBrowserPath = (app: string) => `
tell application "${app}"
    set currentURL to URL of current tab of front window
end tell
return currentURL`;

export const getWebkitBrowserPath = async (app: string) => {
  try {
    return await runAppleScript(scriptWebkitBrowserPath(app), { timeout: APPLESCRIPT_TIMEOUT_MS });
  } catch (e) {
    return "";
  }
};

// chromium browser
// A Document Picture-in-Picture window, such as Google Meet's floating mini-window,
// stays above the other windows, so it is the "front window" while the user works in
// another one. Its URL is always about:blank and, unlike a normal browser window, it
// cannot be minimized. When the front window is one of these, use the first window
// behind it that is not. A normal window showing about:blank is left alone. The check
// is wrapped in try so browsers without a minimizable property keep the front URL.
export const scriptChromiumBrowserPath = (app: string) => `
tell application "${app}"
    set currentURL to URL of active tab of front window
    try
        if currentURL is "about:blank" and minimizable of front window is false then
            repeat with browserWindow in windows
                set windowURL to URL of active tab of browserWindow
                if windowURL is not "about:blank" or minimizable of browserWindow is true then
                    set currentURL to windowURL
                    exit repeat
                end if
            end repeat
        end if
    end try
end tell
return currentURL`;

// More than one instance of a Chromium browser can be running. Automation tools such
// as Playwright, Puppeteer and Selenium start their own instance of the installed
// browser, often a headless one, next to the one the user works in. "tell application"
// reaches whichever instance the system picks, so the script above can return the URL
// of a hidden automation page, or fail because that instance has no windows, while the
// user's own browser is frontmost.
// When the frontmost app has more than one running instance, ask the frontmost
// instance itself. Scripting Bridge can address an app by process ID, which "tell
// application" cannot, and JXA's Application(pid) did not reach the instance with that
// ID in testing. Scripting Bridge reads properties by the four-character codes of the
// Chromium scripting dictionary. Only an app whose dictionary defines "active tab" is
// asked, so no other app is sent an Apple event. The script returns "" whenever it does
// not apply, and the caller then uses the script above. The Picture-in-Picture rule is
// the same as above.
export const scriptChromiumFrontInstancePath = (bundleId: string) => `
ObjC.import("AppKit");
ObjC.import("ScriptingBridge");
function code(name) {
  let value = 0;
  for (const char of name) value = value * 256 + char.charCodeAt(0);
  return value;
}
const WINDOW_CLASS = code("cwin");
const ACTIVE_TAB = code("acTa");
const TAB_URL = code("URL ");
const MINIMIZABLE = code("ismn");
function definesActiveTab(app) {
  const bundle = $.NSBundle.bundleWithURL(app.bundleURL);
  const sdef = ObjC.unwrap(bundle.objectForInfoDictionaryKey("OSAScriptingDefinition"));
  if (!sdef) return false;
  const path = bundle.resourcePath.stringByAppendingPathComponent(sdef);
  const dictionary = ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null));
  return !!dictionary && dictionary.includes('code="acTa"');
}
function urlOf(browserWindow) {
  return ObjC.unwrap(browserWindow.propertyWithCode(ACTIVE_TAB).propertyWithCode(TAB_URL).get) || "";
}
function isPictureInPicture(browserWindow, url) {
  return url === "about:blank" && ObjC.unwrap(browserWindow.propertyWithCode(MINIMIZABLE).get) === false;
}
let currentURL = "";
const bundleId = ${JSON.stringify(bundleId)};
// The first lookup in a new process can come back empty while other scripts are
// starting, although the browser is running, so ask again for a moment.
let instances = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId);
for (let i = 0; i < 50 && Number(instances.count) === 0; i++) {
  $.NSThread.sleepForTimeInterval(0.002);
  instances = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId);
}
const frontmost = $.NSWorkspace.sharedWorkspace.frontmostApplication;
if (instances.count > 1 && ObjC.unwrap(frontmost.bundleIdentifier) === bundleId && definesActiveTab(frontmost)) {
  const browser = $.SBApplication.applicationWithProcessIdentifier(frontmost.processIdentifier);
  const windows = browser.elementArrayWithCode(WINDOW_CLASS);
  const count = windows.count;
  if (count > 0) {
    currentURL = urlOf(windows.objectAtIndex(0));
    if (isPictureInPicture(windows.objectAtIndex(0), currentURL)) {
      for (let i = 1; i < count; i++) {
        const windowURL = urlOf(windows.objectAtIndex(i));
        if (!isPictureInPicture(windows.objectAtIndex(i), windowURL)) {
          currentURL = windowURL;
          break;
        }
      }
    }
  }
}
currentURL;
`;

export const getChromiumFrontInstancePath = async (app: Application) => {
  if (!app.bundleId) {
    return "";
  }
  try {
    const url = await runAppleScript(scriptChromiumFrontInstancePath(app.bundleId), {
      language: "JavaScript",
      timeout: APPLESCRIPT_TIMEOUT_MS,
    });
    return url.trim();
  } catch (e) {
    return "";
  }
};

// Neither script changes anything, so both run at the same time rather than one after
// the other. The answer of the frontmost instance still wins when there is one.
export const getChromiumBrowserPath = async (app: Application) => {
  const frontInstance = getChromiumFrontInstancePath(app);
  const byName = runAppleScript(scriptChromiumBrowserPath(app.name), { timeout: APPLESCRIPT_TIMEOUT_MS }).catch(
    () => "",
  );
  const frontInstanceUrl = await frontInstance;
  return frontInstanceUrl !== "" ? frontInstanceUrl : await byName;
};

// firefox browser
export const scriptFirefoxBrowserPath = (app: string) => `
tell application "${app}"
  activate
  tell application "System Events"
    delay 0.2
    key code 37 using command down
    delay 0.2
    key code 8 using command down
    delay 0.2
    key code 53
  end tell
  delay 0.3
  set activeTabURL to the clipboard
  return (activeTabURL)
end tell`;

export const copyFirefoxBrowserPath = async (app: string) => {
  try {
    return await runAppleScript(scriptFirefoxBrowserPath(app), { timeout: APPLESCRIPT_TIMEOUT_MS });
  } catch (e) {
    return "";
  }
};

// safari web app browser
export const scriptSafariWebAppPath = (app: string) => `
tell application "${app}" to activate
tell application "System Events"
  tell process "${app}"
    keystroke "c" using {option down, command down}
  end tell
  delay 0.2
  set activeTabURL to the clipboard
  return (activeTabURL)
end tell`;

export const copySafariWebAppPath = async (app: string) => {
  try {
    return await runAppleScript(scriptSafariWebAppPath(app), { timeout: APPLESCRIPT_TIMEOUT_MS });
  } catch (e) {
    return "";
  }
};

// Focused AXWebArea URL lookup through the macOS Accessibility C API.
// Used for Arc popup views ("Little Arc" windows and "Peek" previews, which Arc's
// scripting dictionary cannot reach) and Crest Browser (which exposes both its
// Chromium and WebKit tabs as AXWebArea elements without an AppleScript dictionary).
export const scriptFocusedWebAreaUrl = (bundleId: string) => `
ObjC.import("Cocoa");
ObjC.import("ApplicationServices");
ObjC.bindFunction("AXUIElementCreateApplication", ["id", ["int"]]);
ObjC.bindFunction("AXUIElementCopyAttributeValue", ["int", ["id", "id", "id*"]]);
function attr(el, name) {
  if (!el) return null;
  const ref = Ref();
  const err = $.AXUIElementCopyAttributeValue(el, $(name), ref);
  return err === 0 ? ref[0] : null;
}
function str(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  try {
    return ObjC.unwrap(typeof v.isKindOfClass === "function" && v.isKindOfClass($.NSURL) ? v.absoluteString : v);
  } catch (e) {
    return null;
  }
}
function isWebArea(el) {
  return str(attr(el, "AXRole")) === "AXWebArea";
}
function collectWebAreas(el, depth, acc) {
  if (!el || depth > 25 || acc.visited > 4000) return;
  acc.visited++;
  if (isWebArea(el)) {
    acc.areas.push(el);
    return;
  }
  const kids = attr(el, "AXChildren");
  if (!kids) return;
  const n = kids.count;
  for (let i = 0; i < n; i++) collectWebAreas(kids.objectAtIndex(i), depth + 1, acc);
}
function urlOf(el) {
  const u = str(attr(el, "AXURL"));
  return typeof u === "string" && u.indexOf("http") === 0 ? u : "";
}
const bundleId = ${JSON.stringify(bundleId)};
// The first lookup in a new process can come back empty while other scripts are
// starting, although the app is running, so ask again for a moment.
let apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId);
for (let i = 0; i < 50 && Number(apps.count) === 0; i++) {
  $.NSThread.sleepForTimeInterval(0.002);
  apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId);
}
let result = "";
if (apps.count > 0) {
  const frontmost =
    $.NSWorkspace && $.NSWorkspace.sharedWorkspace ? $.NSWorkspace.sharedWorkspace.frontmostApplication : null;
  const frontmostId = frontmost && frontmost.bundleIdentifier ? str(frontmost.bundleIdentifier) : null;
  const pid = frontmostId === bundleId ? frontmost.processIdentifier : apps.objectAtIndex(0).processIdentifier;
  const app = $.AXUIElementCreateApplication(pid);
  // Querying AXRole prepares Chromium accessibility in hosts such as Crest's.
  attr(app, "AXRole");
  for (let attempt = 0; attempt < 4 && !result; attempt++) {
    // 1. the focused element, or its nearest enclosing web area
    let el = attr(app, "AXFocusedUIElement");
    for (let i = 0; el && i < 30 && !isWebArea(el); i++) el = attr(el, "AXParent");
    if (el) result = urlOf(el);
    // 2. otherwise the focused web area of the focused window; a lone web area also counts
    const acc = { visited: 0, areas: [] };
    if (!result) {
      const win = attr(app, "AXFocusedWindow") || attr(app, "AXMainWindow");
      collectWebAreas(win, 0, acc);
      const focused = acc.areas.filter(function (a) { return str(attr(a, "AXFocused")) === true || str(attr(a, "AXFocused")) === 1; });
      if (focused.length === 1) result = urlOf(focused[0]);
      else if (acc.areas.length === 1) result = urlOf(acc.areas[0]);
    }
    if (result || el || acc.areas.length > 0) break;
    if (attempt < 3) $.NSThread.sleepForTimeInterval(0.025);
  }
}
result;
`;

export const scriptArcFocusedPageUrl = scriptFocusedWebAreaUrl("company.thebrowser.Browser");

export const getFocusedWebAreaUrl = async (bundleId: string) => {
  try {
    const url = await runAppleScript(scriptFocusedWebAreaUrl(bundleId), {
      language: "JavaScript",
      timeout: APPLESCRIPT_TIMEOUT_MS,
    });
    return url.trim().startsWith("http") ? url.trim() : "";
  } catch (e) {
    return "";
  }
};

export const getArcFocusedPageUrl = async () => getFocusedWebAreaUrl("company.thebrowser.Browser");

export const getCrestFocusedPageUrl = async () => getFocusedWebAreaUrl("com.pauldavis.crest");

const menuAccessibility = `
ObjC.import("Cocoa");
ObjC.import("ApplicationServices");
ObjC.bindFunction("AXUIElementCreateApplication", ["id", ["int"]]);
ObjC.bindFunction("AXUIElementCopyAttributeValue", ["int", ["id", "id", "id*"]]);
ObjC.bindFunction("AXUIElementPerformAction", ["int", ["id", "id"]]);
function attr(el, name) {
  if (!el) return null;
  const ref = Ref();
  return $.AXUIElementCopyAttributeValue(el, $(name), ref) === 0 ? ref[0] : null;
}
function children(el) {
  const list = attr(el, "AXChildren");
  const out = [];
  if (list) for (let i = 0; i < list.count; i++) out.push(list.objectAtIndex(i));
  return out;
}
`;

// Radian's native Copy URL command follows the focused split pane. Invoke
// the menu item directly. Sending its shortcut could trigger Raycast again.
export const scriptRadianPageUrl = String.raw`
${menuAccessibility}
function value(el, key) {
  return ObjC.unwrap(attr(el, key));
}
function pause() {
  $.NSThread.sleepForTimeInterval(0.01);
}
// Materialize each representation before the native action replaces it.
// Never send clipboard contents to the extension or persist them to disk.
function snapshot(board) {
  const items = board.pasteboardItems;
  const saved = [];
  for (let i = 0; i < items.count; i++) {
    const item = items.objectAtIndex(i);
    const types = item.types;
    const clone = $.NSPasteboardItem.alloc.init;
    for (let j = 0; j < types.count; j++) {
      const type = types.objectAtIndex(j);
      const data = item.dataForType(type);
      if (data.isNil() || !clone.setDataForType(data, type)) return null;
    }
    saved.push(clone);
  }
  return saved;
}
function readCopy(board, press) {
  const before = Number(board.changeCount);
  const saved = snapshot(board);
  if (!saved || Number(board.changeCount) !== before) return "";
  let changed;
  let accepted = false;
  try {
    if (!press(before)) return "";
    for (let i = 0; i < 30; i++) {
      const current = Number(board.changeCount);
      if (current !== before) {
        // Two copies can finish before the first poll. Never adopt the newer one.
        if (current !== before + 1) return "";
        changed = current;
        const text = (ObjC.unwrap(board.stringForType($.NSPasteboardTypeString)) || "").trim();
        if (text) {
          if (!/^https?:\/\/\S+$/i.test(text)) return "";
          const url = $.NSURL.URLWithString($(text));
          if (url.isNil() || !ObjC.unwrap(url.host) || Number(ObjC.unwrap(url.port)) > 65535) return "";
          if (Number(board.changeCount) !== changed) return "";
          accepted = true;
          return JSON.stringify({ url: text, changeCount: changed });
        }
      }
      pause();
    }
    return "";
  } finally {
    // Leave any newer copy alone, even if validation failed.
    if (!accepted && changed !== undefined && Number(board.changeCount) === changed) {
      board.clearContents;
      if (saved.length) board.writeObjects($(saved));
    }
  }
}
function run(argv) {
  const [bundleId] = argv;
  let browser = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  // Raycast can still be active after closeMainWindow. Radian disables Copy URL
  // in the background. Never pull focus back from an unrelated application.
  if (browser && ObjC.unwrap(browser.bundleIdentifier) === "com.raycast.macos") {
    const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId);
    if (Number(apps.count) !== 1) return "";
    browser = apps.objectAtIndex(0);
    if (!browser.activateWithOptions(0)) return "";
  }
  if (!browser || ObjC.unwrap(browser.bundleIdentifier) !== bundleId) return "";
  const app = $.AXUIElementCreateApplication(browser.processIdentifier);
  for (let i = 0; i < 20 && !value(app, "AXFrontmost"); i++) pause();
  const win = attr(app, "AXFocusedWindow");
  if (!win || !value(app, "AXFrontmost") || value(win, "AXModal")) return "";
  for (const menu of children(attr(app, "AXMenuBar"))) {
    const item = children(children(menu)[0]).find(e => value(e, "AXTitle") === "Copy URL");
    if (!item) continue;
    if (!value(item, "AXEnabled")) return "";
    const board = $.NSPasteboard.generalPasteboard;
    return readCopy(board, (before) => {
      const focused = attr(app, "AXFocusedWindow");
      return value(app, "AXFrontmost") && focused && focused.isEqual(win) && !value(focused, "AXModal")
        && Number(board.changeCount) === before && $.AXUIElementPerformAction(item, $("AXPress")) === 0;
    });
  }
  return "";
}
`;

type RadianCopy = { url: string; changeCount: number };

export const getRadianPageUrl = async (bundleId: string): Promise<RadianCopy | ""> => {
  try {
    const result = await runAppleScript(scriptRadianPageUrl, [bundleId], {
      language: "JavaScript",
      timeout: APPLESCRIPT_TIMEOUT_MS,
    });
    return result ? JSON.parse(result) : "";
  } catch {
    return "";
  }
};

// Check and write in the same native script, after any asynchronous title lookup.
// Even a second copy of the identical URL belongs to the user.
const scriptRewriteRadianCopy = `
ObjC.import("Cocoa");
function run(argv) {
  const [changeCount, content] = argv;
  const board = $.NSPasteboard.generalPasteboard;
  const text = $(content);
  if (Number(board.changeCount) !== Number(changeCount)) return false;
  board.clearContents;
  return board.setStringForType(text, $.NSPasteboardTypeString);
}
`;

export const rewriteRadianCopy = async (copy: RadianCopy, content: string) => {
  const written = await runAppleScript(scriptRewriteRadianCopy, [String(copy.changeCount), content], {
    language: "JavaScript",
    timeout: APPLESCRIPT_TIMEOUT_MS,
  });
  if (written.trim() !== "true") throw new Error("Radian clipboard changed or write failed");
};

// Notion desktop app.
// Notion is not scriptable and does not expose the page URL through the
// accessibility tree, but its Edit menu has "Copy Link to Current Page" (⌘L).
// Press that menu item and read the link from the clipboard. Menu items are
// found by their shortcut rather than their title so this works in every
// display language, and pressing a menu item (instead of sending the shortcut)
// is not affected by modifier keys still held down from the Raycast hotkey.
// The menus are read through the accessibility API directly: asking System Events
// to search each menu took most of a second in Notion.
export const scriptNotionPressMenuItem = (bundleId: string, shortcutKey: string) => `
${menuAccessibility}
function hasShortcut(menuItem, key) {
  const char = attr(menuItem, "AXMenuItemCmdChar");
  const modifiers = attr(menuItem, "AXMenuItemCmdModifiers");
  return char !== null && modifiers !== null && ObjC.unwrap(char) === key && Number(ObjC.unwrap(modifiers)) === 0;
}
const bundleId = ${JSON.stringify(bundleId)};
const shortcutKey = ${JSON.stringify(shortcutKey)};
// The first lookup in a new process can come back empty while other scripts are
// starting, although the app is running, so ask again for a moment.
let apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId);
for (let i = 0; i < 50 && Number(apps.count) === 0; i++) {
  $.NSThread.sleepForTimeInterval(0.002);
  apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId);
}
let pressed = false;
if (Number(apps.count) > 0) {
  const app = $.AXUIElementCreateApplication(apps.objectAtIndex(0).processIdentifier);
  for (const menuBarItem of children(attr(app, "AXMenuBar"))) {
    const menuItem = children(children(menuBarItem)[0]).find(function (item) { return hasShortcut(item, shortcutKey); });
    if (menuItem && $.AXUIElementPerformAction(menuItem, $("AXPress")) === 0) {
      pressed = true;
      break;
    }
  }
}
pressed;
`;

export const scriptNotionDismissPopover = `
tell application "System Events" to key code 53
`;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const pressNotionMenuItem = async (bundleId: string, shortcutKey: string) => {
  const pressed = await runAppleScript(scriptNotionPressMenuItem(bundleId, shortcutKey), {
    language: "JavaScript",
    timeout: APPLESCRIPT_TIMEOUT_MS,
  });
  return pressed.trim() === "true";
};

// Resolves with the new clipboard text, or null when the clipboard did not change in time.
const waitForNotionClipboard = async (timeoutMs: number) => {
  for (let waited = 0; waited <= timeoutMs; waited += NOTION_CLIPBOARD_POLL_MS) {
    const text = ((await Clipboard.readText()) ?? "").trim();
    if (text !== NOTION_SENTINEL_CLIPBOARD) {
      return text;
    }
    await sleep(NOTION_CLIPBOARD_POLL_MS);
  }
  return null;
};

export const getNotionPageUrl = async (app: Application) => {
  if (!app.bundleId) {
    return "";
  }

  const previousClipboard = await Clipboard.read();
  let url = "";
  try {
    await Clipboard.copy(NOTION_SENTINEL_CLIPBOARD, { concealed: true });
    if (await pressNotionMenuItem(app.bundleId, "L")) {
      let copied = await waitForNotionClipboard(NOTION_COPY_LINK_WAIT_MS);
      if (copied === null) {
        // Notion can only write to the clipboard while the page itself has keyboard
        // focus, which it loses until the page is clicked (for example after switching
        // to Notion or opening a link in it). In that case Notion shows a "Right click
        // and copy the link above" popover with the link selected, and its Edit > Copy
        // menu item (⌘C) copies that selection without needing focus.
        if (await pressNotionMenuItem(app.bundleId, "C")) {
          copied = await waitForNotionClipboard(NOTION_COPY_SELECTION_WAIT_MS);
          if (copied?.startsWith("http")) {
            await runAppleScript(scriptNotionDismissPopover, { timeout: APPLESCRIPT_TIMEOUT_MS });
          }
        }
      }
      url = copied?.startsWith("http") ? copied : "";
    }
  } catch (e) {
    url = "";
  } finally {
    if (url === "") {
      await restoreClipboard(previousClipboard);
    }
  }

  return url;
};
