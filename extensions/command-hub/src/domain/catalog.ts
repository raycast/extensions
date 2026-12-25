import type { HubConfig, HubItem, ItemDraft, ItemType } from "./types";

export interface DiscoveredApplication {
  name: string;
  path: string;
  bundleId?: string;
  localizedName?: string;
}

export interface DiscoveredRaycastCommand {
  /** Stable key: owner/extension/command. */
  id: string;
  ownerOrAuthor: string;
  extensionName: string;
  extensionTitle: string;
  commandName: string;
  commandTitle: string;
  description: string;
  extensionDescription: string;
  categories: string[];
  iconPath?: string;
  manifestPath: string;
}

export interface DiscoveredScriptCommand {
  /** Stable key: absolute script path. */
  id: string;
  path: string;
  title: string;
  description: string;
  packageName?: string;
  icon?: string;
  mode: string;
  commandSlug: string;
  duplicateSlug: boolean;
}

export interface Catalog {
  applications: DiscoveredApplication[];
  commands: DiscoveredRaycastCommand[];
  scripts: DiscoveredScriptCommand[];
  warnings: string[];
  scannedAt: string;
}

export function emptyCatalog(): Catalog {
  return {
    applications: [],
    commands: [],
    scripts: [],
    warnings: [],
    scannedAt: new Date(0).toISOString(),
  };
}

export function findCommand(
  catalog: Catalog,
  ownerOrAuthor: string,
  extensionName: string,
  commandName: string,
): DiscoveredRaycastCommand | undefined {
  return catalog.commands.find(
    (command) =>
      command.ownerOrAuthor.toLocaleLowerCase() === ownerOrAuthor.toLocaleLowerCase() &&
      command.extensionName.toLocaleLowerCase() === extensionName.toLocaleLowerCase() &&
      command.commandName.toLocaleLowerCase() === commandName.toLocaleLowerCase(),
  );
}

export function findApplication(catalog: Catalog, bundleIdOrPath: string): DiscoveredApplication | undefined {
  const bundleId = bundleIdOrPath.toLocaleLowerCase();
  return catalog.applications.find(
    (app) => app.bundleId?.toLocaleLowerCase() === bundleId || app.path === bundleIdOrPath,
  );
}

/** Stable, id-independent keys used by favorites and duplicate detection. */
export function applicationTargetKey(app: DiscoveredApplication): string {
  return app.bundleId ? `bundle:${app.bundleId.toLocaleLowerCase()}` : `path:${app.path}`;
}

export function commandTargetKey(command: DiscoveredRaycastCommand): string {
  return command.id.toLocaleLowerCase();
}

export function scriptTargetKey(script: DiscoveredScriptCommand): string {
  return `path:${script.path}`;
}

export function itemTargetKey(item: HubItem): string {
  switch (item.type) {
    case "application":
      return item.target.bundleId ? `bundle:${item.target.bundleId.toLocaleLowerCase()}` : `path:${item.target.path}`;
    case "raycast-command":
      if (item.target.ownerOrAuthor && item.target.extensionName && item.target.commandName) {
        return `${item.target.ownerOrAuthor.toLocaleLowerCase()}/${item.target.extensionName.toLocaleLowerCase()}/${item.target.commandName.toLocaleLowerCase()}`;
      }
      return `deeplink:${item.target.deeplink?.trim() ?? ""}`;
    case "script-command":
      return `path:${item.target.path}`;
    case "url":
      return `url:${item.target.url}`;
    case "file":
      return `path:${item.target.path}`;
    default:
      return "";
  }
}

export function catalogEntryTargetKey(
  kind: ItemType,
  entry: DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand,
): string {
  switch (kind) {
    case "application":
      return applicationTargetKey(entry as DiscoveredApplication);
    case "raycast-command":
      return commandTargetKey(entry as DiscoveredRaycastCommand);
    case "script-command":
      return scriptTargetKey(entry as DiscoveredScriptCommand);
    case "url":
    case "file":
      return `path:${(entry as DiscoveredApplication).path}`;
    default:
      return "";
  }
}

export function catalogEntriesForKind(
  catalog: Catalog,
  kind: ItemType,
): (DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand)[] {
  switch (kind) {
    case "application":
      return catalog.applications;
    case "raycast-command":
      return catalog.commands;
    case "script-command":
      return catalog.scripts;
    case "url":
    case "file":
      return [];
    default:
      return [];
  }
}

export function applicationDraft(app: DiscoveredApplication, sectionId: string): ItemDraft {
  return {
    type: "application",
    title: app.name,
    sectionId,
    icon: "",
    description: "",
    keywords: [],
    aliases: [],
    target: { path: app.path, bundleId: app.bundleId },
  };
}

export function commandDraft(command: DiscoveredRaycastCommand, sectionId: string): ItemDraft {
  return {
    type: "raycast-command",
    title: command.commandTitle,
    sectionId,
    icon: "",
    description: command.description,
    keywords: [command.extensionTitle, ...command.categories],
    aliases: [],
    target: {
      ownerOrAuthor: command.ownerOrAuthor,
      extensionName: command.extensionName,
      commandName: command.commandName,
      extensionTitle: command.extensionTitle,
      commandTitle: command.commandTitle,
    },
  };
}

export function scriptDraft(script: DiscoveredScriptCommand, sectionId: string): ItemDraft {
  return {
    type: "script-command",
    title: script.title,
    sectionId,
    icon: scriptIcon(script.icon),
    description: script.description,
    keywords: script.packageName ? [script.packageName] : [],
    aliases: [],
    target: {
      path: script.path,
      commandSlug: script.commandSlug,
      packageName: script.packageName,
    },
  };
}

function scriptIcon(value: string | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes("/")) return "";
  return /\p{Extended_Pictographic}/u.test(trimmed) ? `emoji:${trimmed}` : "";
}

export function referencedTargetKeys(config: HubConfig): Set<string> {
  const keys = new Set<string>();
  for (const item of config.items) keys.add(`${item.type}|${itemTargetKey(item)}`);
  for (const favorite of config.favorites) keys.add(`${favorite.kind}|${favorite.key}`);
  return keys;
}

export function uncategorizedCatalogKeys(catalog: Catalog, config: HubConfig): Set<string> {
  const referenced = referencedTargetKeys(config);
  const missing = new Set<string>();
  for (const app of catalog.applications) missing.add(`application|${applicationTargetKey(app)}`);
  for (const command of catalog.commands) missing.add(`raycast-command|${commandTargetKey(command)}`);
  for (const script of catalog.scripts) missing.add(`script-command|${scriptTargetKey(script)}`);
  return referencedTargetKeys(config).size === 0 &&
    catalog.applications.length === 0 &&
    catalog.commands.length === 0 &&
    catalog.scripts.length === 0
    ? new Set()
    : new Set([...missing].filter((key) => !referenced.has(key)));
}
