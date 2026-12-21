import assert from "node:assert/strict";
import test from "node:test";
import { migrateCatalogSeed, resolveCategoriesForInstalledApps } from "../src/lib/catalog.ts";
import { matchWebAppsToSites } from "../src/lib/installed-apps.ts";
import type { Catalog } from "../src/lib/types.ts";

function legacyCatalog(): Catalog {
  return {
    v: 1,
    rev: 1,
    categories: [
      { id: "social", name: "Social Media", builtin: true, apps: [], sites: ["x.com"] },
      { id: "custom-1", name: "Mine", builtin: false, apps: ["com.example.app"], sites: ["example.com"] },
    ],
    presets: [
      {
        id: "morning-journal-20m",
        name: "Morning Journal — 20m",
        config: {
          goal: "Morning Journal",
          durationMin: 20,
          mode: "block",
          apps: [],
          sites: [],
          categoryIds: [],
          curtain: true,
        },
      },
      {
        id: "deep-work-150m",
        name: "Deep Work — 150m",
        config: {
          goal: "Deep Work",
          durationMin: 150,
          mode: "block",
          apps: [],
          sites: [],
          categoryIds: ["social"],
          curtain: false,
        },
      },
    ],
    hooks: [],
  };
}

test("seed migration upgrades untouched Morning Journal and preserves edited presets and custom categories", () => {
  const migrated = migrateCatalogSeed(legacyCatalog());
  const morning = migrated.presets.find((p) => p.id === "morning-journal-20m")!;
  assert.deepEqual(morning.config.categoryIds, ["social", "messaging", "email", "news", "video"]);
  // Deep Work was edited by the user (only social), so it is preserved.
  assert.deepEqual(migrated.presets.find((p) => p.id === "deep-work-150m")!.config.categoryIds, ["social"]);
  assert.deepEqual(migrated.categories.find((c) => c.id === "custom-1")!.apps, ["com.example.app"]);
  assert.ok(migrated.categories.find((c) => c.id === "messaging"));
});

test("installed web apps matching category sites are added and uninstalled built-in apps hidden", () => {
  const installed = [
    {
      bundleId: "net.imput.helium.app.lodlkdfmihgonocnmddehnfgiljnadcf",
      name: "X",
      url: "https://x.com/?utm_source=homescreen",
    },
    { bundleId: "com.apple.MobileSMS", name: "Messages" },
  ];
  assert.deepEqual(matchWebAppsToSites(["x.com", "twitter.com"], installed), [
    "net.imput.helium.app.lodlkdfmihgonocnmddehnfgiljnadcf",
  ]);
  const resolved = resolveCategoriesForInstalledApps(migrateCatalogSeed(legacyCatalog()), installed);
  const social = resolved.categories.find((c) => c.id === "social")!;
  assert.ok(social.apps.includes("net.imput.helium.app.lodlkdfmihgonocnmddehnfgiljnadcf"));
  assert.ok(!social.apps.includes("com.linkedin.LinkedIn"));
});
