const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const path = require("node:path");

function load(file, mocks) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(js, { exports, require: (id) => (Object.hasOwn(mocks, id) ? mocks[id] : require(id)), console, URL });
  return exports;
}

const CHROME = { name: "Google Chrome", bundleId: "com.google.Chrome", path: "/Applications/Google Chrome.app" };
const RADIAN = { name: "Radian", bundleId: "studio.lustral.browser", path: "/Applications/Radian.app" };
const TAB = "https://example.com/the-tab-in-use";
const tick = () => new Promise((resolve) => setImmediate(resolve));

// Loads common-utils.ts with fake reads. Each read is recorded when it starts and
// answers with the value given for it, which may be a promise that resolves later.
function context(answers = {}, preferences = {}) {
  const started = [];
  const copies = [];
  const huds = [];
  const failures = [];
  const errors = [];
  const subtitles = [];
  const read = (name, empty) => async () => {
    started.push(name);
    return (await answers[name]) ?? empty;
  };
  const utils = load("src/utils/common-utils.ts", {
    "./path-format": { formatHomePath: (p) => p, formatPathHUD: (paths) => paths[0], formatURLHUD: (url) => url, formatPathSubtitle: (path) => path },
    "./picker-selection": { getSelectedPickerPaths: read("picker", []) },
    "./applescript-utils": {
      getFocusWindowPath: read("windowPath", ""),
      getArcFocusedPageUrl: read("arc", ""),
      getCrestFocusedPageUrl: read("crest", ""),
      getChromiumBrowserPath: read("chromium", ""),
      getWebkitBrowserPath: read("webkit", ""),
      getFocusWindowTitle: read("windowTitle", ""),
      getVSCodeActiveFilePath: read("vsCodeKeystroke", ""),
      getRadianPageUrl: async () => {
        const url = await read("copyURL", "")();
        return url && { url, changeCount: 6 };
      },
      rewriteRadianCopy: async (copy, content) => {
        if (copy.changeCount !== 6 || answers.stale) throw new Error("stale");
        if (answers.copy) await answers.copy(content);
        else copies.push(content);
      },
      getNotionPageUrl: read("notionMenuItem", ""),
    },
    "./constants": {
      arcBundleId: "company.thebrowser.Browser",
      crestBundleId: "com.pauldavis.crest",
      radianBundleId: RADIAN.bundleId,
      notionBundleId: "notion.id",
      vsCodeBundleIds: ["com.microsoft.VSCode"],
      firefoxBrowsers: ["firefox"],
    },
    "../types/preferences": {
      showCopyTip: false,
      showLastCopy: false,
      showTabTitle: false,
      copyUrlContent: "Original",
      copyWhenUnSupported: "windowTitle",
      multiPathSeparator: "\n",
      ...preferences,
    },
    "@raycast/utils": {
      showFailureToast: async (error, { title }) => {
        errors.push(error);
        failures.push(title);
      },
    },
    "@raycast/api": {
      getPreferenceValues: () => ({ useTildeForHome: false }),
      updateCommandMetadata: async ({ subtitle }) => subtitles.push(subtitle),
      showHUD: async (value) => huds.push(value),
      captureException: () => {},
      showToast: async ({ title }) => failures.push(title),
      Clipboard: { copy: answers.copy ?? (async (value) => copies.push(value)) },
      Toast: { Style: {} },
    },
    "parse-url": { default: require("parse-url") },
  });
  return { utils, started, copies, huds, subtitles, failures, errors };
}

// Runs the part of the command that handles apps other than Finder and QSpace.
async function copyFrom(utils, app) {
  utils.startReads(app);
  if (await utils.copySelectedPickerPath(app)) return;
  if (!utils.isEmpty(await utils.copyWindowPath(app))) return;
  if ((await utils.copyBrowserTabUrl(app)) === "") await utils.copyUnSupportedAppContent(app);
}

test("starts the browser URL read at once, without waiting for the picker or the document path", () => {
  const never = new Promise(() => {});
  const { utils, started } = context({ picker: never, windowPath: never, chromium: never });
  utils.startReads(CHROME);
  assert.deepEqual(started, ["chromium", "picker", "windowPath"]);
});

test("copies the URL that was read at the start, and runs each read once", async () => {
  const { utils, started, copies } = context({ chromium: TAB });
  await copyFrom(utils, CHROME);
  assert.deepEqual(copies, [TAB]);
  assert.deepEqual(started, ["chromium", "picker", "windowPath"]);
});

