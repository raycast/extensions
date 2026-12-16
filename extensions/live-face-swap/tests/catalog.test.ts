import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { byIds, presets, remember, search, toggle, workspaceURL } from "../src/catalog";
import searchPresets from "../src/tools/search-presets";

test("all 24 presets have distinct IDs and bundled previews", () => {
  assert.equal(new Set(presets.map((item) => item.id)).size, 24);
  assert.deepEqual(
    readdirSync("assets")
      .filter((f) => !f.startsWith("."))
      .sort(),
    ["icon.png", ...presets.map((item) => item.id + ".webp")].sort(),
  );
});

test("links select the matching Standard workspace and nothing else", () => {
  const routes = {
    "face-swap": "/#live-face-swap",
    restyle: "/live-restyle#restyle-tool",
    "try-on": "/live-try-on#try-on-tool",
  };
  for (const preset of presets) {
    const url = new URL(workspaceURL(preset));
    assert.equal(url.origin, "https://live-face-swap.net");
    assert.equal(url.pathname + url.hash, routes[preset.effect]);
    assert.deepEqual([...url.searchParams], [["resumeLive", preset.effect + ":standard:" + preset.id]]);
  }
});

test("browse and AI tools share case-insensitive multiword matching", () => {
  assert.equal(search("  FOX  avatar ")[0].name, "Roux");
  assert.equal(search("try-on").length, 6);
  assert.equal(search("  ").length, 24);
  assert.equal(searchPresets({ effect: "restyle", query: "white black" })[0].name, "Midnight Noir");
  assert.equal(searchPresets({ effect: "face-swap", query: "blazer" }).length, 0);
  assert.equal(searchPresets({ effect: "try-on", query: "blue jacket" })[0].name, "Indigo Denim");
  assert.deepEqual(searchPresets({ query: "https://example.org/" }), []);
  assert.deepEqual(
    searchPresets({}).map((item) => item.url),
    presets.map(workspaceURL),
  );
});

test("favorites toggle independently and stale IDs are ignored", () => {
  const items = toggle(toggle([], presets[0].id), presets[3].id);
  assert.deepEqual(byIds([...items, "retired", items[0]]), [presets[3], presets[0]]);
  assert.deepEqual(toggle(items, presets[3].id), [presets[0].id]);
});

test("reopening promotes one item and limits recent history to 12", () => {
  const history = presets.reduce<string[]>((ids, item) => remember(ids, item.id), []);
  assert.deepEqual(
    history,
    presets
      .slice(-12)
      .reverse()
      .map((item) => item.id),
  );
  const reopened = remember(history, history[6]);
  assert.equal(reopened[0], history[6]);
  assert.equal(new Set(reopened).size, 12);
});
