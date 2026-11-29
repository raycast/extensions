import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  categoryExists,
  formatKeyInput,
  formatTagField,
  generateId,
  parseTagField,
  isDuplicate,
  keycapLabels,
  mergeShortcuts,
  normalizeShortcut,
  parseJsonImport,
  swapPinnedShortcuts,
  resolveCategory,
  validateShortcut,
} from "../src/schema";

import { parseKeyChord } from "../src/key-chord";

test("active app execution accepts one chord, not notes or sequences", () => {
  assert.deepEqual(parseKeyChord("⌃ ⌘ B"), { flags: 0x140000, character: "b" });
  assert.deepEqual(parseKeyChord("Hyper + 5"), { flags: 0x1e0000, character: "5" });
  assert.deepEqual(parseKeyChord("Cmd + Opt + Page Down"), { flags: 0x180000, code: 121 });
  assert.deepEqual(parseKeyChord("⌘,"), { flags: 0x100000, character: "," });
  for (const keys of ["", "⌘", "cmd+k cmd+c", "Hyper + O, G"]) assert.equal(parseKeyChord(keys), undefined);
});

test("key input keeps one space between characters", () => {
  assert.equal(formatKeyInput("⌃⌥J"), "⌃ ⌥ J");
  assert.equal(formatKeyInput("  ⌃  ⌥\tJ "), "⌃ ⌥ J");
  assert.equal(formatKeyInput("⌃ ⌥ "), "⌃ ⌥");
  assert.equal(formatKeyInput("  "), "");
  assert.equal(formatKeyInput("⌘⬆️"), "⌘ ⬆️");
});

test("key input preserves named keys during typing, pasting and reformatting", () => {
  const typed = [..."⌘Esc"].reduce((value, char) => formatKeyInput(value + char), "");
  assert.equal(typed, "⌘ Esc");
  assert.equal(formatKeyInput("⌘ E s c"), typed);
  assert.equal(formatKeyInput("⇧F12"), "⇧ F12");
  assert.equal(formatKeyInput("⌥ Page Down"), "⌥ Page Down");
});

const functionKeys = Array.from({ length: 35 }, (_, i) => `F${i + 1}`);
const printableAscii = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i));
const modifierSets = Array.from({ length: 16 }, (_, mask) => [..."⌃⌥⇧⌘"].filter((_, i) => mask & (1 << i)));

test("Keys preserves each shortcut token when pasted, typed incrementally and reformatted", () => {
  const tokens = [
    ...printableAscii,
    ...functionKeys,
    ..."ąćęłńóśźżĄĆĘŁŃÓŚŹŻ",
    ..."←→↓↑⌫⌦⇥↩⎋⇪",
    "⬆️",
    "Forward Delete",
    "Page Down",
    "Page Up",
    "Backspace",
    "Caps Lock",
    "Escape",
    "Esc",
    "Return",
    "Enter",
    "Space",
    "Tab",
    "Delete",
    "Home",
    "End",
    "Command",
    "Control",
    "Option",
    "Shift",
    "Hyper",
    "Cmd",
    "Ctrl",
    "Alt",
    "Windows",
    "Win",
  ];
  for (const modifiers of modifierSets) {
    for (const token of tokens) {
      const input = modifiers.join("") + token;
      const expected = [...modifiers, token].join(" ");
      assert.equal(formatKeyInput(input), expected, `paste: ${input}`);
      assert.equal(
        [...input].reduce((s, ch) => formatKeyInput(s + ch), ""),
        expected,
        `type: ${input}`
      );
      assert.equal(formatKeyInput(expected), expected, `reformat: ${input}`);
    }
  }
});

