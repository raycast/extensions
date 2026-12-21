import assert from "node:assert/strict";
import test from "node:test";
import type { Application } from "@raycast/api";
import { mergeSuggestions, parseAISuggestion, suggestCategoryLocally } from "../src/lib/suggest-category.ts";
import { validateArt, validatePreset } from "../src/lib/validate.ts";

const apps = [
  { name: "Slack", bundleId: "com.tinyspeck.slackmacgap", path: "/Applications/Slack.app" },
  { name: "WhatsApp", bundleId: "net.whatsapp.WhatsApp", path: "/Applications/WhatsApp.app" },
  { name: "Figma", bundleId: "com.figma.Desktop", path: "/Applications/Figma.app" },
  { name: "Stocks", bundleId: "com.apple.stocks", path: "/Applications/Stocks.app" },
] as unknown as Application[];

test("local suggestion matches topics and installed apps", () => {
  const chat = suggestCategoryLocally("Messaging & chat", apps);
  assert.ok(chat.apps.includes("com.tinyspeck.slackmacgap"));
  assert.ok(chat.apps.includes("net.whatsapp.WhatsApp"));
  assert.ok(chat.sites.includes("web.whatsapp.com"));

  const crypto = suggestCategoryLocally("Crypto & trading", apps);
  assert.ok(crypto.apps.includes("com.apple.stocks"));
  assert.ok(crypto.sites.includes("coinbase.com"));
  assert.ok(!crypto.apps.includes("com.figma.Desktop"));
});

test("AI suggestion is parsed, filtered to installed apps, and merged", () => {
  const parsed = parseAISuggestion(
    'Here you go: {"name":"Design","apps":["Figma","Not Installed"],"sites":["https://www.dribbble.com/","behance.net"]}',
    apps,
  );
  assert.ok(parsed);
  assert.deepEqual(parsed!.apps, ["com.figma.Desktop"]);
  assert.deepEqual(parsed!.sites, ["dribbble.com", "behance.net"]);
  const merged = mergeSuggestions(suggestCategoryLocally("Design inspiration", apps), parsed);
  assert.equal(merged.name, "Design");
  assert.ok(merged.sites.includes("pinterest.com"));
  assert.equal(parseAISuggestion("no json", apps), null);
});

test("art theme and 3-minute interval validate; legacy art without theme still loads", () => {
  assert.equal(validateArt({ folder: null, museum: true, intervalSec: 300 }).theme, "");
  assert.equal(
    validateArt({ folder: null, museum: true, intervalSec: 180, theme: " Impressionism " }).theme,
    "Impressionism",
  );
  const preset = validatePreset({
    id: "p",
    name: "P",
    config: { goal: "g", durationMin: 20, mode: "block", apps: [], sites: [], categoryIds: [], curtain: true },
    art: { folder: null, museum: true, intervalSec: 180, theme: "ukiyo-e" },
  });
  assert.equal(preset.art?.theme, "ukiyo-e");
});
