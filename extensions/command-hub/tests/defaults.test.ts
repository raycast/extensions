import { describe, expect, it } from "vitest";
import type { Catalog, DiscoveredRaycastCommand, DiscoveredScriptCommand } from "../src/domain/catalog";
import { itemTargetKey } from "../src/domain/catalog";
import { emptyCatalog } from "../src/domain/catalog";
import { buildDefaultConfig, DEFAULT_SECTION_BLUEPRINTS } from "../src/domain/defaults";
import { sequentialIds, NOW } from "./helpers";

function command(extensionName: string, commandName: string, commandTitle: string): DiscoveredRaycastCommand {
  return {
    id: `raycast/${extensionName}/${commandName}`,
    ownerOrAuthor: "raycast",
    extensionName,
    extensionTitle: extensionName.replace(/-/g, " "),
    commandName,
    commandTitle,
    description: `${commandTitle} description`,
    extensionDescription: "",
    categories: ["Productivity"],
    manifestPath: `/extensions/${extensionName}/package.json`,
  };
}

function script(title: string, packageName: string | undefined, duplicateSlug = false): DiscoveredScriptCommand {
  const slug = title.toLocaleLowerCase().replace(/\s+/g, "-");
  return {
    id: `/scripts/${slug}.sh`,
    path: `/scripts/${slug}.sh`,
    title,
    description: "",
    packageName,
    icon: "🧭",
    mode: "compact",
    commandSlug: slug,
    duplicateSlug,
  };
}

function catalog(overrides: Partial<Catalog> = {}): Catalog {
  return {
    ...emptyCatalog(),
    applications: [
      { name: "ChatGPT", path: "/Applications/ChatGPT.app", bundleId: "com.openai.codex" },
      { name: "ChatGPT copy", path: "/Applications/ChatGPT copy.app", bundleId: "com.openai.codex" },
      { name: "Claude", path: "/Applications/Claude.app", bundleId: "com.anthropic.claudefordesktop" },
      { name: "Zed", path: "/Applications/Zed.app", bundleId: "dev.zed.Zed" },
    ],
    commands: [
      command("app-folders", "open-app-folder", "Open App Folder"),
      command("app-folders", "manage-folders", "Manage Folders"),
      command("github", "my-pull-requests", "My Pull Requests"),
      command("flush-dns", "index", "Flush DNS"),
    ],
    scripts: [script("Zen Personal", "Zen"), script("Other Task", "Misc"), script("Ignored Duplicate", "Misc", true)],
    scannedAt: NOW,
    ...overrides,
  };
}

describe("default configuration", () => {
  it("builds all requested sections in order", () => {
    const config = buildDefaultConfig(catalog(), { now: new Date(NOW), makeId: sequentialIds() });
    expect(config.sections.map((section) => section.title)).toEqual(
      DEFAULT_SECTION_BLUEPRINTS.map((blueprint) => blueprint.title),
    );
    expect(config.sections.map((section) => section.order)).toEqual(
      DEFAULT_SECTION_BLUEPRINTS.map((_, index) => index),
    );
  });

  it("seeds only items that were actually discovered", () => {
    const config = buildDefaultConfig(catalog(), { now: new Date(NOW), makeId: sequentialIds() });
    const bySection = new Map<string, string[]>();
    for (const section of config.sections) bySection.set(section.id, []);
    for (const item of config.items) {
      bySection.get(item.sectionId)?.push(item.title);
      const section = config.sections.find((candidate) => candidate.id === item.sectionId);
      expect(section).toBeDefined();
    }

    expect(config.items).toHaveLength(8);
    expect(bySection.get(config.sections[0]!.id)).toEqual([]);
    expect(bySection.get(config.sections[1]!.id)).toEqual(["ChatGPT", "Claude"]);
    expect(bySection.get(config.sections[5]!.id)).toEqual(["Zen Personal"]);
    expect(bySection.get(config.sections[6]!.id)).toEqual(["Flush DNS"]);
    expect(bySection.get(config.sections[2]!.id)).toEqual(["My Pull Requests"]);
    expect(bySection.get(config.sections[7]!.id)).toEqual(["Open App Folder", "Manage Folders", "Other Task"]);
    expect(config.items.some((item) => item.title === "ChatGPT copy")).toBe(false);
    expect(config.items.some((item) => item.title === "Ignored Duplicate")).toBe(false);
    expect(config.favorites).toHaveLength(4);
  });

  it("stores favorites as references, not duplicate items", () => {
    const config = buildDefaultConfig(catalog(), { now: new Date(NOW), makeId: sequentialIds() });
    const favoriteTitles = config.favorites.map((ref) => {
      const item = config.items.find((candidate) => candidate.type === ref.kind && itemTargetKey(candidate) === ref.key);
      return item?.title;
    });
    expect(favoriteTitles).toEqual(["ChatGPT", "Claude", "My Pull Requests", "Open App Folder"]);
  });

  it("uses script icons and section hints", () => {
    const config = buildDefaultConfig(catalog(), { now: new Date(NOW), makeId: sequentialIds() });
    const zen = config.items.find((item) => item.title === "Zen Personal");
    expect(zen).toMatchObject({ type: "script-command", icon: "emoji:🧭" });
    expect(config.items.find((item) => item.title === "Other Task")?.icon).toBe("emoji:🧭");
  });

  it("creates an empty but usable configuration when nothing is installed", () => {
    const config = buildDefaultConfig(emptyCatalog(), { now: new Date(NOW), makeId: sequentialIds() });
    expect(config.sections).toHaveLength(9);
    expect(config.items).toHaveLength(0);
    expect(config.favorites).toHaveLength(0);
    expect(config.createdAt).toBe(NOW);
    expect(config.updatedAt).toBe(NOW);
  });

  it("is deterministic with deterministic ids", () => {
    const first = buildDefaultConfig(catalog(), { now: new Date(NOW), makeId: sequentialIds() });
    const second = buildDefaultConfig(catalog(), { now: new Date(NOW), makeId: sequentialIds() });
    expect(first).toEqual(second);
    expect(first.items.every((item) => item.id.startsWith("item-"))).toBe(true);
  });
});
