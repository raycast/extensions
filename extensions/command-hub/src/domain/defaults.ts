import { newId } from "./ids";
import type { Catalog, DiscoveredApplication } from "./catalog";
import { applicationDraft, commandDraft, scriptDraft } from "./catalog";
import type { FavoriteRef, HubConfig, HubItem, HubSection, ItemDraft, ItemType } from "./types";
import { CONFIG_VERSION } from "./types";
import { normalizeOrder } from "./order";
import { favoriteRefKey } from "./favorites";

export interface DefaultSectionBlueprint {
  title: string;
  icon: string;
  aliases: string[];
}

export const DEFAULT_SECTION_BLUEPRINTS: readonly DefaultSectionBlueprint[] = [
  { title: "Applications", icon: "app", aliases: ["apps"] },
  { title: "AI Agents", icon: "sparkles", aliases: ["ai", "assistants"] },
  { title: "Development", icon: "code", aliases: ["dev", "coding"] },
  { title: "Data Analytics", icon: "chart", aliases: ["data", "analytics"] },
  { title: "Office & Research", icon: "document", aliases: ["office", "docs", "research"] },
  { title: "Browser", icon: "globe", aliases: ["web", "internet"] },
  { title: "System & Network", icon: "network", aliases: ["system", "network", "utilities"] },
  { title: "Productivity", icon: "rocket", aliases: ["work", "tools"] },
  { title: "Communication", icon: "message", aliases: ["chat", "messaging"] },
];

interface AppSeed {
  section: string;
  names: string[];
  favorite?: boolean;
}

const APP_SEEDS: readonly AppSeed[] = [
  { section: "AI Agents", names: ["ChatGPT", "Claude", "OpenCode"], favorite: true },
  { section: "Development", names: ["Visual Studio Code", "Warp", "OrbStack", "Insomnia"] },
  { section: "Data Analytics", names: ["DBeaver", "Microsoft Excel"] },
  { section: "Office & Research", names: ["Microsoft Word", "Microsoft PowerPoint", "draw.io"] },
  { section: "Browser", names: ["Zen"] },
  { section: "Communication", names: ["Telegram", "WhatsApp", "Discord"] },
];

interface CommandSeed {
  section: string;
  extension: string;
  command: string;
  favorite?: boolean;
}

const COMMAND_SEEDS: readonly CommandSeed[] = [
  { section: "Development", extension: "github", command: "my-pull-requests", favorite: true },
  { section: "Productivity", extension: "app-folders", command: "open-app-folder", favorite: true },
  { section: "Development", extension: "visual-studio-code", command: "index" },
  { section: "Development", extension: "git-repos", command: "list" },
  { section: "Development", extension: "ssh-manager", command: "show" },
  { section: "Development", extension: "brew", command: "installed" },
  { section: "Productivity", extension: "installed-extensions", command: "index" },
  { section: "Productivity", extension: "app-folders", command: "manage-folders" },
  { section: "Productivity", extension: "color-picker", command: "pick-color" },
  { section: "Productivity", extension: "video-downloader", command: "index" },
  { section: "Productivity", extension: "toolbox", command: "index" },
  { section: "System & Network", extension: "flush-dns", command: "index" },
  { section: "System & Network", extension: "kill-process", command: "index" },
  { section: "System & Network", extension: "speedtest", command: "index" },
  { section: "System & Network", extension: "single-disk-eject", command: "index" },
  { section: "System & Network", extension: "clean-keyboard", command: "clean-keyboard" },
  { section: "Browser", extension: "zen-browser", command: "new-tab" },
];

const SCRIPT_SECTION_HINTS: Record<string, string> = {
  zen: "Browser",
};

export interface DefaultConfigOptions {
  now?: Date;
  makeId?: (prefix: "section" | "item") => string;
}

function nowIso(options: DefaultConfigOptions): string {
  return (options.now ?? new Date()).toISOString();
}

function makeId(options: DefaultConfigOptions, prefix: "section" | "item"): string {
  return options.makeId ? options.makeId(prefix) : newId(prefix);
}

function matchesAppName(app: DiscoveredApplication, name: string): boolean {
  const target = name.toLocaleLowerCase();
  return (
    app.name.toLocaleLowerCase() === target ||
    (app.localizedName ? app.localizedName.toLocaleLowerCase() === target : false)
  );
}

