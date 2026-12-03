import { describe, expect, it } from "vitest";
import { buildDefaultConfig } from "../src/domain/defaults";
import { emptyCatalog } from "../src/domain/catalog";
import { resolveFavorites, referencedTargetKeys } from "../src/domain/favorites";
import { toggleFavoriteRef } from "../src/domain/favorites";
import { CONFIG_VERSION } from "../src/domain/types";
import { sequentialIds, NOW, makeConfig } from "./helpers";
import type { HubConfig } from "../src/domain/types";

function catalogWithAppAndCommand() {
  return {
    applications: [{ name: "ChatGPT", path: "/Applications/ChatGPT.app", bundleId: "com.openai.chat" }],
    commands: [
      {
        id: "raycast/github/my-pull-requests",
        ownerOrAuthor: "raycast",
        extensionName: "github",
        extensionTitle: "GitHub",
        commandName: "my-pull-requests",
        commandTitle: "My Pull Requests",
        description: "Open my pull requests",
        extensionDescription: "",
        categories: ["Productivity"],
        manifestPath: "/extensions/github/package.json",
      },
    ],
    scripts: [],
    warnings: [],
    scannedAt: NOW,
  };
}

describe("favorites references", () => {
  it("normalizes stable favorite references without duplicates", () => {
    const config = makeConfig(
      [{ id: "main", title: "Main", icon: "folder", aliases: [], order: 0 }],
      [],
    );
    const withFavorites = {
      ...config,
      favorites: [
        { kind: "application", key: "bundle:com.openai.chat" },
        { kind: "application", key: "bundle:com.openai.chat" },
      ] as { kind: string; key: string }[],
    };
    const next = toggleFavoriteRef(withFavorites as HubConfig, "application", "bundle:com.openai.chat");
    expect(next.favorites).toHaveLength(0);
    const restored = toggleFavoriteRef(next, "application", "bundle:com.openai.chat");
    expect(restored.favorites).toHaveLength(1);
  });

  it("resolves catalog entries even when the item is not stored in config.items", () => {
    const config = makeConfig(
      [{ id: "main", title: "Main", icon: "folder", aliases: [], order: 0 }],
      [],
    );
    const withFavorites = { ...config, favorites: [{ kind: "application", key: "bundle:com.openai.chat" }] } as HubConfig;
    const resolved = resolveFavorites(withFavorites, catalogWithAppAndCommand());
    expect(resolved).toHaveLength(1);
    expect(resolved[0]?.application?.name).toBe("ChatGPT");
  });

  it("tracks favorite target keys in referencedTargetKeys", () => {
    const config = makeConfig(
      [{ id: "main", title: "Main", icon: "folder", aliases: [], order: 0 }],
      [],
    );
    const withFavorites = { ...config, favorites: [{ kind: "raycast-command", key: "raycast/github/my-pull-requests" }] } as HubConfig;
    expect(referencedTargetKeys(withFavorites)).toContain("raycast-command|raycast/github/my-pull-requests");
  });

  it("defaults contain only curated favorites references", () => {
    const config = buildDefaultConfig(catalogWithAppAndCommand(), { now: new Date(NOW), makeId: sequentialIds() });
    expect(config.favorites.length).toBeGreaterThan(0);
    expect(config.favorites.every((ref) => typeof ref.kind === "string" && typeof ref.key === "string")).toBe(true);
    const resolved = resolveFavorites(config, catalogWithAppAndCommand());
    expect(resolved.every((entry) => entry.item !== undefined || entry.application !== undefined)).toBe(true);
  });
});

describe("configuration version", () => {
  it("keeps config version 2 after default seeding", () => {
    const config = buildDefaultConfig(emptyCatalog(), { now: new Date(NOW), makeId: sequentialIds() });
    expect(config.version).toBe(CONFIG_VERSION);
  });
});
