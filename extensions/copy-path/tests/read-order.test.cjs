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
  vm.runInNewContext(js, { exports, require: (id) => (Object.hasOwn(mocks, id) ? mocks[id] : require(id)), console });
  return exports;
}

const CHROME = { name: "Google Chrome", bundleId: "com.google.Chrome", path: "/Applications/Google Chrome.app" };
const TAB = "https://example.com/the-tab-in-use";
const tick = () => new Promise((resolve) => setImmediate(resolve));

// Loads common-utils.ts with fake reads. Each read is recorded when it starts and
// answers with the value given for it, which may be a promise that resolves later.
function context(answers = {}, preferences = {}) {
  const started = [];
  const copies = [];
  const read = (name, empty) => async () => {
    started.push(name);
    return (await answers[name]) ?? empty;
  };
  const utils = load("src/utils/common-utils.ts", {
    "./path-format": { formatHomePath: (p) => p, formatPathHUD: (paths) => paths[0] },
    "./picker-selection": { getSelectedPickerPaths: read("picker", []) },
    "./applescript-utils": {
      getFocusWindowPath: read("windowPath", ""),
      getArcFocusedPageUrl: read("arc", ""),
      getCrestFocusedPageUrl: read("crest", ""),
      getChromiumBrowserPath: read("chromium", ""),
      getWebkitBrowserPath: read("webkit", ""),
      getFocusWindowTitle: read("windowTitle", ""),
      getVSCodeActiveFilePath: read("vsCodeKeystroke", ""),
      getNotionPageUrl: read("notionMenuItem", ""),
    },
    "./constants": {
      arcBundleId: "company.thebrowser.Browser",
      crestBundleId: "com.pauldavis.crest",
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
    "@raycast/api": {
      getPreferenceValues: () => ({ useTildeForHome: false }),
      updateCommandMetadata: async () => {},
      captureException: () => {},
      Clipboard: { copy: async (value) => copies.push(value) },
      Toast: { Style: {} },
    },
    "parse-url": () => ({}),
  });
  return { utils, started, copies };
}

// Runs the part of the command that handles apps other than Finder and QSpace.
async function copyFrom(utils, app) {
  utils.startReads(app);
  if (await utils.copySelectedPickerPath(app)) return;
  if (!utils.isEmpty(await utils.copyWindowPath(app))) return;
  if (utils.isEmpty(await utils.copyBrowserTabUrl(app))) await utils.copyUnSupportedAppContent(app);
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
