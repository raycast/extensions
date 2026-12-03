import type { HubConfig, HubItem, HubSection } from "../src/domain/types";
import { CONFIG_VERSION } from "../src/domain/types";

export const NOW = "2026-01-02T03:04:05.000Z";

type UrlItem = Extract<HubItem, { type: "url" }>;
type ApplicationItem = Extract<HubItem, { type: "application" }>;

export function makeSection(overrides: Partial<HubSection> = {}): HubSection {
  return {
    id: "section-a",
    title: "Section A",
    icon: "folder",
    aliases: [],
    order: 0,
    ...overrides,
  };
}

export function makeUrlItem(overrides: Partial<UrlItem> = {}): UrlItem {
  return {
    id: "item-a",
    title: "Example",
    type: "url",
    sectionId: "section-a",
    icon: "",
    description: "",
    keywords: [],
    aliases: [],
    order: 0,
    createdAt: NOW,
    updatedAt: NOW,
    target: { url: "https://example.com" },
    ...overrides,
  };
}

export function makeApplicationItem(overrides: Partial<ApplicationItem> = {}): ApplicationItem {
  return {
    id: "app-a",
    title: "Test App",
    type: "application",
    sectionId: "section-a",
    icon: "",
    description: "",
    keywords: [],
    aliases: [],
    order: 0,
    createdAt: NOW,
    updatedAt: NOW,
    target: { path: "/Applications/Test App.app", bundleId: "com.example.test" },
    ...overrides,
  };
}

export function makeConfig(sections: HubSection[], items: HubItem[]): HubConfig {
  return {
    version: CONFIG_VERSION,
    sections,
    items,
    favorites: [],
    createdAt: NOW,
    updatedAt: NOW,
  };
}

export function sequentialIds(): (prefix: "section" | "item") => string {
  const counters = { section: 0, item: 0 };
  return (prefix) => {
    counters[prefix] += 1;
    return `${prefix}-${counters[prefix]}`;
  };
}
