import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseKeyChord } from "../src/key-chord";

test("parseKeyChord parses macOS symbol chords", () => {
  assert.deepEqual(parseKeyChord("⌘T"), { flags: 1 << 20, character: "t" });
  assert.deepEqual(parseKeyChord("⇧⌘D"), { flags: (1 << 17) | (1 << 20), character: "d" });
  assert.deepEqual(parseKeyChord("⌃⌥⌘↩"), { flags: (1 << 18) | (1 << 19) | (1 << 20), code: 36 });
});

test("parseKeyChord parses named modifiers and special keys", () => {
  assert.deepEqual(parseKeyChord("ctrl+cmd+left"), { flags: (1 << 18) | (1 << 20), code: 123 });
  assert.deepEqual(parseKeyChord("Cmd + Shift + Space"), { flags: (1 << 20) | (1 << 17), code: 49 });
  assert.deepEqual(parseKeyChord("Alt+F5"), { flags: 1 << 19, code: 96 });
  assert.deepEqual(parseKeyChord("hyper o"), { flags: 0x1e0000, character: "o" });
  assert.deepEqual(parseKeyChord("Hyper + T"), { flags: 0x1e0000, character: "t" });
  assert.deepEqual(parseKeyChord("Super + T"), { flags: 1 << 20, character: "t" });
  assert.deepEqual(parseKeyChord("Meta + K"), { flags: 1 << 20, character: "k" });
  assert.deepEqual(parseKeyChord("Delete"), { flags: 0, code: 51 });
  assert.deepEqual(parseKeyChord("Forward Delete"), { flags: 0, code: 117 });
  assert.deepEqual(parseKeyChord("Cmd + Forward Delete"), { flags: 1 << 20, code: 117 });
});

test("parseKeyChord rejects sequences and alternatives", () => {
  assert.equal(parseKeyChord("⌃X, N"), undefined);
  assert.equal(parseKeyChord("⌘= / ⌘+"), undefined);
  assert.equal(parseKeyChord("⌃W, H"), undefined);
});
