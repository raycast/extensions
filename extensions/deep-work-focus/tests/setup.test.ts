import assert from "node:assert/strict";
import test from "node:test";
import { ART_INTERVALS, ART_THEMES, CUSTOM_THEME_VALUE } from "../src/lib/art-themes.ts";
import manifest from "../package.json" with { type: "json" };
import { artFromPreferences } from "../src/lib/defaults.ts";
import { checkPermissions, parsePermissions } from "../src/lib/permissions.ts";

test("permission checks distinguish consent, denial and missing information", async () => {
  const raw = {
    accessibility: false,
    automation: { Safari: "Denied", Arc: "Allowed", Chromium: "Needs consent", Orion: "Unknown" },
  };
  assert.deepEqual(parsePermissions(raw), {
    accessibility: false,
    browsers: [
      { name: "Arc", status: "Allowed" },
      { name: "Chromium", status: "Needs consent" },
      { name: "Orion", status: "Unknown" },
      { name: "Safari", status: "Denied" },
    ],
  });
  assert.deepEqual(parsePermissions({ accessibility: true, automation: {} }), { accessibility: true, browsers: [] });
  assert.throws(() => parsePermissions({ accessibility: "yes", automation: {} }));
  assert.throws(() => parsePermissions({ accessibility: true, automation: { Safari: true } }));
  assert.equal(await checkPermissions(), null);
});

test("current art sources override saved sources while preserving presentation", () => {
  assert.deepEqual(artFromPreferences({}), { folder: null, museum: true, intervalSec: 300, theme: "" });
  assert.deepEqual(
    artFromPreferences(
      { museumArt: false, artFolder: " /new ", artInterval: "180" },
      { museum: true, folder: "/old", theme: "landscape", intervalSec: 60 },
    ),
    { folder: "/new", museum: false, intervalSec: 60, theme: "landscape" },
  );
  assert.equal(artFromPreferences({ artInterval: "unknown", artPrompt: "private" }).theme, "");
  assert.equal(
    artFromPreferences({ artTheme: "__custom__", artPrompt: "  " + "z".repeat(140) }).theme,
    "z".repeat(120),
  );
});

test("manifest and session forms offer the same art choices and defaults", () => {
  const prefs = new Map(manifest.preferences.map((pref) => [pref.name, pref]));
  const defaults = artFromPreferences({});
  assert.equal(prefs.get("museumArt")?.default, defaults.museum);
  assert.equal(prefs.get("artInterval")?.default, String(defaults.intervalSec));
  assert.equal(prefs.get("artTheme")?.default, defaults.theme);
  assert.equal(prefs.get("sessionLog")?.default, false);
  assert.deepEqual(
    prefs.get("artInterval")?.data,
    ART_INTERVALS.map(({ title, value }) => ({ title, value: String(value) })),
  );
  assert.deepEqual(prefs.get("artTheme")?.data, [...ART_THEMES, { title: "Custom Prompt", value: CUSTOM_THEME_VALUE }]);
});