test("a picker selection still wins over a URL that was read first", async () => {
  let answerPicker;
  const { utils, copies } = context({ picker: new Promise((resolve) => (answerPicker = resolve)), chromium: TAB });
  const done = copyFrom(utils, CHROME);
  await tick();
  assert.deepEqual(copies, []);
  answerPicker(["/tmp/selected.png"]);
  await done;
  assert.deepEqual(copies, ["/tmp/selected.png"]);
});

test("a document path still wins over a URL that was read first", async () => {
  const { utils, copies } = context({ windowPath: "/tmp/document.pdf", chromium: TAB });
  await copyFrom(utils, CHROME);
  assert.deepEqual(copies, ["/tmp/document.pdf"]);
});

test("asks a WebKit browser and reads the window title only once the app is known not to be Chromium", async () => {
  let answerChromium;
  const safari = { name: "Safari", bundleId: "com.apple.Safari", path: "/Applications/Safari.app" };
  const { utils, started } = context({ chromium: new Promise((resolve) => (answerChromium = resolve)) });
  utils.startReads(safari);
  await tick();
  assert.deepEqual(started, ["chromium", "picker", "windowPath"]);
  answerChromium("");
  await tick();
  assert.deepEqual(started, ["chromium", "picker", "windowPath", "webkit", "windowTitle"]);
});

test("copies the window title of an unsupported app, as before", async () => {
  const slack = { name: "Slack", bundleId: "com.tinyspeck.slackmacgap", path: "/Applications/Slack.app" };
  const { utils, started, copies } = context({ windowTitle: "general - Slack" });
  await copyFrom(utils, slack);
  assert.deepEqual(copies, ["general - Slack"]);
  assert.deepEqual([...started].sort(), ["chromium", "picker", "webkit", "windowPath", "windowTitle"]);
});

test("reads the window title at the start when it is copied with the URL", async () => {
  const { utils, started, copies } = context({ chromium: TAB, windowTitle: "Example" }, { showTabTitle: true });
  utils.startReads(CHROME);
  assert.deepEqual(started, ["chromium", "windowTitle", "picker", "windowPath"]);
  await copyFrom(utils, CHROME);
  assert.deepEqual(copies, [`Example\n${TAB}`]);
});

test("reads the focused page of Arc at the start too", () => {
  const { utils, started } = context();
  utils.startReads({ name: "Arc", bundleId: "company.thebrowser.Browser", path: "/Applications/Arc.app" });
  assert.deepEqual(started, ["arc", "chromium", "picker", "windowPath"]);
});

test("starts no browser script for VS Code, and presses its shortcut only after the picker check", async () => {
  let answerPicker;
  const code = { name: "Code", bundleId: "com.microsoft.VSCode", path: "/Applications/Visual Studio Code.app" };
  const { utils, started, copies } = context({
    picker: new Promise((resolve) => (answerPicker = resolve)),
    vsCodeKeystroke: "/tmp/active-file.ts",
  });
  const done = copyFrom(utils, code);
  await tick();
  assert.deepEqual(started, ["picker", "windowPath"]);
  answerPicker([]);
  await done;
  assert.deepEqual(started, ["picker", "windowPath", "vsCodeKeystroke"]);
  assert.deepEqual(copies, ["/tmp/active-file.ts"]);
});

test("starts no browser script for Notion, and presses its menu item only after the picker and document checks", async () => {
  let answerWindowPath;
  const notion = { name: "Notion", bundleId: "notion.id", path: "/Applications/Notion.app" };
  const { utils, started, copies } = context({
    windowPath: new Promise((resolve) => (answerWindowPath = resolve)),
    notionMenuItem: "https://app.notion.com/p/page",
  });
  const done = copyFrom(utils, notion);
  await tick();
  assert.deepEqual(started, ["picker", "windowPath"]);
  answerWindowPath("");
  await done;
  assert.deepEqual(started, ["picker", "windowPath", "notionMenuItem"]);
  assert.deepEqual(copies, ["https://app.notion.com/p/page"]);
});

test("the command starts the reads before it waits for the loading tip", async () => {
  const calls = [];
  const { default: command } = load("src/copy-path.tsx", {
    "@raycast/api": { closeMainWindow: async () => {}, getFrontmostApplication: async () => CHROME },
    "./utils/constants": { finderBundleId: "com.apple.finder", qSpaceBundleId: "com.jinghaoshe.qspace.pro" },
    "./utils/common-utils": {
      startReads: (app) => calls.push(`reads:${app.name}`),
      showLoadingHUD: async () => calls.push("loading tip"),
      isEmpty: (v) => !v,
      copySelectedPickerPath: async () => calls.push("picker") && true,
    },
  });
  await command();
  assert.deepEqual(calls, ["reads:Google Chrome", "loading tip", "picker"]);
});

