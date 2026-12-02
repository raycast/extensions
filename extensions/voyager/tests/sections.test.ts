import assert from "node:assert/strict";
import { test } from "node:test";
import type { CatalogItem } from "../src/lib/voyager/protocol.ts";
import { filterCatalog, groupCatalog, browsablePinned } from "../src/lib/voyager/sections.ts";

function item(token: string, title: string, extra: Partial<CatalogItem> = {}): CatalogItem {
  return { targetToken: token, title, kind: "folder", ...extra };
}

const items: CatalogItem[] = [
  item("1", "Inbox"),
  item("2", "Specs", { locationName: "Docs", group: { id: "g1", title: "Work" } }),
  item("3", "Notes", { locationName: "Notes", group: { id: "g2", title: "Personal" } }),
  item("4", "Plans", { locationName: "Plans", group: { id: "g1", title: "Work" } }),
  item("5", "Blank group", { group: { id: "g3", title: "  " } }),
  item("6", "Chat", { kind: "chat" }),
];

test("groups become sections in first-appearance order; ungrouped and empty names gather under Pinned Tabs", () => {
  const sections = groupCatalog(items);
  assert.deepEqual(
    sections.map((section) => [section.title, section.items.map((entry) => entry.targetToken)]),
    [
      ["Pinned Tabs", ["1", "5", "6"]],
      ["Work", ["2", "4"]],
      ["Personal", ["3"]],
    ],
  );
});

test("no pinned tabs means no sections", () => {
  assert.deepEqual(groupCatalog([]), []);
});

test("narrows case-insensitively by title and location name", () => {
  assert.deepEqual(
    filterCatalog(items, "SPEC").map((entry) => entry.targetToken),
    ["2"],
  );
  assert.deepEqual(
    filterCatalog(items, "docs").map((entry) => entry.targetToken),
    ["2"],
  );
  assert.deepEqual(filterCatalog(items, "zzz"), []);
});

test("clearing a no-match query restores all groups and their original item order", () => {
  assert.deepEqual(groupCatalog(filterCatalog(items, "no matching pinned tab")), []);
  assert.deepEqual(groupCatalog(filterCatalog(items, "")), groupCatalog(items));
  assert.deepEqual(groupCatalog(filterCatalog(items, "   ")), groupCatalog(items));
});

test("the Browse start list keeps only folder and collection pinned tabs", () => {
  const browsable = [...items, item("7", "Home", { kind: "home" }), item("8", "Recents", { kind: "collection" })];
  assert.deepEqual(
    browsablePinned(browsable).map((entry) => entry.targetToken),
    ["1", "2", "3", "4", "5", "8"],
  );
});
