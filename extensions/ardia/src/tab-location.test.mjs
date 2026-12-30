import assert from "node:assert/strict";
import { test } from "node:test";
import { isBlank, tabLocations, tabLocation } from "./tab-location.ts";

const tab = (id) => ({ type: "tab", id });
const space = (parts) => ({ topApps: [], pinned: [], tabs: [], ...parts });

test("reads each tab's location from the sidebar section it is in", () => {
  const locations = tabLocations({
    windows: [{ spaces: [space({ topApps: [tab("a")], pinned: [tab("b")], tabs: [tab("c")] })] }],
  });
  assert.deepEqual(
    [...locations],
    [
      ["a", "topApp"],
      ["b", "pinned"],
      ["c", "unpinned"],
    ],
  );
});

test("tabs nested in pinned folders and groups are pinned", () => {
  const nested = { type: "folder", items: [{ type: "group", items: [tab("deep")] }, tab("shallow")] };
  const locations = tabLocations({ windows: [{ spaces: [space({ pinned: [nested] })] }] });
  assert.equal(locations.get("deep"), "pinned");
  assert.equal(locations.get("shallow"), "pinned");
});

test("covers every space of every window", () => {
  const locations = tabLocations({
    windows: [
      { spaces: [space({ tabs: [tab("a")] }), space({ pinned: [tab("b")] })] },
      { spaces: [space({ tabs: [tab("c")] })] },
    ],
  });
  assert.equal(locations.size, 3);
});

test("a tab missing from the sidebar falls back to its own pin", () => {
  const none = new Map();
  assert.equal(tabLocation({ id: "x", pinned: "tile" }, none), "topApp");
  assert.equal(tabLocation({ id: "x", pinned: "row" }, none), "pinned");
  assert.equal(tabLocation({ id: "x", pinned: null }, none), "unpinned");
});

test("the sidebar wins over the tab's own pin", () => {
  assert.equal(tabLocation({ id: "x", pinned: null }, new Map([["x", "pinned"]])), "pinned");
});

test("only a tab with no address and no title is blank", () => {
  assert.equal(isBlank({ url: "", title: "", customTitle: null }), true);
  assert.equal(isBlank({ url: null, title: null, customTitle: null }), true);
  assert.equal(isBlank({ url: "https://a.test", title: "", customTitle: null }), false);
  assert.equal(isBlank({ url: "", title: "Loading", customTitle: null }), false);
  assert.equal(isBlank({ url: "", title: "", customTitle: "Mine" }), false);
});
