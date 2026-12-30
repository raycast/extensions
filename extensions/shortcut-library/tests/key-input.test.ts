import { strict as assert } from "node:assert";
import { test } from "node:test";
import { appendKeyToken, formatKeyInput } from "../src/key-input";

test("appendKeyToken joins tokens with a single space", () => {
  assert.equal(appendKeyToken("", "Esc"), "Esc");
  assert.equal(appendKeyToken("Hyper + O", "Esc"), "Hyper + O Esc");
  assert.equal(appendKeyToken("Hyper + O   ", "Esc"), "Hyper + O Esc");
});

test("formatKeyInput compacts spaced key names and normalizes plus spacing", () => {
  assert.equal(formatKeyInput("E s c"), "Esc");
  assert.equal(formatKeyInput("P a g e   U p"), "Page Up");
  assert.equal(formatKeyInput("Hyper+O"), "Hyper + O");
  assert.equal(formatKeyInput("⌘T"), "⌘T");
  assert.equal(formatKeyInput("  Hyper  +  O  "), "Hyper + O");
});
