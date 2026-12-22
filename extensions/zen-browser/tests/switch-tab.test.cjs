const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const ts = require("typescript");

const source = readFileSync(path.join(__dirname, "../src/actions/switch-tab.ts"), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
});

const tab = { id: 1, title: 'A "quoted" tab', url: "https://example.com/", active: false };

async function simulate(tabs, result, after = tabs) {
  const calls = [];
  const exports = {};
  const api = {
    BrowserExtension: { getTabs: async () => (calls.length ? after : tabs) },
    Clipboard: { paste: (text) => calls.push(text) },
    closeMainWindow: () => calls.push("close"),
    showHUD: (text) => calls.push(text),
  };
  const utils = {
    runAppleScript: (script, [title]) => {
      assert.ok(!script.includes(tab.title));
      calls.push(title);
      return result;
    },
    showFailureToast: (error) => {
      throw error;
    },
  };
  runInNewContext(outputText, {
    exports,
    require: (id) => (id === "@raycast/api" ? api : utils),
    setTimeout: (callback) => callback(),
  });
  await exports.switchTab(tab);
  return calls;
}

test("closed and navigated tabs never trigger automation", async () => {
  for (const tabs of [[], [{ ...tab, url: "https://example.org/" }]]) {
    const calls = await simulate(tabs);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /changed or closed/);
  }
});

test("duplicate or missing titles request manual tab search", async () => {
  for (const tabs of [[tab, { ...tab, id: 2 }], [{ ...tab, title: undefined }]]) {
    const calls = await simulate(tabs, "manual");
    assert.deepEqual(calls.slice(0, 3), ["close", "", "% " + tab.url]);
  }
});

test("loss of focus prevents pasting", async () => {
  const calls = await simulate([tab], "inactive");
  assert.ok(!calls.includes("% " + tab.url));
});

test("an exact active ID and URL confirm the switch", async () => {
  const active = { ...tab, active: true };
  assert.deepEqual(await simulate([tab], "pressed", [active]), ["close", tab.title]);
  for (const other of [tab, { ...active, id: 2 }, { ...active, url: "https://example.org/" }]) {
    const calls = await simulate([tab], "pressed", [other]);
    assert.match(calls.at(-1), /Could not confirm/);
  }
});
