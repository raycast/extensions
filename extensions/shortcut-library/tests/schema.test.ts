import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  categoryExists,
  generateId,
  isDuplicate,
  mergeShortcuts,
  normalizeShortcut,
  parseJsonImport,
  resolveCategory,
  movePinnedShortcut,
  validateShortcut,
} from "../src/schema";

test("generateId returns unique uuids", () => {
  const ids = new Set(Array.from({ length: 1000 }, generateId));
  assert.equal(ids.size, 1000);
});

test("normalizeShortcut fills defaults and trims", () => {
  const s = normalizeShortcut({ title: "  Ghostty ", keys: " Hyper + O ", tags: ["app", "", 42] });
  assert.equal(s.title, "Ghostty");
  assert.equal(s.keys, "Hyper + O");
  assert.equal(s.category, "Uncategorized");
  assert.deepEqual(s.tags, ["app"]);
  assert.match(s.id, /^[0-9a-f-]{36}$/);
});

test("normalizeShortcut survives garbage input", () => {
  for (const bad of [null, undefined, 42, "x", {}]) {
    const s = normalizeShortcut(bad);
    assert.equal(typeof s.id, "string");
    assert.ok(s.id.length > 0);
  }
});

test("normalizeShortcut keeps pinned flag", () => {
  assert.equal(normalizeShortcut({ title: "A", keys: "K", pinned: true }).pinned, true);
  assert.equal(normalizeShortcut({ title: "A", keys: "K", pinned: false }).pinned, undefined);
});

test("movePinnedShortcut reorders pinned entries by visible neighbor", () => {
  const items = [
    normalizeShortcut({ id: "a", title: "A", keys: "A", pinned: true }),
    normalizeShortcut({ id: "b", title: "B", keys: "B", pinned: true }),
    normalizeShortcut({ id: "c", title: "C", keys: "C" }),
  ];
  const moved = movePinnedShortcut(items, "a", "b");
  assert.deepEqual(
    moved.map((s) => s.id),
    ["b", "a", "c"]
  );
  assert.equal(movePinnedShortcut(items, "a", "c"), items);

  const pins = [
    normalizeShortcut({ id: "a", title: "A", keys: "A", pinned: true }),
    normalizeShortcut({ id: "b", title: "B", keys: "B", pinned: true }),
    normalizeShortcut({ id: "c", title: "C", keys: "C", pinned: true }),
  ];
  const downPastHidden = movePinnedShortcut(pins, "a", "c");
  assert.deepEqual(
    downPastHidden.map((s) => s.id),
    ["b", "c", "a"]
  );
  const upPastHidden = movePinnedShortcut(pins, "c", "a");
  assert.deepEqual(
    upPastHidden.map((s) => s.id),
    ["c", "a", "b"]
  );
});

test("validateShortcut flags missing title/keys", () => {
  assert.equal(validateShortcut({ title: "t", keys: "k" }), undefined);
  assert.match(validateShortcut({ keys: "k" })!, /Title/);
  assert.match(validateShortcut({ title: "t" })!, /Keys/);
});

test("parseJsonImport accepts array or single object, rejects invalid rows", () => {
  const one = parseJsonImport('{"title":"A","keys":"K"}');
  assert.equal(one.length, 1);
  const many = parseJsonImport('[{"title":"A","keys":"K"},{"title":"B","keys":"K2"}]');
  assert.equal(many.length, 2);
  assert.throws(() => parseJsonImport('[{"title":"","keys":"K"}]'), /Row 1/);
  assert.throws(() => parseJsonImport("not json"), SyntaxError);
});

test("parseJsonImport assigns fresh ids to every row", () => {
  const json = '[{"id":"same","title":"A","keys":"K"},{"id":"same","title":"B","keys":"K2"}]';
  const items = parseJsonImport(json);
  assert.notEqual(items[0].id, items[1].id);
  assert.notEqual(items[0].id, "same");
});

const CATEGORIES = ["Uncategorized", "Work"];

test("categoryExists matches case-insensitively and ignores blanks", () => {
  assert.equal(categoryExists(["Work", "Home"], "work"), true);
  assert.equal(categoryExists(["Work"], "  Home "), false);
  assert.equal(categoryExists(["Work"], "   "), false);
  assert.equal(categoryExists(["Work"], "  wOrK "), true);
});

test("resolveCategory prefers an exact existing match, then a newly typed name", () => {
  assert.equal(resolveCategory("Home", false, "work", CATEGORIES), "Work");
  assert.equal(resolveCategory("Home", false, "New Cat", CATEGORIES), "New Cat");
  assert.equal(resolveCategory("Home", true, "Wor", CATEGORIES), "Home");
  assert.equal(resolveCategory("Home", false, "", CATEGORIES), "Home");
  assert.equal(resolveCategory("", false, "   ", CATEGORIES), "Uncategorized");
});