test("starts the focused page read for Crest at once, without running Chromium or WebKit scripts when it succeeds", async () => {
  const crest = { name: "Crest", bundleId: "com.pauldavis.crest", path: "/Applications/Crest.app" };
  const { utils, started, copies } = context({ crest: TAB });
  await copyFrom(utils, crest);
  assert.deepEqual(copies, [TAB]);
  assert.deepEqual(started, ["crest", "picker", "windowPath"]);
});

test("falls back to Chromium, WebKit, and window title for Crest when no AXWebArea URL is available", async () => {
  const crest = { name: "Crest", bundleId: "com.pauldavis.crest", path: "/Applications/Crest.app" };
  const { utils, started, copies } = context({ crest: "", chromium: "", webkit: "", windowTitle: "Start - Crest" });
  await copyFrom(utils, crest);
  assert.deepEqual(copies, ["Start - Crest"]);
  assert.deepEqual([...started].sort(), ["chromium", "crest", "picker", "webkit", "windowPath", "windowTitle"]);
});

test("Radian waits for the picker and document before invoking Copy URL and leaves the original URL in place", async () => {
  let resolvePath;
  const { utils, started, copies } = context({
    windowPath: new Promise((resolve) => (resolvePath = resolve)),
    copyURL: TAB,
  });
  const done = copyFrom(utils, RADIAN);
  await tick();
  assert.deepEqual(started, ["picker", "windowPath"]);
  resolvePath("");
  await done;
  assert.deepEqual(started, ["picker", "windowPath", "copyURL"]);
  assert.deepEqual(copies, []);
});

test("Radian applies the tab title preference to the copied URL", async () => {
  const { utils, copies } = context({ copyURL: TAB, windowTitle: "Example" }, { showTabTitle: true });
  await copyFrom(utils, RADIAN);
  assert.deepEqual(copies, [`Example\n${TAB}`]);
});

test("a picker selection in Radian never triggers Copy URL", async () => {
  const { utils, started, copies } = context({ picker: ["/tmp/selected.png"] });
  await copyFrom(utils, RADIAN);
  assert.deepEqual(started, ["picker", "windowPath"]);
  assert.deepEqual(copies, ["/tmp/selected.png"]);
});

test("aborted Radian copies never write the fallback or show success", async () => {
  for (const copyWhenUnSupported of ["windowTitle", "appName", "appPath", "bundleId"]) {
    const c = context({ windowTitle: "Start" }, { copyWhenUnSupported, showCopyTip: true });
    await copyFrom(c.utils, RADIAN);
    assert.deepEqual(c.started, ["picker", "windowPath", "copyURL"]);
    assert.deepEqual(c.copies, []);
    assert.deepEqual(c.huds, []);
    assert.deepEqual(c.failures, ["Could not copy the Radian URL"]);
  }
});

test("a failed formatted copy reports failure without a fallback or success tip", async () => {
  const error = new Error("copy failed");
  const copy = async () => { throw error; };
  const c = context({ copyURL: TAB, copy }, { showCopyTip: true, copyUrlContent: "Host" });
  await copyFrom(c.utils, RADIAN);
  assert.deepEqual(c.failures, ["Could not copy the URL"]);
  assert.equal(c.errors[0], error);
  assert.deepEqual(c.huds, []);
});

test("Radian replaces the original clipboard value when a URL format is requested", async () => {
  const { utils, copies } = context({ copyURL: TAB }, { copyUrlContent: "Host" });
  await copyFrom(utils, RADIAN);
  assert.deepEqual(copies, ["example.com"]);
});

test("Radian skips a stale title or format rewrite without reporting success", async () => {
  for (const preference of [{ showTabTitle: true }, { copyUrlContent: "Host" }]) {
    const c = context({ copyURL: TAB, windowTitle: "Example", stale: true }, { ...preference, showCopyTip: true });
    await copyFrom(c.utils, RADIAN);
    assert.deepEqual(c.copies, []);
    assert.deepEqual(c.huds, []);
    assert.deepEqual(c.failures, ["Could not copy the URL"]);
    assert.equal(c.errors[0]?.message, "stale");
  }
});

