const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, mocks) {
  const source = fs.readFileSync(path.join(__dirname, "../src", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  new Function("require", "exports", outputText)((name) => mocks[name] ?? require(name), exports);
  return exports;
}

function setup(preferences = {}) {
  const events = [];
  const storage = new Map();
  const api = {
    getPreferenceValues: () => preferences,
    LocalStorage: {
      getItem: async (key) => storage.get(key),
      setItem: async (key, value) => storage.set(key, value),
      removeItem: async (key) => storage.delete(key),
    },
    getSelectedText: async () => {
      throw Error("unavailable");
    },
    Clipboard: {
      readText: async () => {
        events.push("clipboard");
        return " C++ & 日本 ";
      },
    },
    open: async (url) => events.push(url),
    closeMainWindow: async () => events.push("closed"),
  };
  const mocks = {
    "@raycast/api": api,
    "@raycast/utils": { showFailureToast: async (error) => events.push(error.message) },
  };
  const search = load("lib/browser-search.ts", mocks);
  const command = load("search-selected-text.ts", { ...mocks, "./lib/browser-search": search }).default;
  return { events, storage, api, search, command, mocks };
}

test("fresh installs need neither a key nor access to clipboard or history", async () => {
  const manifest = require("../package.json");
  assert.equal(manifest.preferences.find((p) => p.name === "apikey").required, false);
  assert.equal(manifest.preferences.find((p) => p.name === "rememberSearchHistory").default, false);
  assert.equal(manifest.commands.find((c) => c.name === "search-selected-text").preferences[0].default, false);
  const { command, events, storage } = setup();
  await command();
  assert.deepEqual(events, ["Select some text in the active app first."]);
  assert.equal(storage.size, 0);
});

test("selection wins, clipboard fallback is encoded, history shared, blank input rejected", async () => {
  const { command, api, events, search } = setup({ useClipboardFallback: true, rememberSearchHistory: true });
  await command();
  assert.deepEqual(events, [
    "clipboard",
    "https://www.youtube.com/results?search_query=C%2B%2B%20%26%20%E6%97%A5%E6%9C%AC",
    "closed",
  ]);
  api.getSelectedText = async () => "  a#b  ";
  await command();
  assert.deepEqual(events.slice(3), [search.searchUrl("a#b"), "closed"]);
  assert.deepEqual(await search.readHistory(), ["a#b", "C++ & 日本"]);
  api.getSelectedText = async () => " ";
  api.Clipboard.readText = async () => undefined;
  await command();
  assert.equal(events.at(-1), "Select or copy some text first.");
});

test("history is opt-in, bounded, deduplicated, removable and separate from pinned items", async () => {
  const prefs = { rememberSearchHistory: false };
  const { search, storage, api } = setup(prefs);
  await search.openSearch("private");
  assert.equal(storage.size, 0);
  storage.set("pins", "untouched");
  prefs.rememberSearchHistory = true;
  for (let index = 0; index < 51; index++) await search.openSearch("Term" + index);
  await search.openSearch("term1");
  assert.equal((await search.readHistory()).length, 50);
  assert.equal((await search.readHistory())[0], "term1");
  await search.removeHistory("term1");
  const remaining = await search.readHistory();
  assert.equal(remaining.length, 49);
  prefs.rememberSearchHistory = false;
  assert.deepEqual(await search.readHistory(), []);
  await search.openSearch("disabled");
  prefs.rememberSearchHistory = true;
  api.open = async () => {
    throw Error("browser error");
  };
  await assert.rejects(search.openSearch("failed"), /browser error/);
  assert.deepEqual(await search.readHistory(), remaining);
  await search.removeHistory();
  assert.deepEqual([...storage], [["pins", "untouched"]]);
});

test("suggestions validate navigation URLs and never record displayed results", async (t) => {
  const { search, storage } = setup({ rememberSearchHistory: true });
  const controller = new AbortController();
  const data = [
    "a",
    ["a", "ab", "https://example.org", "javascript:bad", "file:///tmp", "https://", "https://user:pw@host"],
    ["", "", "Site"],
    [],
    { "google:suggesttype": ["QUERY", "QUERY", ...Array(5).fill("NAVIGATION")] },
  ];
  const fetch = t.mock.method(global, "fetch", async () => Response.json(data));
  assert.deepEqual(await search.suggestions("a", controller.signal), [
    { text: "ab" },
    { text: "Site", url: "https://example.org/" },
  ]);
  assert.equal(fetch.mock.calls[0].arguments[1].signal, controller.signal);
  assert.equal(storage.size, 0);
  fetch.mock.mockImplementation(async () => new Response("", { status: 503 }));
  assert.deepEqual(await search.suggestions("a", controller.signal), []);
});

test("API tools enforce a key and pass configured credentials to the Google client", async () => {
  const preferences = {};
  const { mocks } = setup(preferences);
  const calls = [];
  const youtube = load("lib/youtubeapi.ts", {
    ...mocks,
    react: {},
    "./utils": {},
    "duration-iso-8601": {},
    "@googleapis/youtube": {
      youtube: (config) => {
        calls.push(config);
        return {
          search: {
            list: async (params) => {
              calls.push(params.q);
              return { data: { items: [] } };
            },
          },
        };
      },
    },
  });
  await assert.rejects(youtube.searchVideos("topic"), /API key/);
  assert.deepEqual(calls, []);
  preferences.apikey = "configured";
  assert.deepEqual(await youtube.searchVideos("topic"), []);
  assert.deepEqual(calls, [{ version: "v3", auth: "configured" }, "topic"]);
});
