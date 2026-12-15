const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const path = require("node:path");

const NOTION = { name: "Notion", bundleId: "notion.id", path: "/Applications/Notion.app" };
const LINK = "https://app.notion.com/p/workspace/Page-0123456789abcdef0123456789abcdef?source=copy_link";

// Loads applescript-utils.ts with a fake clipboard and a fake Notion. Each handler
// plays Notion's part for one action and returns what the AppleScript would return:
// copyLink for the Copy Link to Current Page menu item (⌘L), copySelection for
// Edit > Copy (⌘C), and dismiss for the Escape key press.
function load(initialClipboard, notion) {
  const state = { content: initialClipboard, copies: [], actions: [] };
  const clipboard = {
    read: async () => ({ ...state.content }),
    readText: async () => state.content.text,
    copy: async (content, options) => {
      state.content = typeof content === "string" ? { text: content } : content;
      state.copies.push({ content, options });
    },
    clear: async () => {
      state.content = {};
    },
  };
  const run = (action) => {
    state.actions.push(action);
    return notion[action] ? notion[action](state) : "false";
  };
  const mocks = {
    "@raycast/api": { Clipboard: clipboard },
    "@raycast/utils": {
      runAppleScript: async (script) => {
        if (script.includes("key code 53")) return run("dismiss");
        if (script.includes('const shortcutKey = "L";')) return run("copyLink");
        if (script.includes('const shortcutKey = "C";')) return run("copySelection");
        throw new Error(`Unexpected script: ${script}`);
      },
    },
  };
  const exports = {};
  const file = path.join(__dirname, "..", "src/utils/applescript-utils.ts");
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(js, {
    exports,
    require: (id) => (Object.hasOwn(mocks, id) ? mocks[id] : require(id)),
    console,
    setTimeout,
  });
  return { ...exports, state };
}

const writes = (text) => (state) => {
  state.content = { text };
  return "true";
};
const writesNothing = () => "true";

test("finds Notion's menu items by shortcut, not by localized title", () => {
  const { scriptNotionPressMenuItem } = load({}, {});
  const script = scriptNotionPressMenuItem("notion.id", "L");
  assert.match(script, /const bundleId = "notion\.id";/);
  assert.match(script, /const shortcutKey = "L";/);
  assert.match(script, /AXMenuItemCmdChar/);
  assert.match(script, /AXMenuItemCmdModifiers/);
  assert.doesNotMatch(script, /Copy Link/);
  assert.doesNotMatch(script, /keystroke/);
  assert.doesNotMatch(script, /System Events/);
});

// Runs the script against a fake accessibility tree. Each menu is a list of items,
// and an item is { key, modifiers } for its shortcut, or {} when it has none.
function pressIn(menus, shortcutKey, { emptyLookups = 0, pressFails = false } = {}) {
  const { scriptNotionPressMenuItem } = load({}, {});
  const pressed = [];
  const array = (values) => ({ count: values.length, objectAtIndex: (i) => values[i] });
  const item = (menu, index, { key, modifiers }) => ({
    name: `${menu}:${index}`,
    attrs: { AXMenuItemCmdChar: key, AXMenuItemCmdModifiers: modifiers },
  });
  const menuBar = {
    attrs: {
      AXChildren: menus.map((items, menu) => ({
        attrs: { AXChildren: [{ attrs: { AXChildren: items.map((it, index) => item(menu, index, it)) } }] },
      })),
    },
  };
  const app = { attrs: { AXMenuBar: menuBar } };
  const $ = (v) => v;
  $.AXUIElementCreateApplication = () => app;
  $.AXUIElementCopyAttributeValue = (node, key, ref) => {
    const v = node.attrs[key];
    if (v === undefined) return -25212;
    ref[0] = Array.isArray(v) ? array(v) : v;
    return 0;
  };
  $.AXUIElementPerformAction = (node, action) => {
    pressed.push(`${action} ${node.name}`);
    return pressFails ? -25204 : 0;
  };
  $.NSRunningApplication = {
    runningApplicationsWithBundleIdentifier: () => array(emptyLookups-- > 0 ? [] : [{ processIdentifier: 1 }]),
  };
  $.NSThread = { sleepForTimeInterval: () => {} };
  const result = vm.runInNewContext(scriptNotionPressMenuItem("notion.id", shortcutKey), {
    $,
    Ref: () => [],
    ObjC: { import() {}, bindFunction() {}, unwrap: (v) => v },
  });
  return { result, pressed };
}

const MENUS = [
  [{}, { key: "Q", modifiers: 0 }],
  [{ key: "N", modifiers: 0 }, { key: "L", modifiers: 1 }, {}, { key: "L", modifiers: 0 }],
  [
    { key: "C", modifiers: 0 },
    { key: "L", modifiers: 0 },
  ],
];

test("presses the first menu item with the shortcut and no extra modifier keys", () => {
  assert.deepEqual(pressIn(MENUS, "L"), { result: true, pressed: ["AXPress 1:3"] });
  assert.deepEqual(pressIn(MENUS, "C"), { result: true, pressed: ["AXPress 2:0"] });
});