test("Radian passes changing values as arguments to fixed scripts", async () => {
  const calls = [];
  const { getRadianPageUrl, rewriteRadianCopy } = load("src/utils/applescript-utils.ts", {
    "@raycast/api": {},
    "@raycast/utils": {
      runAppleScript: async (source, args, options) => {
        calls.push({ source, args: Array.from(args), options });
        return args.length === 1 ? "" : "true";
      },
    },
  });
  const content = 'A "quoted" title 🗂️\n' + TAB + "?q=one&lang=en#page";
  await getRadianPageUrl(RADIAN.bundleId);
  await getRadianPageUrl("test.browser");
  await rewriteRadianCopy({ url: TAB, changeCount: 42 }, content);
  await rewriteRadianCopy({ url: TAB, changeCount: 43 }, "example.com");
  assert.deepEqual(
    calls.map((call) => call.args),
    [[RADIAN.bundleId], ["test.browser"], ["42", content], ["43", "example.com"]],
  );
  assert.equal(calls[0].source, calls[1].source);
  assert.equal(calls[2].source, calls[3].source);
  for (const call of calls) assert.equal(call.options.language, "JavaScript");
});

test("Radian script errors abort the copy", async () => {
  const { getRadianPageUrl } = load("src/utils/applescript-utils.ts", {
    "@raycast/api": {},
    "@raycast/utils": { runAppleScript: async () => { throw new Error("access denied"); } },
  });
  assert.equal(await getRadianPageUrl(RADIAN.bundleId), "");
});

test("the native Radian copy shows the original URL and hostname without recopying", async () => {
  const { utils, copies, huds, subtitles } = context(
    { copyURL: TAB },
    { showCopyTip: true, showHudEmoji: false, showLastCopy: true },
  );
  await copyFrom(utils, RADIAN);
  assert.deepEqual(copies, []);
  assert.deepEqual(huds, [TAB]);
  assert.deepEqual(subtitles, ["example.com"]);
});

// Run the generated JXA with a native menu and a clipboard that changes after AXPress.
function runRadianMenu({ front = true, modal = false, enabled = true, writes = true, changes = 1, superseded = false } = {}) {
  const { scriptRadianPageUrl } = load("src/utils/applescript-utils.ts", { "@raycast/api": {}, "@raycast/utils": {} });
  const events = [];
  const copy = { AXTitle: "Copy URL", AXEnabled: enabled };
  const edit = { AXChildren: [{ AXChildren: [{ AXTitle: "Copy" }, copy] }] };
  const app = { AXFrontmost: front, AXFocusedWindow: { AXModal: modal, isEqual: (win) => win === app.AXFocusedWindow }, AXMenuBar: { AXChildren: [edit] } };
  const board = {
    changeCount: 5,
    pasteboardItems: { count: 0 },
    get clearContents() { events.push("clear"); },
    stringForType() {
      events.push("read");
      if (superseded) board.changeCount++;
      return TAB;
    },
  };
  const $ = (v) => v;
  $.NSWorkspace = { sharedWorkspace: { frontmostApplication: { bundleIdentifier: RADIAN.bundleId } } };
  $.NSURL = { URLWithString: (text) => ({ isNil: () => false, host: new URL(text).host }) };
  $.NSPasteboard = { generalPasteboard: board };
  $.NSThread = { sleepForTimeInterval() {
    if (writes && events.length === 1) board.changeCount += changes;
  } };
  $.AXUIElementCreateApplication = () => app;
  $.AXUIElementCopyAttributeValue = (node, key, ref) => {
    if (!(key in node)) return -25212;
    const v = node[key];
    ref[0] = Array.isArray(v) ? { count: v.length, objectAtIndex: (i) => v[i] } : v;
    return 0;
  };
  $.AXUIElementPerformAction = (node, action) => {
    events.push(action + " " + node.AXTitle);
    return 0;
  };
  const result = vm.runInNewContext(scriptRadianPageUrl + "\nrun(argv);", {
    argv: [RADIAN.bundleId],
    $, Ref: () => [], ObjC: { import() {}, bindFunction() {}, unwrap: (v) => v },
  });
  return { result, events };
}

test("Radian presses only Copy URL and waits for a fresh clipboard change", () => {
  assert.deepEqual(runRadianMenu(), { result: JSON.stringify({ url: TAB, changeCount: 6 }), events: ["AXPress Copy URL", "read"] });
  assert.deepEqual(runRadianMenu({ writes: false }), { result: "", events: ["AXPress Copy URL"] });
});

test("Radian skips both reading and restoring when two copies precede the first poll", () => {
  assert.deepEqual(runRadianMenu({ changes: 2 }), { result: "", events: ["AXPress Copy URL"] });
});

test("Radian leaves a newer clipboard change alone during validation", () => {
  assert.deepEqual(runRadianMenu({ superseded: true }), { result: "", events: ["AXPress Copy URL", "read"] });
});

