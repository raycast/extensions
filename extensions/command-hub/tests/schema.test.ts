import { describe, expect, it } from "vitest";
import { configSummary, parseConfigJson, parseConfigValue, serializeConfig } from "../src/domain/schema";
import { sequentialIds, NOW } from "./helpers";

function baseRaw(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 2,
    sections: [{ id: "main", title: "Main", icon: "folder", aliases: [], order: 0 }],
    items: [],
    favorites: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function parse(raw: Record<string, unknown>, generateId = sequentialIds()) {
  return parseConfigValue(raw, { now: new Date(NOW), generateId });
}

describe("configuration parsing", () => {
  it("parses a valid configuration and normalizes ordering", () => {
    const raw = baseRaw({
      version: 1,
      sections: [
        { id: "dev", title: "Development", icon: "code", aliases: "dev, coding", order: 9 },
        { id: "favorites", title: "Favorites", icon: "star", order: 2 },
      ],
      items: [
        {
          id: "url-1",
          title: "Docs",
          type: "url",
          sectionId: "dev",
          order: 7,
          target: { url: "https://example.com/docs" },
        },
      ],
    });
    const result = parse(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // v1 Favorites section is migrated away; only "dev" remains
    expect(result.config.sections.map((section) => [section.id, section.order])).toEqual([["dev", 0]]);
    expect(result.config.sections.find((section) => section.id === "dev")?.aliases).toEqual(["dev", "coding"]);
    expect(result.config.items[0]).toMatchObject({ id: "url-1", sectionId: "dev", order: 0 });
  });

  it("migrates v1 Favorites section items to favorite references", () => {
    const raw = {
      version: 1,
      sections: [
        { id: "apps", title: "Applications", icon: "app", aliases: [], order: 0 },
        { id: "favorites", title: "Favorites", icon: "star", aliases: ["home"], order: 1 },
      ],
      items: [
        {
          id: "url-1",
          title: "Docs",
          type: "url",
          sectionId: "apps",
          order: 0,
          target: { url: "https://example.com/docs" },
        },
        {
          id: "fav-1",
          title: "Docs",
          type: "url",
          sectionId: "favorites",
          order: 0,
          target: { url: "https://example.com/docs" },
        },
      ],
      createdAt: NOW,
      updatedAt: NOW,
    };
    const result = parse(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.sections.some((section) => section.title.toLocaleLowerCase() === "favorites")).toBe(false);
    expect(result.config.favorites).toHaveLength(1);
    expect(result.config.favorites[0]).toMatchObject({ kind: "url", key: "url:https://example.com/docs" });
    expect(result.config.items).toHaveLength(1);
  });

  it("rejects unsupported versions and malformed JSON", () => {
    const version = parse(baseRaw({ version: 3 }));
    expect(version.ok).toBe(false);
    if (!version.ok) expect(version.error).toContain("Unsupported configuration version 3");

    const invalid = parseConfigJson("{not json");
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error).toContain("Invalid JSON");

    expect(parseConfigJson("   ").ok).toBe(false);
  });

  it("regenerates duplicate section ids and renames duplicate titles", () => {
    const result = parse(
      baseRaw({
        sections: [
          { id: "same", title: "One", order: 0 },
          { id: "same", title: "One", order: 1 },
        ],
        items: [
          {
            id: "url-1",
            title: "Example",
            type: "url",
            sectionId: "same",
            target: { url: "https://example.com" },
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(new Set(result.config.sections.map((section) => section.id)).size).toBe(2);
    expect(result.config.sections.map((section) => section.title)).toEqual(["One", "One (2)"]);
    expect(result.config.items[0]?.sectionId).toBe("same");
    expect(result.warnings.some((warning) => warning.includes("Duplicate section id"))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes("Duplicate section title"))).toBe(true);
  });

  it("replaces duplicate item ids", () => {
    const result = parse(
      baseRaw({
        items: [
          {
            id: "dup",
            title: "First",
            type: "url",
            sectionId: "main",
            target: { url: "https://one.example" },
          },
          {
            id: "dup",
            title: "Second",
            type: "url",
            sectionId: "main",
            target: { url: "https://two.example" },
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.items).toHaveLength(2);
    expect(new Set(result.config.items.map((item) => item.id)).size).toBe(2);
    expect(result.warnings.some((warning) => warning.includes("Duplicate item id"))).toBe(true);
  });

  it("skips unsafe or malformed targets with warnings", () => {
    const result = parse(
      baseRaw({
        items: [
          {
            id: "js",
            title: "Bad URL",
            type: "url",
            sectionId: "main",
            target: { url: "javascript:alert(1)" },
          },
          {
            id: "file",
            title: "Bad File",
            type: "file",
            sectionId: "main",
            target: { path: "relative/path" },
          },
          {
            id: "app",
            title: "Bad App",
            type: "application",
            sectionId: "main",
            target: { path: 42 },
          },
          {
            id: "cmd",
            title: "Bad Command",
            type: "raycast-command",
            sectionId: "main",
            target: { deeplink: "raycast://extensions/raycast/script-commands/hello" },
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.items).toHaveLength(0);
    expect(result.warnings.filter((warning) => warning.includes("skipped")).length).toBeGreaterThanOrEqual(3);
  });

  it("deduplicates identical targets inside one section but keeps them in different sections", () => {
    const result = parse(
      baseRaw({
        sections: [
          { id: "one", title: "One", order: 0 },
          { id: "two", title: "Two", order: 1 },
        ],
        items: [
          {
            id: "a",
            title: "A",
            type: "url",
            sectionId: "one",
            target: { url: "https://example.com" },
          },
          {
            id: "b",
            title: "B",
            type: "url",
            sectionId: "one",
            target: { url: "https://example.com" },
          },
          {
            id: "c",
            title: "C",
            type: "url",
            sectionId: "two",
            target: { url: "https://example.com" },
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.items.map((item) => item.id)).toEqual(["a", "c"]);
    expect(result.warnings.some((warning) => warning.includes("duplicate item"))).toBe(true);
  });

  it("moves orphaned items to the first valid section", () => {
    const result = parse(
      baseRaw({
        items: [
          {
            id: "orphan",
            title: "Orphan",
            type: "url",
            sectionId: "deleted-section",
            target: { url: "https://example.com" },
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.items[0]?.sectionId).toBe("main");
    expect(result.warnings.some((warning) => warning.includes("missing section"))).toBe(true);
  });

  it("creates an Imported section when no valid sections exist", () => {
    const result = parse(
      baseRaw({
        sections: [{ title: "" }],
        items: [
          {
            id: "url",
            title: "Example",
            type: "url",
            sectionId: "gone",
            target: { url: "https://example.com" },
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.sections).toHaveLength(1);
    expect(result.config.sections[0]?.title).toBe("Imported");
    expect(result.config.items[0]?.sectionId).toBe(result.config.sections[0]?.id);
  });

  it("derives script slugs from titles or file names", () => {
    const result = parse(
      baseRaw({
        items: [
          {
            id: "script-1",
            title: "Zen Personal",
            type: "script-command",
            sectionId: "main",
            target: { path: "/Users/test/scripts/zen.sh" },
          },
          {
            id: "script-2",
            title: "Привет",
            type: "script-command",
            sectionId: "main",
            target: { path: "/Users/test/scripts/hello.sh" },
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.items[0]).toMatchObject({
      target: { commandSlug: "zen-personal", path: "/Users/test/scripts/zen.sh" },
    });
    expect(result.config.items[1]).toMatchObject({ target: { commandSlug: "hello" } });
  });

  it("rebuilds Raycast command deeplinks from verified source fields", () => {
    const result = parse(
      baseRaw({
        items: [
          {
            id: "command",
            title: "My Pull Requests",
            type: "raycast-command",
            sectionId: "main",
            target: {
              ownerOrAuthor: "raycast",
              extensionName: "github",
              commandName: "my-pull-requests",
              extensionTitle: "GitHub",
              commandTitle: "My Pull Requests",
            },
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.items[0]).toMatchObject({
      target: {
        deeplink: "raycast://extensions/raycast/github/my-pull-requests",
        extensionTitle: "GitHub",
      },
    });
  });

  it("rejects configurations above the hard limits", () => {
    const tooManySections = parse(
      baseRaw({
        sections: Array.from({ length: 101 }, (_, index) => ({
          id: `s-${index}`,
          title: `Section ${index}`,
          order: index,
        })),
      }),
    );
    expect(tooManySections.ok).toBe(false);
    if (!tooManySections.ok) expect(tooManySections.error).toContain("more than 100 sections");
  });

  it("serializes and summarizes configurations", () => {
    const parsed = parse(
      baseRaw({
        items: [
          {
            id: "url",
            title: "Example",
            type: "url",
            sectionId: "main",
            target: { url: "https://example.com" },
          },
        ],
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const json = serializeConfig(parsed.config);
    expect(JSON.parse(json)).toMatchObject({ version: 2 });
    expect(configSummary(parsed.config)).toBe("1 section, 1 item");

    const reimported = parseConfigJson(json, { generateId: sequentialIds() });
    expect(reimported.ok).toBe(true);
  });
});