test("isDuplicate matches on normalized title+keys", () => {
  const existing = [{ id: "1", category: "Cat", title: "Ghostty", keys: "Hyper + O", tags: [] }];
  assert.ok(isDuplicate({ id: "2", title: " ghostty ", keys: "hyper + o" }, existing));
  assert.ok(!isDuplicate({ id: "2", title: "Other", keys: "Hyper + O" }, existing));
  const canonical = [{ id: "1", category: "Cat", title: "Save", keys: "⇧⌘S" }];
  assert.ok(isDuplicate({ id: "2", title: "save", keys: "Cmd + Shift + S" }, canonical));
  const spaced = [{ id: "1", category: "Cat", title: "Save", keys: "⌃⌘S" }];
  assert.ok(isDuplicate({ id: "2", title: "save", keys: "⌃ ⌘ S" }, spaced));
  const pageUp = [{ id: "1", category: "Cat", title: "Scroll", keys: "Cmd + Page Up" }];
  assert.ok(isDuplicate({ id: "2", title: "scroll", keys: "⌘Page Up" }, pageUp));
});

test("isDuplicate keeps titles separate from key formatting", () => {
  const control = [normalizeShortcut({ title: "Control Center", keys: "Cmd + C" })];
  assert.ok(!isDuplicate({ id: "2", title: "Ctrl Center", keys: "Cmd + C" }, control));
  const saveAs = [normalizeShortcut({ title: "Save As", keys: "Cmd + Shift + S" })];
  assert.ok(!isDuplicate({ id: "2", title: "Save + As", keys: "Cmd + Shift + S" }, saveAs));
});

test("isDuplicate scopes matches to the shortcut's app", () => {
  const chrome = [
    normalizeShortcut({ app: "Chrome", appBundleId: "com.google.Chrome", title: "Save", keys: "Cmd + S" }),
  ];
  assert.ok(
    !isDuplicate({ id: "2", title: "Save", keys: "Cmd + S", app: "Safari", appBundleId: "com.apple.Safari" }, chrome)
  );
  assert.ok(
    isDuplicate({ id: "2", title: "save", keys: "Cmd+S", app: "Chrome", appBundleId: "com.google.Chrome" }, chrome)
  );
  const namesOnly = [normalizeShortcut({ app: "Chrome", title: "Save", keys: "Cmd + S" })];
  assert.ok(!isDuplicate({ id: "2", title: "Save", keys: "Cmd + S", app: "Safari" }, namesOnly));
});

test("isDuplicate matches legacy category-only entries against explicit app details", () => {
  const legacy = [normalizeShortcut({ category: "Safari", title: "New Tab", keys: "Cmd + T" })];
  const modern = normalizeShortcut({
    category: "Safari",
    app: "Safari",
    appBundleId: "com.apple.Safari",
    title: "New Tab",
    keys: "⌘T",
  });
  assert.ok(isDuplicate(modern, legacy));
  assert.equal(mergeShortcuts(legacy, [modern]).skipped, 1);

  const named = [normalizeShortcut({ app: "Safari", title: "New Tab", keys: "Cmd + T" })];
  assert.ok(isDuplicate(normalizeShortcut({ category: "Safari", title: "New Tab", keys: "⌘T" }), named));
});

test("mergeShortcuts keeps same title/keys for different apps", () => {
  const existing = [
    normalizeShortcut({ app: "Chrome", appBundleId: "com.google.Chrome", title: "Save", keys: "Cmd + S" }),
  ];
  const incoming = [
    normalizeShortcut({ app: "Safari", appBundleId: "com.apple.Safari", title: "Save", keys: "Cmd + S" }),
  ];
  const { added, skipped } = mergeShortcuts(existing, incoming);
  assert.equal(skipped, 0);
  assert.equal(added.length, 1);
  assert.equal(added[0].appBundleId, "com.apple.Safari");
});

test("mergeShortcuts skips duplicates within and across batches", () => {
  const existing = [normalizeShortcut({ title: "A", keys: "K" })];
  const incoming = [
    normalizeShortcut({ title: "a ", keys: " k" }),
    normalizeShortcut({ title: "B", keys: "K2" }),
    normalizeShortcut({ title: "B", keys: "K2" }),
  ];
  const { added, skipped } = mergeShortcuts(existing, incoming);
  assert.equal(added.length, 1);
  assert.equal(added[0].title, "B");
  assert.equal(skipped, 2);
});
