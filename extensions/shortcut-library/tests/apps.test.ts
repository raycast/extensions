import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Application } from "@raycast/api";
import { appNameCandidates, isShortcutForApp, resolveShortcutApp, shortcutAppLabel } from "../src/apps";
import { normalizeShortcut } from "../src/schema";

function app(name: string, bundleId: string, localizedName?: string): Application {
  return { name, localizedName, bundleId, path: `/Applications/${name}.app` };
}

test("normalizeShortcut keeps optional app fields", () => {
  const s = normalizeShortcut({
    title: "New Tab",
    keys: "⌘T",
    app: " Safari ",
    appBundleId: " com.apple.Safari ",
  });
  assert.equal(s.app, "Safari");
  assert.equal(s.appBundleId, "com.apple.Safari");
  const blank = normalizeShortcut({ title: "X", keys: "K", app: " ", appBundleId: "" });
  assert.equal(blank.app, undefined);
  assert.equal(blank.appBundleId, undefined);
});

test("isShortcutForApp prefers bundle id and falls back to names and category", () => {
  const safari = app("Safari", "com.apple.Safari");
  assert.equal(isShortcutForApp({ app: "Safari", appBundleId: "com.apple.Safari" }, safari), true);
  assert.equal(isShortcutForApp({ app: "Safari", appBundleId: "com.other" }, safari), false);
  assert.equal(isShortcutForApp({ app: "safari" }, safari), true);
  assert.equal(isShortcutForApp({ category: "Safari" }, safari), true);
  assert.equal(isShortcutForApp({ app: "Chrome", category: "Safari" }, safari), false);
  assert.equal(isShortcutForApp({ app: "Safari" }, undefined), false);
});

test("app name candidates include localized names", () => {
  const localized = app("Safari", "com.apple.Safari", "Safari PL");
  assert.deepEqual(appNameCandidates(localized), ["safari", "safari pl"]);
  assert.equal(isShortcutForApp({ app: "Safari PL" }, localized), true);
});

test("resolveShortcutApp finds icons by bundle id, name, or legacy category", () => {
  const safari = app("Safari", "com.apple.Safari");
  const ghostty = app("Ghostty", "com.mitchellh.ghostty");
  assert.equal(resolveShortcutApp({ appBundleId: "com.mitchellh.ghostty" }, [safari, ghostty]), ghostty);
  assert.equal(resolveShortcutApp({ app: "Ghostty" }, [safari, ghostty]), ghostty);
  assert.equal(resolveShortcutApp({ category: "Ghostty" }, [safari, ghostty]), ghostty);
  assert.equal(resolveShortcutApp({ appBundleId: "com.unknown" }, [safari, ghostty]), undefined);
});

test("shortcutAppLabel uses explicit app name or resolved app name", () => {
  const ghostty = app("Ghostty", "com.mitchellh.ghostty");
  assert.equal(shortcutAppLabel({ app: "Ghostty" }, ghostty), "Ghostty");
  assert.equal(shortcutAppLabel({ appBundleId: ghostty.bundleId }, ghostty), "Ghostty");
  assert.equal(shortcutAppLabel({ category: "Ghostty" }, ghostty), "Ghostty");
  assert.equal(shortcutAppLabel({ appBundleId: "com.unknown" }), undefined);
});