test("Radian skips disabled commands, background windows and modal sheets", () => {
  for (const state of [{ front: false }, { modal: true }, { enabled: false }]) {
    assert.deepEqual(runRadianMenu(state), { result: "", events: [] });
  }
});

test("Radian restores every item and format after invalid native copies", { skip: process.platform !== "darwin" }, () => {
  const { spawnSync } = require("node:child_process");
  const { scriptRadianPageUrl } = load("src/utils/applescript-utils.ts", { "@raycast/api": {}, "@raycast/utils": {} });
  // Exercise AppKit on a private pasteboard without invoking the browser.
  const script = scriptRadianPageUrl.split("function run(argv)")[0] + `
    function check() {
      const board = $.NSPasteboard.pasteboardWithUniqueName;
      const type = $.NSPasteboardTypeString;
      const other = $("org.example.test");
      try {
        const one = $.NSPasteboardItem.alloc.init;
        const two = $.NSPasteboardItem.alloc.init;
        one.setStringForType($("first"), type);
        one.setStringForType($("extra"), other);
        two.setStringForType($("second"), type);
        board.writeObjects($([one, two]));
        function copy(text) {
          return readCopy(board, () => {
            board.clearContents;
            if (text) board.setStringForType($(text), type);
            return true;
          });
        }
        for (const text of ["radian://start", "file:///tmp/a", "https://", "https://a:99999", "two words", ""]) {
          if (copy(text)) throw Error("accepted invalid URL");
          const items = board.pasteboardItems;
          if (Number(items.count) !== 2 || ObjC.unwrap(items.firstObject.stringForType(type)) !== "first" ||
              ObjC.unwrap(items.firstObject.stringForType(other)) !== "extra" ||
              ObjC.unwrap(items.lastObject.stringForType(type)) !== "second") throw Error("lost clipboard data");
        }
        board.clearContents;
        if (copy("invalid") || Number(board.pasteboardItems.count)) throw Error("expected empty clipboard");
        const raced = readCopy(board, () => {
          board.clearContents;
          board.setStringForType($("radian://start"), type);
          board.clearContents;
          board.setStringForType($("newer text"), type);
          return true;
        });
        if (raced || ObjC.unwrap(board.stringForType(type)) !== "newer text") throw Error("lost newer copy");
        for (const url of ["https://example.org/a?b=1#c", "http://localhost:3000/"]) {
          if (JSON.parse(copy(url)).url !== url || ObjC.unwrap(board.stringForType(type)) !== url) throw Error("valid copy failed");
        }
        return "ok";
      } finally {
        board.releaseGlobally;
      }
    }
    check();
  `;
  assert.ok(!script.includes("generalPasteboard"));
  const r = spawnSync("/usr/bin/osascript", ["-l", "JavaScript", "-e", script], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), "ok");
});

test("native Radian rewrites respect a second copy of the same URL", { skip: process.platform !== "darwin" }, async () => {
  const { execFileSync } = require("node:child_process");
  const { rewriteRadianCopy } = load("src/utils/applescript-utils.ts", {
    "@raycast/api": {},
    "@raycast/utils": {
      runAppleScript: async (source, args) => {
        const script = source
          .replace("$.NSPasteboard.generalPasteboard", "testBoard")
          .replace("function run(argv)", "function rewrite(argv)") + `
          const testBoard = $.NSPasteboard.pasteboardWithUniqueName;
          function run(argv) {
            const board = testBoard;
            const type = $.NSPasteboardTypeString;
            try {
              for (let i = 0; i < 2; i++) {
                board.clearContents;
                board.setStringForType($("${TAB}"), type);
              }
              const written = rewrite(argv);
              const expected = written ? argv[1] : "${TAB}";
              if (ObjC.unwrap(board.stringForType(type)) !== expected) throw Error("wrong clipboard");
              return written;
            } finally {
              board.releaseGlobally;
            }
          }
        `;
        assert.ok(!script.includes("generalPasteboard"));
        return execFileSync("/usr/bin/osascript", ["-l", "JavaScript", "-", ...args], { input: script, encoding: "utf8" });
      },
    },
  });
  await assert.rejects(rewriteRadianCopy({ url: TAB, changeCount: 1 }, "example.com"), /clipboard changed/);
  await rewriteRadianCopy({ url: TAB, changeCount: 2 }, "example.com");
  await rewriteRadianCopy({ url: TAB, changeCount: 2 }, '- "Quotes" & \\ paths 🗂️\n' + TAB + "?q=one&lang=en#page");
});
