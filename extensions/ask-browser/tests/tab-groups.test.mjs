import test from "node:test";
import assert from "node:assert/strict";
import { groupTabs } from "../src/tab-groups.ts";

test("keeps nested groups, sleeping tabs and ungrouped tabs in the current space", () => {
  const sidebar = {
    spaces: [{ id: 1, active: 10 }],
    groups: [
      { id: 2, space: 1, name: "Work" },
      { id: 3, space: 1, name: "Research", parent: 2 },
      { id: 4, space: 1, name: "Docs", parent: 3 },
    ],
    tabs: [
      { id: 10, space: 1, group: 4 },
      { id: 11, space: 2, group: null },
      { id: 12, space: 1, group: null },
      { id: 13, space: 1, group: 4, unloaded: true },
    ],
  };
  const result = groupTabs(sidebar, 1);
  assert.equal(result.active, 10);
  assert.deepEqual(result.sections.map(([, section]) => [section.title, section.tabs.map(t => t.id)]),
    [["Work › Research › Docs", [10, 13]], ["Ungrouped", [12]]]);
});

test("handles cyclic group references and missing groups", () => {
  const result = groupTabs({
    spaces: [{ id: 1 }],
    groups: [{ id: 2, space: 1, name: "Loop", parent: 2 }],
    tabs: [{ space: 1, group: 2 }, { space: 1, group: 3 }],
  }, 1);
  assert.deepEqual(result.sections.map(([, section]) => section.title), ["Loop", "Ungrouped"]);
});

import { reconcileTabs } from "../src/tab-groups.ts";

test("refresh replaces closed tabs, keeps sleeping tabs and updates titles and selection", () => {
  const sidebar = {
    spaces: [{ id: 1, active: 2 }],
    tabs: [
      { id: 1, space: 1, url: "sleep", unloaded: true },
      { id: 2, space: 1, url: "keep", group: 3, title: "Old" },
      { id: 3, space: 1, url: "closed" },
    ],
  };
  const result = reconcileTabs(sidebar, 1, 3, [
    { id: "a", space: { id: 1 }, url: "keep", title: "Updated", shown: false },
    { id: "b", space: { id: 1 }, url: "new", title: "New", shown: true },
    { id: "c", space: { id: 2 }, url: "other" },
  ]);
  assert.deepEqual(result.tabs.map(t => t.url), ["sleep", "keep", "new"]);
  assert.equal(result.tabs[1].title, "Updated");
  assert.equal(result.tabs[1].group, 3);
  assert.equal(result.tabs[2].id, result.active);
  assert.deepEqual(reconcileTabs(sidebar, 1, 0, []).tabs, []);
});

test("refresh keeps duplicate URLs distinct", () => {
  const tabs = [1, 2].map(id => ({ id, space: 1, url: "same", title: "same" }));
  const live = ["b", "a"].map(id => ({ id, space: { id: 1 }, url: "same", title: "same", shown: id === "b" }));
  const result = reconcileTabs({ spaces: [{ id: 1, active: 2 }], tabs }, 1, 2, live);
  assert.deepEqual(result.tabs.map(t => t.liveId), ["a", "b"]);
});

test("nested tabs inherit group colors unless the child has its own color", () => {
  const sidebar = {
    spaces: [{ id: 1 }],
    groups: [{ id: 2, space: 1 }, { id: 3, parent: 2, space: 1 }],
    group_styles: { 2: { color: 0x0080ff } },
    tabs: [{ space: 1, group: 3 }, { space: 1, group: null }],
  };
  const colors = () => groupTabs(sidebar, 1).sections.map(([, section]) => section.color);
  assert.deepEqual(colors(), ["#0080ff", undefined]);
  sidebar.group_styles[3] = { color: 0xff6600 };
  assert.deepEqual(colors(), ["#ff6600", undefined]);
});
