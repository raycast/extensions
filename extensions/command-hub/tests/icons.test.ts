import { describe, expect, it } from "vitest";
import { ICON_OPTIONS, catalogEntryIcon, resolveItemIcon, sectionIcon } from "../src/ui/icons";
import type { Catalog, DiscoveredApplication, DiscoveredRaycastCommand } from "../src/domain/catalog";
import type { HubItem } from "../src/domain/types";

const NOW = "2026-12-03T09:00:00.000Z";
const EXISTING_PATH = __filename;

function catalogWithCommand(existingIconPath: string): Catalog {
  return {
    applications: [],
    commands: [
      {
        id: "acme/ext/open",
        ownerOrAuthor: "acme",
        extensionName: "ext",
        extensionTitle: "Ext",
        commandName: "open",
        commandTitle: "Open",
        description: "Open",
        extensionDescription: "",
        categories: [],
        iconPath: existingIconPath,
        manifestPath: "/extensions/ext/package.json",
      } satisfies DiscoveredRaycastCommand,
    ],
    scripts: [],
    warnings: [],
    scannedAt: NOW,
  };
}

function commandItem(overrides: Partial<HubItem> = {}): HubItem {
  return {
    id: "item-1",
    title: "Open",
    type: "raycast-command",
    sectionId: "section-a",
    icon: "",
    description: "",
    keywords: [],
    aliases: [],
    order: 0,
    createdAt: NOW,
    updatedAt: NOW,
    target: { ownerOrAuthor: "acme", extensionName: "ext", commandName: "open", extensionTitle: "Ext", commandTitle: "Open" },
    ...overrides,
  } as HubItem;
}

describe("section icon resolution", () => {
  it("maps every vocabulary key to its option icon", () => {
    for (const option of ICON_OPTIONS) {
      expect(sectionIcon(option.key)).toBe(option.icon);
    }
  });

  it("falls back to the folder icon for unknown or empty keys", () => {
    expect(sectionIcon("unknown")).toBe(sectionIcon(""));
    expect(sectionIcon("unknown")).toBe(sectionIcon("folder"));
  });
});

describe("item icon resolution", () => {
  it("resolves a real installed extension icon as an image source, not a file icon", () => {
    const catalog = catalogWithCommand(EXISTING_PATH);
    const resolved = resolveItemIcon(commandItem(), catalog);
    expect(resolved).toEqual({ source: EXISTING_PATH });
    expect((resolved as { fileIcon?: unknown }).fileIcon).toBeUndefined();
  });

  it("falls back to CommandSymbol when the command is not in the catalog", () => {
    const catalog: Catalog = { applications: [], commands: [], scripts: [], warnings: [], scannedAt: NOW };
    expect(resolveItemIcon(commandItem(), catalog)).toBe(sectionIcon("command"));
  });

  it("uses a file icon for application bundles that exist on disk", () => {
    const catalog: Catalog = { applications: [], commands: [], scripts: [], warnings: [], scannedAt: NOW };
    const item = commandItem({ type: "application", target: { path: EXISTING_PATH, bundleId: "com.example.app" } }) as HubItem;
    const resolved = resolveItemIcon(item, catalog);
    expect(resolved).toEqual({ fileIcon: EXISTING_PATH });
    expect((resolved as { source?: unknown }).source).toBeUndefined();
  });

  it("renders catalog command entries as image sources instead of file icons", () => {
    const catalog = catalogWithCommand(EXISTING_PATH);
    const command = catalog.commands.find((c) => c.id === "acme/ext/open");
    expect(command).toBeDefined();
    if (!command) return;
    const resolved = catalogEntryIcon(command);
    expect(resolved).toEqual({ source: EXISTING_PATH });
    expect((resolved as { fileIcon?: unknown }).fileIcon).toBeUndefined();
  });

  it("renders catalog application entries as file icons", () => {
    const application: DiscoveredApplication = { name: "App", path: EXISTING_PATH, bundleId: "com.example.app" };
    const resolved = catalogEntryIcon(application);
    expect(resolved).toEqual({ fileIcon: EXISTING_PATH });
    expect((resolved as { source?: unknown }).source).toBeUndefined();
  });
});
