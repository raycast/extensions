// Run with pnpm dlx tsx --test tests/directory.test.cjs
const assert = require("node:assert/strict");
const { test, mock } = require("node:test");
const Module = require("node:module");
const load = Module._load;
const data = [
  {
    name: "Example",
    description: "Guide",
    domain: "https://example.com",
    category: "developer-tools",
    llmsTxtUrl: "https://example.com/llms.txt",
  },
];
const cache = new Map();
const storage = {
  getItem: async (key) => cache.get(key),
  setItem: async (key, value) => cache.set(key, value),
  removeItem: async (key) => cache.delete(key),
};
const open = mock.fn(async () => {
  throw Error("offline");
});
mock.method(Module, "_load", function (id, ...args) {
  if (id === "@raycast/api")
    return {
      getPreferenceValues: () => ({ cacheDuration: "bad", historyRetention: "bad" }),
      LocalStorage: storage,
      open,
    };
  if (id === "@raycast/utils") return { showFailureToast: async () => {} };
  if (id === "./storage") return { addToHistory: async () => {} };
  return load.call(this, id, ...args);
});
const { fetchWebsitesData, handleWebsiteAction } = require("../src/utils.ts");
test("deduplicates downloads, treats invalid cache preferences as 24h, and bounds fetches", async (t) => {
  cache.set("websites-data", "[]");
  cache.set("websites-data-timestamp", String(Date.now() - 90000000));
  const fetch = t.mock.method(global, "fetch", async () => ({ ok: true, json: async () => data }));
  const results = await Promise.all(Array.from({ length: 8 }, () => fetchWebsitesData()));
  assert.deepEqual(results[0], data);
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(fetch.mock.calls[0].arguments[1].signal);
});
test("storage failure cannot discard a valid response", async (t) => {
  cache.clear();
  t.mock.method(storage, "setItem", async () => {
    throw Error("quota");
  });
  t.mock.method(global, "fetch", async () => ({ ok: true, json: async () => data }));
  assert.deepEqual(await fetchWebsitesData(true), data);
});
test("a failed open is not repeated", async () => {
  await handleWebsiteAction(data[0], "view_llms");
  assert.equal(open.mock.callCount(), 1);
});
test("history survives invalid preferences and distinguishes same-name guides", async () => {
  const { getHistory, removeFromHistory } = require("../src/storage.ts");
  const first = { website: data[0], action: "copy_llms", timestamp: Date.now() };
  const second = { ...first, website: { ...first.website, llmsTxtUrl: "https://example.com/docs/llms.txt" } };
  cache.set("history", JSON.stringify([first, second]));
  await removeFromHistory(first);
  assert.deepEqual(await getHistory(), [second]);
  cache.set("history", "{}");
  assert.deepEqual(await getHistory(), []);
});
test("rejects non-web registry actions before caching", async (t) => {
  cache.clear();
  t.mock.method(global, "fetch", async () => ({
    ok: true,
    json: async () => [{ ...data[0], domain: "file:///test" }],
  }));
  await assert.rejects(fetchWebsitesData(true));
  assert.equal(cache.size, 0);
});
