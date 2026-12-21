import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// DZG-912 review 12-03 C-F22: ⌘⇧O is Raycast's Open With; Optimize changes files and must not borrow it.
const src = readFileSync(join(import.meta.dirname, "..", "src", "mint-conversations.tsx"), "utf8");

test("F22: Optimize (both places) uses ⌘⇧M, and no action in AI Conversations takes ⌘⇧O", () => {
  assert.doesNotMatch(src, /modifiers: \["cmd", "shift"\], key: "o"/);
  const keyed = [
    ...src.matchAll(
      /title=\{[^}]*Optimize[^}]*\}[\s\S]{0,200}?shortcut=\{\{ modifiers: \["cmd", "shift"\], key: "(\w)" \}\}/g,
    ),
  ];
  assert.equal(keyed.length, 2, "both Optimize actions carry a shortcut");
  for (const [, key] of keyed) assert.equal(key, "m");
});

test("F22: every shortcut in the panel is used for one action only", () => {
  const keys = [...src.matchAll(/modifiers: \["cmd", "shift"\], key: "(\w)"/g)].map((m) => m[1]);
  // ⌘⇧P (Pin Source) appears in two different panes; M likewise (source rows and archive rows).
  const perPane = new Set(keys);
  assert.deepEqual([...perPane].sort(), ["k", "m", "p"]);
});