test("execution parser handles printable ASCII and each mapped key with every standard modifier set", () => {
  const mapped: [string, number][] = [
    ["Space", 49],
    ["Tab", 48],
    ["Return", 36],
    ["Enter", 36],
    ["Delete", 51],
    ["Backspace", 51],
    ["Forward Delete", 117],
    ["Esc", 53],
    ["Escape", 53],
    ["←", 123],
    ["→", 124],
    ["↓", 125],
    ["↑", 126],
    ["Home", 115],
    ["End", 119],
    ["Page Up", 116],
    ["Page Down", 121],
    ["⇥", 48],
    ["↩", 36],
    ["⌫", 51],
    ["⌦", 117],
    ["⎋", 53],
  ];
  [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90].forEach((code, i) =>
    mapped.push([`F${i + 1}`, code])
  );
  const bits: Record<string, number> = { "⌃": 18, "⌥": 19, "⇧": 17, "⌘": 20 };
  for (const modifiers of modifierSets) {
    const flags = modifiers.reduce((n, symbol) => n | (1 << bits[symbol]), 0);
    const input = (key: string) => formatKeyInput(modifiers.join("") + key);
    for (const [key, code] of mapped) assert.deepEqual(parseKeyChord(input(key)), { flags, code }, input(key));
    for (const key of printableAscii) {
      assert.deepEqual(parseKeyChord(input(key)), { flags, character: key.toLowerCase() }, input(key));
    }
  }
});

test("keycaps split modifiers but keep punctuation and named keys intact", () => {
  assert.deepEqual(keycapLabels("⌥⌘,"), ["⌥", "⌘", ","]);
  assert.deepEqual(keycapLabels("Cmd + Shift + Page Down"), ["Cmd", "Shift", "Page Down"]);
  assert.deepEqual(keycapLabels("⌘ + +"), ["⌘", "+"]);
});

test("generateId returns unique uuids", () => {
  const ids = new Set(Array.from({ length: 1000 }, generateId));
  assert.equal(ids.size, 1000);
});

test("pins survive storage and JSON import; legacy and non-boolean values stay unpinned", () => {
  const base = { title: "Open", keys: "O" };
  const stored = JSON.stringify(normalizeShortcut({ ...base, pinned: true }));
  assert.equal(normalizeShortcut(JSON.parse(stored)).pinned, true);
  assert.equal(parseJsonImport(stored)[0].pinned, true);
  for (const pinned of [undefined, false, "true"]) {
    assert.equal(normalizeShortcut({ ...base, pinned }).pinned, undefined);
  }
});

test("moving a pin swaps only the two visible pins, in either direction", () => {
  const items = ["a", "plain", "hidden", "b"].map((id) => normalizeShortcut({ id, pinned: id !== "plain" }));
  const moved = swapPinnedShortcuts(items, "b", "a");
  assert.deepEqual(
    moved.map((s) => s.id),
    ["b", "plain", "hidden", "a"]
  );
  assert.deepEqual(swapPinnedShortcuts(moved, "b", "a"), items);
  assert.equal(swapPinnedShortcuts(items, "a", "plain"), items);
  assert.equal(swapPinnedShortcuts(items, "a", "deleted"), items);
});

test("normalizeShortcut fills defaults and trims", () => {
  const s = normalizeShortcut({ title: "  Ghostty ", keys: " Hyper + O ", tags: ["app", "", 42] });
  assert.equal(s.title, "Ghostty");
  assert.equal(s.keys, "Hyper + O");
  assert.equal(s.category, "Uncategorized");
  assert.deepEqual(s.tags, ["app"]);
  assert.match(s.id, /^[0-9a-f-]{36}$/);
});

test("a newly typed tag survives save and reopen without a trailing newline", () => {
  const stored = JSON.stringify(
    normalizeShortcut({ title: "Show Keymap", keys: "K", tags: parseTagField("brand new") })
  );
  const reopened = normalizeShortcut(JSON.parse(stored));
  assert.equal(formatTagField(reopened.tags), "brand new");
});

test("editing multiple tags preserves spaces and commas; clearing the field removes all tags", () => {
  const tags = ["menu bar", "notes, drafts"];
  assert.deepEqual(parseTagField(formatTagField(tags)), tags);
  assert.deepEqual(parseTagField("  menu bar\r\n\n work "), ["menu bar", "work"]);
  assert.equal(parseTagField(" \n"), undefined);
  assert.equal(formatTagField(undefined), "");
});

test("normalizeShortcut survives garbage input", () => {
  for (const bad of [null, undefined, 42, "x", {}]) {
    const s = normalizeShortcut(bad);
    assert.equal(typeof s.id, "string");
    assert.ok(s.id.length > 0);
  }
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
