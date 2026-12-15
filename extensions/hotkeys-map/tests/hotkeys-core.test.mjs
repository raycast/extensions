import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const core = require("../assets/hotkeys-core.js");
const keyboardMap = require("../assets/keyboard-map.js");

test("escHtml and safeColor sanitize untrusted input", () => {
  assert.equal(core.escHtml(`<img src=x onerror="alert('xss')">`), "&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;");
  assert.equal(core.safeColor("#ff6363"), "#ff6363");
  assert.equal(core.safeColor("red; background:url(javascript:alert(1))"), "#888888");
});

test("getCanonicalCombo normalizes modifier order and ignores cleared/unknown keys", () => {
  const a = { key: "p", mods: ["cmd", "shift"] };
  const b = { key: "P", mods: ["shift", "cmd"] };
  assert.equal(core.getCanonicalCombo(a), "shift+cmd+P");
  assert.equal(core.getCanonicalCombo(a), core.getCanonicalCombo(b));
  assert.equal(core.getCanonicalCombo({ key: "", mods: [], cleared: true }), "");
  assert.equal(core.getCanonicalCombo({ key: "?", mods: ["cmd"] }), "");
});

test("getComfort and getSameHandStrain score Hyper and pinky chords accurately", () => {
  const hyperEasy = { key: "F", mods: ["ctrl", "opt", "cmd"] };
  assert.equal(core.getComfort(hyperEasy, false).label, "Easy");

  const hyperShiftEasy = { key: "K", mods: ["ctrl", "opt", "shift", "cmd", "hyper"] };
  assert.equal(core.getComfort(hyperShiftEasy, true).label, "Easy");

  const stretch = { key: "ArrowRight", mods: ["ctrl", "opt", "shift", "cmd", "hyper"] };
  assert.equal(core.getComfort(stretch, false).label, "Stretch");

  const pinky = { key: "A", mods: ["ctrl", "opt", "cmd"] };
  assert.equal(core.getSameHandStrain(pinky)?.level, "high");

  const crossHand = { key: "L", mods: ["ctrl", "opt", "cmd"] };
  assert.equal(core.getSameHandStrain(crossHand), null);
});

test("mapKeyForKeymap swaps positions for QWERTZ, AZERTY, Dvorak, and Colemak", () => {
  assert.equal(core.mapKeyForKeymap({ id: "Y", label: "Y" }, "QWERTZ").id, "Z");
  assert.equal(core.mapKeyForKeymap({ id: "Z", label: "Z" }, "QWERTZ").id, "Y");
  assert.equal(core.mapKeyForKeymap({ id: "Q", label: "Q" }, "AZERTY").id, "A");
  assert.equal(core.mapKeyForKeymap({ id: "D", label: "D" }, "Colemak").id, "S");
  assert.equal(core.mapKeyForKeymap({ id: "S", label: "S" }, "Dvorak").id, "O");
});

test("parseRaycastHotkeyValue parses standard, Hyper, arrow, and double-tap shortcuts", () => {
  assert.deepEqual(core.parseRaycastHotkeyValue("⌃⌥⇧⌘Q"), {
    key: "Q",
    mods: ["ctrl", "opt", "shift", "cmd", "hyper"]
  });
  assert.deepEqual(core.parseRaycastHotkeyValue("⌃⌥←"), {
    key: "ArrowLeft",
    mods: ["ctrl", "opt"]
  });
  assert.deepEqual(core.parseRaycastHotkeyValue("⌘×2"), {
    key: "CmdL",
    mods: ["cmd", "double"]
  });
  assert.equal(core.parseRaycastHotkeyValue("(none)"), null);
});

test("detectConflicts catches canonical duplicates, app layer overlaps, and skips cleared/ignored entries", () => {
  const hotkeys = [
    { title: "Cmd A", combo: "⇧⌘P", key: "P", mods: ["shift", "cmd"] },
    { title: "Cmd B", combo: "⌘⇧P", key: "P", mods: ["cmd", "shift"] },
    { title: "Cleared", combo: "(none)", key: "", mods: [], cleared: true }
  ];
  const appLayers = {
    visual_studio_code: {
      name: "Visual Studio Code",
      hotkeys: [{ title: "Command Palette", combo: "⇧⌘P", key: "P", mods: ["shift", "cmd"] }]
    }
  };
  const conflicts = core.detectConflicts({
    hotkeys,
    appLayers,
    activeAppLayers: new Set(["visual_studio_code"])
  });
  assert.equal(conflicts.filter((c) => c.severity === "high").length, 2);
  assert.equal(conflicts.filter((c) => c.severity === "med").length, 2);
});

test("validateImportedHotkeys accepts valid & cleared entries and rejects malformed JSON", () => {
  const groups = { core: { name: "Core", color: "#ff6363" } };
  const valid = core.validateImportedHotkeys(
    [
      { title: "Raycast", combo: "⌥Space", key: "Space", mods: ["opt"], group: "core" },
      { title: "Removed", combo: "(none)", key: "", mods: [], cleared: true, group: "unknown" }
    ],
    groups
  );
  assert.equal(valid.length, 2);
  assert.equal(valid[1].group, "core");
  assert.equal(valid[1].key, "");

  assert.throws(() => core.validateImportedHotkeys([{ group: "core" }], groups), /title/);
  assert.throws(() => core.validateImportedHotkeys([{ title: "Bad", combo: "⌘K", key: "K", mods: "cmd" }], groups), /mods/);
});

test("keyboardMap.renderKeyboardSvg supports QWERTZ and AZERTY keymaps", () => {
  const groups = { core: { name: "Core", color: "#ff6363" } };
  const hotkeys = [{ title: "Test", combo: "⌘Z", key: "Z", mods: ["cmd"], group: "core" }];
  const qwertzSvg = keyboardMap.renderKeyboardSvg({
    layout: "ANSI",
    keymap: "QWERTZ",
    profile: "macbook",
    mode: "map",
    hotkeys,
    groups,
  });
  assert.match(qwertzSvg, /data-key="Z"/);
  assert.match(qwertzSvg, /Test/);

  const azertySvg = keyboardMap.renderKeyboardSvg({
    layout: "ANSI",
    keymap: "AZERTY",
    profile: "macbook",
    mode: "map",
    hotkeys: [{ title: "Quit", combo: "⌘A", key: "A", mods: ["cmd"], group: "core" }],
    groups,
  });
  assert.match(azertySvg, /data-key="A"/);
  assert.match(azertySvg, /Quit/);
});