test("presses nothing when no menu item has the shortcut", () => {
  assert.deepEqual(pressIn(MENUS, "K"), { result: false, pressed: [] });
  assert.deepEqual(pressIn([], "L"), { result: false, pressed: [] });
});

test("tries the next menu when a menu item cannot be pressed", () => {
  assert.deepEqual(pressIn(MENUS, "L", { pressFails: true }), {
    result: false,
    pressed: ["AXPress 1:3", "AXPress 2:1"],
  });
});

test("finds Notion when the first lookups of the running app come back empty", () => {
  assert.deepEqual(pressIn(MENUS, "L", { emptyLookups: 2 }), { result: true, pressed: ["AXPress 1:3"] });
  assert.deepEqual(pressIn(MENUS, "L", { emptyLookups: 1000 }), { result: false, pressed: [] });
});

test("the menu script is valid JavaScript for osascript", { skip: process.platform !== "darwin" }, () => {
  const { scriptNotionPressMenuItem } = load({}, {});
  const { spawnSync } = require("node:child_process");
  const r = spawnSync(
    "/usr/bin/osascript",
    [
      "-l",
      "JavaScript",
      "-e",
      "new Function(" + JSON.stringify(scriptNotionPressMenuItem("notion.id", "L")) + '); "parsed";',
    ],
    { encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
});

test("returns the link Notion puts on the clipboard", async () => {
  const { getNotionPageUrl, state } = load({ text: "previous" }, { copyLink: writes(LINK) });
  assert.equal(await getNotionPageUrl(NOTION), LINK);
  assert.equal(state.content.text, LINK);
  assert.equal(state.actions.join(), "copyLink");
});

test("keeps the placeholder out of clipboard history", async () => {
  const { getNotionPageUrl, state } = load({ text: "previous" }, { copyLink: writes(LINK) });
  await getNotionPageUrl(NOTION);
  assert.equal(state.copies.length, 1);
  assert.equal(state.copies[0].options.concealed, true);
});

test("waits for Notion to write the link asynchronously", async () => {
  const { getNotionPageUrl, state } = load(
    { text: "previous" },
    {
      copyLink: (s) => {
        setTimeout(() => {
          s.content = { text: LINK };
        }, 120);
        return "true";
      },
    },
  );
  assert.equal(await getNotionPageUrl(NOTION), LINK);
  assert.equal(state.actions.join(), "copyLink");
});

test("copies the link from Notion's popover when the page does not have keyboard focus", async () => {
  const { getNotionPageUrl, state } = load(
    { text: "previous" },
    { copyLink: writesNothing, copySelection: writes(LINK), dismiss: () => "" },
  );
  assert.equal(await getNotionPageUrl(NOTION), LINK);
  assert.equal(state.content.text, LINK);
  assert.equal(state.actions.join(), "copyLink,copySelection,dismiss");
});

test("restores the clipboard and sends no key press when the selection is not a link", async () => {
  const { getNotionPageUrl, state } = load(
    { html: "<b>previous</b>", text: "previous" },
    { copyLink: writesNothing, copySelection: writes("Some selected text") },
  );
  assert.equal(await getNotionPageUrl(NOTION), "");
  assert.equal(state.content.html, "<b>previous</b>");
  assert.equal(state.content.text, "previous");
  assert.equal(state.actions.join(), "copyLink,copySelection");
});

test("restores the previous clipboard when Notion copies nothing at all", async () => {
  const { getNotionPageUrl, state } = load(
    { text: "previous" },
    { copyLink: writesNothing, copySelection: writesNothing },
  );
  assert.equal(await getNotionPageUrl(NOTION), "");
  assert.equal(state.content.text, "previous");
  assert.equal(state.actions.join(), "copyLink,copySelection");
});

test("restores the previous clipboard when the menu item is not found", async () => {
  const { getNotionPageUrl, state } = load({ text: "previous" }, { copyLink: () => "false" });
  assert.equal(await getNotionPageUrl(NOTION), "");
  assert.equal(state.content.text, "previous");
  assert.equal(state.actions.join(), "copyLink");
});

test("restores the previous clipboard when the script fails", async () => {
  const { getNotionPageUrl, state } = load(
    { text: "previous" },
    {
      copyLink: () => {
        throw new Error("System Events is not allowed assistive access");
      },
    },
  );
  assert.equal(await getNotionPageUrl(NOTION), "");
  assert.equal(state.content.text, "previous");
});

test("does nothing for an app without a bundle identifier", async () => {
  const { getNotionPageUrl, state } = load({ text: "previous" }, { copyLink: writes(LINK) });
  assert.equal(await getNotionPageUrl({ name: "Notion", path: "/Applications/Notion.app" }), "");
  assert.equal(state.copies.length, 0);
  assert.equal(state.actions.length, 0);
});
