import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appendPage,
  displayPath,
  filterEntries,
  needsReveal,
  parseModifiedAt,
  planRowActions,
  trashLocation,
} from "../src/lib/voyager/browse.ts";
import { fillMissingLocationIcons } from "../src/lib/voyager/location-icons.ts";
import type { FolderEntry, VoyagerLocation } from "../src/lib/voyager/protocol.ts";

test("older app responses use the matching cloud provider's installed icon", async () => {
  const home = "/Users/test";
  const provider: VoyagerLocation = {
    name: "Work",
    path: `${home}/Library/CloudStorage/GoogleDrive-work@example.com`,
    kind: "folder",
  };
  const supplied = { ...provider, path: `${home}/Library/CloudStorage/GoogleDrive-personal`, icon: "from-voyager" };
  const unrelated = { ...provider, path: `${home}/Documents/GoogleDrive` };
  const result = await fillMissingLocationIcons(
    [provider, supplied, unrelated],
    home,
    async () => [
      { name: "Google", path: "/Applications/Google.app" },
      { name: "Google Drive", path: "/Applications/Google Drive.app" },
    ],
    async (path) => {
      assert.equal(path, "/Applications/Google Drive.app");
      return "installed-icon";
    },
  );
  assert.deepEqual(result, [{ ...provider, icon: "installed-icon" }, supplied, unrelated]);
});

test("app-provided location icons skip installed app discovery", async () => {
  const locations: VoyagerLocation[] = [
    { name: "Work", path: "/Users/test/Library/CloudStorage/GoogleDrive-work", kind: "folder", icon: "from-voyager" },
  ];
  let lookedUpApps = false;
  const result = await fillMissingLocationIcons(
    locations,
    "/Users/test",
    async () => {
      lookedUpApps = true;
      return [];
    },
    async () => null,
  );
  assert.deepEqual(result, locations);
  assert.equal(lookedUpApps, false);
});

test("folder rows use ⏎ to push, ⌘O for Open in Voyager, ⇧⌘C for Copy Path, ⇧⌘F for Finder, and ⌘I for details", () => {
  assert.deepEqual(planRowActions({ kind: "folder", hasPath: true }), [
    { id: "push" },
    { id: "open_in_voyager", shortcut: "cmd+o" },
    { id: "copy_path", shortcut: "cmd+shift+c" },
    { id: "reveal", shortcut: "cmd+shift+f" },
    { id: "details", shortcut: "cmd+i" },
  ]);
});

test("files add Open With Default App (⌘⏎)", () => {
  assert.deepEqual(planRowActions({ kind: "file", hasPath: true }), [
    { id: "open_in_voyager", shortcut: "cmd+o" },
    { id: "open_system", shortcut: "cmd+return" },
    { id: "copy_path", shortcut: "cmd+shift+c" },
    { id: "reveal", shortcut: "cmd+shift+f" },
    { id: "details", shortcut: "cmd+i" },
  ]);
  assert.ok(!planRowActions({ kind: "folder", hasPath: true }).some((action) => action.id === "open_system"));
});

test("a pinned collection in Browse Entries goes to results before offering Open in Voyager", () => {
  assert.deepEqual(planRowActions({ kind: "folder", hasPath: false, hasBrowseTarget: true }), [
    { id: "push" },
    { id: "open_in_voyager", shortcut: "cmd+o" },
  ]);
  assert.deepEqual(planRowActions({ kind: "folder", hasPath: false }), [{ id: "open_in_voyager", shortcut: "cmd+o" }]);
  assert.deepEqual(planRowActions({ kind: "pinned", hasPath: false })[0], {
    id: "open_pinned_tab",
    shortcut: "cmd+o",
  });
});

test("files and packages make Open in Voyager the first action and never push", () => {
  for (const kind of ["file", "package"] as const) {
    const plan = planRowActions({ kind, hasPath: true });
    assert.equal(plan[0]?.id, "open_in_voyager");
    assert.ok(!plan.some((action) => action.id === "push"));
  }
});

test("pinned tabs use ⇧⌘C to copy their title with or without a path", () => {
  for (const hasPath of [true, false]) {
    const plan = planRowActions({ kind: "pinned", hasPath });
    assert.deepEqual(plan[0], { id: "open_pinned_tab", shortcut: "cmd+o" });
    assert.deepEqual(
      plan.filter((action) => action.shortcut === "cmd+shift+c"),
      [{ id: "copy_title", shortcut: "cmd+shift+c" }],
    );
    assert.equal(
      plan.some((action) => action.id === "copy_path"),
      hasPath,
    );
  }
});

test("reveal applies to files and packages only", () => {
  assert.equal(needsReveal("folder"), false);
  assert.equal(needsReveal("file"), true);
  assert.equal(needsReveal("package"), true);
});

function entry(name: string): FolderEntry {
  return { name, path: `/x/${name}`, kind: "file", isHidden: false };
}

test("in-folder search narrows by name only, case-insensitively", () => {
  const entries = [entry("Report.pdf"), entry("notes.txt")];
  assert.deepEqual(
    filterEntries(entries, "REPORT").map((e) => e.name),
    ["Report.pdf"],
  );
  assert.equal(filterEntries(entries, " ").length, 2);
  assert.equal(filterEntries(entries, "x/").length, 0);
});

test("path display and modified time", () => {
  assert.equal(displayPath("/Users/a", "/Users/a"), "~");
  assert.equal(displayPath("/Users/a/Docs", "/Users/a"), "~/Docs");
  assert.equal(displayPath("/Users/ab/Docs", "/Users/a"), "/Users/ab/Docs");
  assert.equal(parseModifiedAt("2026-01-01T00:00:00Z")?.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(parseModifiedAt(1767225600)?.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(parseModifiedAt(1767225600000)?.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(parseModifiedAt("garbage"), undefined);
  assert.equal(parseModifiedAt(undefined), undefined);
});

test("the next page appends after the current one", () => {
  assert.deepEqual(appendPage([1, 2], [3]), [1, 2, 3]);
});

test("only the user's Trash and folders inside it have Trash behavior", () => {
  const home = "/Users/a";
  assert.equal(trashLocation(`${home}/.Trash/`, home), "root");
  assert.equal(trashLocation(`${home}/.Trash/old-folder/nested-folder`, home), "contents");
  assert.equal(trashLocation(`${home}/.Trash-old`, home), undefined);
  assert.equal(trashLocation(`${home}/Documents/.Trash`, home), undefined);
  assert.equal(trashLocation("/Users/another-user/.Trash", home), undefined);
});
