import test from "node:test";
import assert from "node:assert/strict";
import { primaryShortcut, presetShortcutLabel } from "../utils/shortcuts";

test("preset labels match platform shortcuts", () => {
  assert.equal(presetShortcutLabel(1, "win32"), "Ctrl+1");
  assert.equal(presetShortcutLabel(5, "darwin"), "⌘5");
  assert.deepEqual(primaryShortcut("1"), {
    macOS: { modifiers: ["cmd"], key: "1" },
    Windows: { modifiers: ["ctrl"], key: "1" },
  });
});
