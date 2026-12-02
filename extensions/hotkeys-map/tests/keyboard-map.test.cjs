const assert = require("node:assert/strict");
const test = require("node:test");
const { renderKeyboardSvg, findConflicts, heldKeys, matchesModFilter } = require("../assets/keyboard-map");
const starter = require("../assets/hotkeys-data");

test("each keyboard profile includes its physical keys in both layouts", () => {
  for (const layout of ["ANSI", "ISO"]) {
    for (const profile of ["macbook", "tkl", "full"]) {
      const svg = renderKeyboardSvg({ ...starter, layout, profile });
      for (const arrow of ["↑", "←", "↓", "→"]) assert.ok(svg.includes(">" + arrow + "</text>"));
      assert.equal(svg.includes(">F12</text>"), profile !== "macbook");
      assert.equal(svg.includes(">⌧</text>"), profile === "full");
      assert.equal(svg.includes(">§</text>"), layout === "ISO");
    }
  }
});

test("free-key occupancy is independent of the visible group and heatmap reflects density", () => {
  const hotkeys = ["A", "A", "S"].map((key) => ({ key, title: key, group: "core" }));
  const options = { groups: starter.groups, hotkeys };
  for (const theme of ["dark", "light"]) {
    const free = renderKeyboardSvg({ ...options, theme, mode: "free", hotkeys: [], occupied: ["A", "S"] });
    assert.doesNotMatch(keyGroup(free, "A"), /<circle/);
    assert.match(keyGroup(free, "D"), /<circle/);
    const heat = renderKeyboardSvg({ ...options, theme, mode: "heatmap" });
    const level = (key) => luminance(keyGroup(heat, key).match(/<rect [^>]*fill="(#[a-f0-9]+)"/)[1]);
    assert.ok(theme === "light" ? level("A") < level("S") : level("A") > level("S"));
  }
});

test("badges distinguish exact overlaps from shared keys and honor ignored conflicts", () => {
  const hotkeys = ["cmd", "opt", "shift"].map((mod) => ({ title: mod, key: "A", mods: [mod], combo: mod + "A" }));
  const layers = [{ name: "Editor", hotkeys: [{ title: "Select", key: "A", mods: ["ctrl"] }] }];
  assert.deepEqual(findConflicts(hotkeys, layers), []);
  hotkeys.push({ ...hotkeys[0], title: "Second" });
  const duplicates = findConflicts(hotkeys, layers);
  assert.deepEqual(
    duplicates.map((c) => c.h.title),
    ["cmd", "Second"],
  );
  assert.deepEqual(findConflicts(hotkeys, layers, new Set(duplicates.map((c) => c.cid))), []);
  layers[0].hotkeys[0].mods = ["opt"];
  assert.match(findConflicts(hotkeys, layers).find((c) => c.h.title === "opt").reason, /Overlaps with Editor/);
});

test("Hyper filters and physical highlights follow the editor settings", () => {
  const h = { key: "A", mods: ["ctrl", "opt", "cmd"] };
  assert.ok(matchesModFilter(h, "ctrloptcmd"));
  assert.ok(!matchesModFilter(h, "hyper"));
  assert.deepEqual(heldKeys("ctrloptcmd", { hyperKeyPhysical: "OptR" }).primary, ["OptR"]);
  assert.deepEqual(heldKeys("hyper", { hyperIncludeShift: true }).primary, ["Caps"]);
});

function keyGroup(svg, id) {
  return svg.split('<g data-key="' + id + '">')[1].split("</g>")[0];
}

function luminance(hex) {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)
    .map((pair) => {
      const v = parseInt(pair, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("key labels and conflict counts keep AA contrast across themes and modes", () => {
  for (const theme of ["light", "dark"]) {
    for (const mode of ["map", "free", "heatmap"]) {
      const svg = renderKeyboardSvg({
        ...starter,
        theme,
        mode,
        selectedKey: "V",
        held: heldKeys("ctrloptcmd"),
        conflictKeys: ["V", "ArrowRight"],
      });
      for (const [, key] of svg.matchAll(/<g data-key="[^"]*">(.*?)<\/g>/gs)) {
        const background = luminance(key.match(/<rect [^>]*fill="(#[a-f0-9]+)"/)[1]);
        for (const [, color] of key.matchAll(/<text [^>]*fill="(#[a-f0-9]+)"/g)) {
          const foreground = luminance(color);
          assert.ok(
            (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05) >= 4.5,
            theme + " " + mode,
          );
        }
      }
    }
  }
});

test("compact preview keeps all keys and the selected binding's full name", () => {
  const compact = renderKeyboardSvg({ ...starter, compact: true, selectedKey: "V" });
  assert.match(keyGroup(compact, "V"), /Clipboard History/);
  assert.equal((compact.match(/data-key=/g) || []).length, 64);
  assert.doesNotMatch(compact, />Keyboard Map<\/text>|>Core Raycast<\/text>/);
  assert.match(renderKeyboardSvg(starter), />Core Raycast<\/text>/);
});

test("exact combo queries accept symbols, names in any order, arrows, and configured Hyper", () => {
  const { parseComboQuery, getCanonicalCombo } = require("../assets/keyboard-map");
  const clipboard = getCanonicalCombo(starter.hotkeys.find((h) => h.title === "Clipboard History"));
  for (const query of ["⌘⇧V", "cmd+shift+v", "shift command v", "Shift + ⌘V"])
    assert.equal(parseComboQuery(query, false), clipboard);
  assert.equal(parseComboQuery("control+alt+left", false), parseComboQuery("⌃⌥←", false));
  assert.equal(parseComboQuery("hyper+k", false), parseComboQuery("⌃⌥⌘K", false));
  assert.equal(parseComboQuery("hyper+k", true), parseComboQuery("⌃⌥⇧⌘K", false));
  assert.notEqual(parseComboQuery("cmd+v", false), clipboard);
  assert.equal(parseComboQuery("cmd+=", false), "cmd+=");
  for (const query of ["Command Palette", "⌘", "shift", "V", "cb"])
    assert.equal(parseComboQuery(query, false), undefined);
});