function dedupeApplications(applications: readonly DiscoveredApplication[]): DiscoveredApplication[] {
  const seen = new Set<string>();
  const result: DiscoveredApplication[] = [];
  for (const app of applications) {
    const key = app.bundleId ? `bundle:${app.bundleId.toLocaleLowerCase()}` : `path:${app.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(app);
  }
  return result;
}

function pushItem(items: HubItem[], draft: ItemDraft, options: DefaultConfigOptions): void {
  items.push({
    ...draft,
    id: makeId(options, "item"),
    order: items.filter((item) => item.sectionId === draft.sectionId).length,
    createdAt: nowIso(options),
    updatedAt: nowIso(options),
  } as HubItem);
}

function addFavoriteRef(refs: FavoriteRef[], seen: Set<string>, kind: ItemType, key: string): void {
  if (!key) return;
  const refKey = favoriteRefKey({ kind, key });
  if (seen.has(refKey)) return;
  seen.add(refKey);
  refs.push({ kind, key });
}

/**
 * Builds the editable starter configuration. It only references items that the
 * read-only catalog actually found; missing apps/commands are simply skipped.
 * Favorites are stored as references to targets, so an item can stay in its
 * section and also appear in the Favorites view.
 */
export function buildDefaultConfig(catalog: Catalog, options: DefaultConfigOptions = {}): HubConfig {
  const timestamp = nowIso(options);
  const sections: HubSection[] = DEFAULT_SECTION_BLUEPRINTS.map((blueprint, index) => ({
    id: makeId(options, "section"),
    title: blueprint.title,
    icon: blueprint.icon,
    aliases: [...blueprint.aliases],
    order: index,
  }));
  const sectionByTitle = new Map(sections.map((section) => [section.title.toLocaleLowerCase(), section]));
  const items: HubItem[] = [];
  const favorites: FavoriteRef[] = [];
  const seenFavoriteKeys = new Set<string>();
  const usedAppKeys = new Set<string>();
  const usedCommandKeys = new Set<string>();
  const usedScriptKeys = new Set<string>();

  const sectionFor = (title: string): HubSection => {
    const section = sectionByTitle.get(title.toLocaleLowerCase());
    if (!section) throw new Error(`Unknown default section: ${title}`);
    return section;
  };

  const applications = dedupeApplications(catalog.applications);
  const appKey = (app: DiscoveredApplication) =>
    app.bundleId ? `bundle:${app.bundleId.toLocaleLowerCase()}` : `path:${app.path}`;

  for (const seed of APP_SEEDS) {
    const section = sectionFor(seed.section);
    for (const name of seed.names) {
      const app = applications.find((candidate) => matchesAppName(candidate, name));
      if (!app) continue;
      const key = appKey(app);
      if (usedAppKeys.has(key)) continue;
      usedAppKeys.add(key);
      pushItem(items, applicationDraft(app, section.id), options);
      if (seed.favorite) addFavoriteRef(favorites, seenFavoriteKeys, "application", key);
    }
  }

  for (const seed of COMMAND_SEEDS) {
    const command = catalog.commands.find(
      (candidate) =>
        candidate.extensionName.toLocaleLowerCase() === seed.extension.toLocaleLowerCase() &&
        candidate.commandName.toLocaleLowerCase() === seed.command.toLocaleLowerCase(),
    );
    if (!command) continue;
    const key = command.id;
    if (usedCommandKeys.has(key)) continue;
    usedCommandKeys.add(key);
    pushItem(items, commandDraft(command, sectionFor(seed.section).id), options);
    if (seed.favorite) addFavoriteRef(favorites, seenFavoriteKeys, "raycast-command", key.toLocaleLowerCase());
  }

  const productivitySection = sectionFor("Productivity");
  for (const script of [...catalog.scripts].sort((a, b) => a.title.localeCompare(b.title))) {
    if (script.duplicateSlug) continue;
    const hint = script.packageName ? SCRIPT_SECTION_HINTS[script.packageName.toLocaleLowerCase()] : undefined;
    const section = hint ? sectionFor(hint) : productivitySection;
    const scriptKey = `path:${script.path}`;
    if (usedScriptKeys.has(scriptKey)) continue;
    usedScriptKeys.add(scriptKey);
    pushItem(items, scriptDraft(script, section.id), options);
  }

  const normalized = normalizeOrder(sections, items);
  return {
    version: CONFIG_VERSION,
    sections: normalized.sections,
    items: normalized.items,
    favorites,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}
