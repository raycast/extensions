import { strict as assert } from "node:assert";
import { test } from "node:test";
import { formatKeys, keyAccessories } from "../src/key-display";

test("formatKeys normalizes modifier notation and order", () => {
  assert.equal(formatKeys("Cmd + Ctrl + S"), "⌃⌘S");
  assert.equal(formatKeys("Cmd + Shift + A"), "⇧⌘A");
  assert.equal(formatKeys("⌥⌘W"), "⌥⌘W");
  assert.equal(formatKeys("Hyper + G, Shift + G"), "Hyper + G, ⇧G");
  assert.equal(formatKeys("⌃X, E / ⌃X, ⌃E"), "⌃X, E / ⌃X, ⌃E");
});

test("formatKeys keeps key names, symbols, and alternatives intact", () => {
  assert.equal(formatKeys("⌘,"), "⌘,");
  assert.equal(formatKeys("⌘= / ⌘+"), "⌘= / ⌘+");
  assert.equal(formatKeys("f / /"), "f / /");
  assert.equal(formatKeys("jk / kj"), "jk / kj");
  assert.equal(formatKeys("Cmd + Page Up"), "⌘ + Page Up");
  assert.equal(formatKeys("⌘+S"), "⌘S");
  assert.equal(formatKeys("Cmd+Shift+S"), "⇧⌘S");
  assert.equal(formatKeys("⌃ ⌘ S"), "⌃⌘S");
  assert.equal(formatKeys("⌘ Page Up"), "⌘ + Page Up");
  assert.equal(formatKeys("⌘Page Up"), "⌘ + Page Up");
  assert.equal(formatKeys("⌘Page Down"), "⌘ + Page Down");
  assert.equal(formatKeys("⌘Forward Delete"), "⌘ + Forward Delete");
  assert.equal(formatKeys("⌘Caps Lock"), "⌘ + Caps Lock");
  assert.equal(formatKeys("⌘+"), "⌘+");
});

test("keyAccessories returns plain text or keycap tags", () => {
  const plain = keyAccessories("Cmd + Shift + A", "plain");
  assert.deepEqual(plain, [{ text: { value: "⇧⌘A", color: "raycast-secondary-text" } }]);

  const keycaps = keyAccessories("Hyper + G, Shift + G", "keycaps");
  assert.deepEqual(
    keycaps.map((item) => ("tag" in item ? item.tag.value : item.text.value)),
    ["Hyper", "G", ",", "⇧", "G"]
  );
});

test("keyAccessories separates alternatives in keycap mode", () => {
  const keycaps = keyAccessories("⌘= / ⌘+", "keycaps");
  assert.deepEqual(
    keycaps.map((item) => ("tag" in item ? item.tag.value : item.text.value)),
    ["⌘", "=", "/", "⌘", "+"]
  );
});

test("keyAccessories groups each chord in grouped mode", () => {
  const grouped = keyAccessories("Hyper + G, Shift + G / Esc", "grouped");
  assert.deepEqual(
    grouped.map((item) => ("tag" in item ? item.tag.value : item.text.value)),
    ["Hyper G", ",", "⇧ G", "/", "Esc"]
  );
});

test("keyAccessories supports no keycap color", () => {
  const items = keyAccessories("⌘T", "keycaps", "none");
  assert.deepEqual(items, [{ tag: { value: "⌘" } }, { tag: { value: "T" } }]);
  const blue = keyAccessories("⌘T", "keycaps", "blue");
  assert.deepEqual(blue, [{ tag: { value: "⌘", color: "#7cc4fa" } }, { tag: { value: "T", color: "#7cc4fa" } }]);
  const unspaced = keyAccessories("⌘+S", "keycaps", "none");
  assert.deepEqual(unspaced, [{ tag: { value: "⌘" } }, { tag: { value: "S" } }]);
  const pageUp = keyAccessories("⌘Page Up", "keycaps", "none");
  assert.deepEqual(pageUp, [{ tag: { value: "⌘" } }, { tag: { value: "Page Up" } }]);
});
