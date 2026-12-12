const assert = require("node:assert/strict");
const { test } = require("node:test");
const { editorURL, supportsEditor } = require("../dist/test/lib/editor");
const { decodeSteps } = require("../dist/test/lib/steps");
const {
  formatStep,
  tooltipForStep,
  keywordsForSteps,
} = require("../dist/test/lib/keymap");

test("editor routes are explicit and preserve bundle ID case", () => {
  assert.equal(editorURL({ kind: "global" }), "kommand://add-global-shortcut");
  assert.equal(
    editorURL({ kind: "app", bundleId: "com.apple.Safari" }),
    "kommand://add-shortcut?bundleId=com.apple.Safari",
  );
  assert.ok(editorURL({ kind: "app", bundleId: "com.example.app-2" }));
});

test("unsupported targets never fall through to a global shortcut", () => {
  for (const bundleId of [
    undefined,
    "",
    "Finder",
    "a..b",
    "com.foo?x=y",
    "com.a&b",
    "com.apple.dock",
    "com.apple.loginwindow",
    "com.curiouscode.kommand",
    "com.curiouscode.kommand.evaluation",
    "a." + "x".repeat(254),
  ]) {
    assert.equal(editorURL({ kind: "app", bundleId }), undefined);
  }
});

test("editor compatibility starts at 2.2, with numeric version comparison", () => {
  for (const version of ["", "unknown", "1.99", "2.1.9", "2.2beta"])
    assert.equal(supportsEditor(version), false);
  for (const version of ["2.2", "2.2.0", "2.3", "2.10", "3.0"])
    assert.equal(supportsEditor(version), true);
});

const legacy = { legacyKeyCode: 8, legacyModifierFlags: 1 << 20 };
test("old stores and undecodable sequences still use the legacy key", () => {
  for (const sequenceData of [null, Buffer.alloc(0), "[]", "not json"]) {
    assert.equal(formatStep(decodeSteps({ ...legacy, sequenceData })[0]), "⌘C");
  }
});

test("unknown mouse actions cannot become a legacy keyboard shortcut", () => {
  const sequenceData = JSON.stringify([
    { modifierFlags: 0, mouse: { button: "left", action: "future" } },
  ]);
  assert.deepEqual(decodeSteps({ ...legacy, sequenceData }), []);
});

test("multi-step JSON preserves layout overrides, Caps Lock, Fn and mouse actions", () => {
  const sequence = [
    { keyCode: 6, modifierFlags: 0x9f0000 },
    { modifierFlags: 0, mouse: { button: "right", action: "doubleClick" } },
  ];
  const labels = new Map([[6, "Y"]]);
  for (const sequenceData of [
    JSON.stringify(sequence),
    Buffer.from(JSON.stringify(sequence)),
  ]) {
    const steps = decodeSteps({ ...legacy, sequenceData });
    assert.equal(
      steps.map((step) => formatStep(step, labels)).join(" → "),
      "⌃⌥⇧⌘⇪fnY → Right double-click",
    );
    const words = keywordsForSteps(steps, labels);
    for (const word of [
      "caps lock",
      "fn",
      "function",
      "y",
      "right",
      "double click",
      "mouse",
    ])
      assert.ok(words.includes(word), word);
  }
});

for (const [button, name] of Object.entries({
  left: "Left",
  middle: "Middle",
  right: "Right",
  button4: "Mouse 4",
  button5: "Mouse 5",
})) {
  for (const [action, label] of Object.entries({
    click: "click",
    doubleClick: "double-click",
    drag: "drag",
  })) {
    test(name + " " + label + " is readable and searchable", () => {
      const sequenceData = JSON.stringify([
        { mouse: { button, action }, modifierFlags: 1 << 20 },
      ]);
      const steps = decodeSteps({ ...legacy, sequenceData });
      assert.equal(formatStep(steps[0]), "⌘ " + name + " " + label);
      assert.equal(tooltipForStep(steps[0]), "Command + " + name + " " + label);
      const words = keywordsForSteps(steps);
      for (const word of [
        "mouse",
        "cmd",
        ...name.toLowerCase().split(" "),
        label,
      ])
        assert.ok(words.includes(word), word);
    });
  }
}

test("prefer the installed app over a Debug build and skip CI test hosts", () => {
  const { installedKommand } = require("../dist/test/lib/editor");
  const bundleId = "com.curiouscode.kommand";
  const ci = { bundleId, path: "/tmp/Build/Products/CI/kommand.app" };
  const debug = { bundleId, path: "/tmp/Build/Products/Debug/kommand.app" };
  const installed = { bundleId, path: "/Applications/kommand.app" };
  const moved = { bundleId, path: "/Volumes/Apps/Custom.app" };
  assert.equal(installedKommand([ci, debug, installed]), installed.path);
  assert.equal(installedKommand([ci, moved]), moved.path);
  assert.equal(installedKommand([ci, { path: installed.path }]), undefined);
});
