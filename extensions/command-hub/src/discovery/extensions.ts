import { existsSync } from "node:fs";
import { readFile, readdir, realpath, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { DiscoveredRaycastCommand } from "../domain/catalog";
import { isPathInside } from "../utils/paths";
import { collapseWhitespace, isRecord, truncate } from "../utils/strings";

const MAX_MANIFEST_BYTES = 512 * 1024;
const MAX_EXTENSION_FOLDERS = 500;
const MAX_COMMANDS = 500;
const MAX_WARNINGS = 50;

export interface ExtensionDiscoveryOptions {
  excludeExtensionNames?: readonly string[];
}

export interface ExtensionDiscoveryResult {
  commands: DiscoveredRaycastCommand[];
  warnings: string[];
}

interface ManifestParseOptions {
  directory: string;
  manifestPath: string;
  iconExists?: (path: string) => boolean;
}

function authorName(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (isRecord(value) && typeof value["name"] === "string" && value["name"].trim()) {
    return value["name"].trim();
  }
  return undefined;
}

function safeSegment(value: unknown, maxLength: number, pattern?: RegExp): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = collapseWhitespace(value);
  if (!trimmed || trimmed.length > maxLength) return undefined;
  if (pattern && !pattern.test(trimmed)) return undefined;
  return trimmed;
}

function resolveManifestIcon(
  directory: string,
  iconValue: unknown,
  exists: (path: string) => boolean,
): string | undefined {
  if (typeof iconValue !== "string" || !iconValue.trim()) return undefined;
  const trimmed = iconValue.trim();
  const hasParentSegment = trimmed.split("/").includes("..");
  const candidates = [resolve(directory, trimmed)];
  if (!hasParentSegment) candidates.push(resolve(directory, "assets", trimmed));
  for (const candidate of candidates) {
    if (isPathInside(directory, candidate) && exists(candidate)) return candidate;
  }
  return undefined;
}

export function parseExtensionManifest(
  raw: string,
  options: ManifestParseOptions,
): { commands: DiscoveredRaycastCommand[]; extensionName?: string; warnings: string[] } {
  const warnings: string[] = [];
  let manifest: unknown;
  try {
    manifest = JSON.parse(raw);
  } catch {
    return { commands: [], warnings: [`Invalid JSON in ${options.manifestPath}.`] };
  }
  if (!isRecord(manifest)) {
    return { commands: [], warnings: [`Manifest ${options.manifestPath} is not an object.`] };
  }

  const extensionName = safeSegment(manifest["name"], 100, /^[a-z0-9][a-z0-9-]*$/);
  if (!extensionName) {
    return { commands: [], warnings: [`Manifest ${options.manifestPath} has no valid name.`] };
  }
  const platforms = Array.isArray(manifest["platforms"])
    ? manifest["platforms"].filter((platform): platform is string => typeof platform === "string")
    : undefined;
  if (platforms && platforms.length > 0 && !platforms.some((platform) => platform.toLocaleLowerCase() === "macos")) {
    return { commands: [], extensionName, warnings: [] };
  }

  const ownerOrAuthor = authorName(manifest["owner"]) ?? authorName(manifest["author"]);
  if (!ownerOrAuthor) {
    return { commands: [], extensionName, warnings: [`Extension ${extensionName} has no owner or author.`] };
  }

  const extensionTitle = safeSegment(manifest["title"], 200) ?? extensionName;
  const extensionDescription =
    typeof manifest["description"] === "string" ? collapseWhitespace(manifest["description"]) : "";
  const categories = Array.isArray(manifest["categories"])
    ? manifest["categories"]
        .filter((category): category is string => typeof category === "string")
        .map((category) => collapseWhitespace(category))
        .filter(Boolean)
        .slice(0, 20)
    : [];
  const iconPath = resolveManifestIcon(options.directory, manifest["icon"], options.iconExists ?? existsSync);

  const rawCommands = manifest["commands"];
  if (!Array.isArray(rawCommands)) {
    return {
      commands: [],
      extensionName,
      warnings: [`Extension ${extensionName} has no commands array.`],
    };
  }

  const commands: DiscoveredRaycastCommand[] = [];
  const seenCommands = new Set<string>();
  rawCommands.slice(0, MAX_COMMANDS).forEach((entry, index) => {
    if (!isRecord(entry)) {
      warnings.push(`Command ${index + 1} in ${extensionName} is invalid and was skipped.`);
      return;
    }
    const commandName = safeSegment(entry["name"], 100, /^[a-z0-9][a-z0-9-]*$/);
    const commandTitle = safeSegment(entry["title"], 200);
    if (!commandName || !commandTitle) {
      warnings.push(`Command ${index + 1} in ${extensionName} has no valid name or title and was skipped.`);
      return;
    }
    if (seenCommands.has(commandName)) {
      warnings.push(`Duplicate command ${commandName} in ${extensionName} was skipped.`);
      return;
    }
    seenCommands.add(commandName);
    const description = typeof entry["description"] === "string" ? collapseWhitespace(entry["description"]) : "";
    const commandIconPath =
      resolveManifestIcon(options.directory, entry["icon"], options.iconExists ?? existsSync) ?? iconPath;
    commands.push({
      id: `${ownerOrAuthor}/${extensionName}/${commandName}`,
      ownerOrAuthor,
      extensionName,
      extensionTitle,
      commandName,
      commandTitle,
      description: truncate(description, 500) || `${extensionTitle}: ${commandTitle}`,
      extensionDescription: truncate(extensionDescription, 500),
      categories,
      iconPath: commandIconPath,
      manifestPath: options.manifestPath,
    });
  });

  return { commands, extensionName, warnings };
}

function normalizeExclusions(values: readonly string[] | undefined): Set<string> {
  return new Set((values ?? []).map((value) => value.toLocaleLowerCase()));
}

/**
 * Read-only adapter for installed extension manifests. It never reads Raycast's
 * internal databases, settings, clipboard, tokens or extension bundles.
 */
export async function discoverExtensions(
  root: string,
  options: ExtensionDiscoveryOptions = {},
): Promise<ExtensionDiscoveryResult> {
  const warnings: string[] = [];
  const excluded = normalizeExclusions(options.excludeExtensionNames);

  let realRoot: string;
  try {
    realRoot = await realpath(root);
  } catch {
    return { commands: [], warnings: [] };
  }

  let entries;
  try {
    entries = await readdir(realRoot, { withFileTypes: true });
  } catch {
    return { commands: [], warnings: [] };
  }

  const commands: DiscoveredRaycastCommand[] = [];
  const seenIds = new Set<string>();
  const directories = entries
    .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, MAX_EXTENSION_FOLDERS);

  for (const entry of directories) {
    const entryPath = join(realRoot, entry.name);
    let realEntry: string;
    try {
      realEntry = await realpath(entryPath);
    } catch {
      continue;
    }
    if (realEntry === realRoot || !isPathInside(realRoot, realEntry)) continue;

    const manifestPath = join(realEntry, "package.json");
    let realManifest: string;
    try {
      realManifest = await realpath(manifestPath);
    } catch {
      continue;
    }
    if (!isPathInside(realEntry, realManifest)) continue;

    try {
      const manifestStat = await stat(realManifest);
      if (!manifestStat.isFile() || manifestStat.size > MAX_MANIFEST_BYTES) {
        warnings.push(`Skipped oversized or invalid manifest ${manifestPath}.`);
        continue;
      }
      const raw = await readFile(realManifest, "utf8");
      const parsed = parseExtensionManifest(raw, {
        directory: realEntry,
        manifestPath: realManifest,
      });
      if (parsed.extensionName && excluded.has(parsed.extensionName.toLocaleLowerCase())) continue;
      warnings.push(...parsed.warnings);
      for (const command of parsed.commands) {
        if (seenIds.has(command.id)) continue;
        seenIds.add(command.id);
        commands.push(command);
      }
    } catch {
      warnings.push(`Could not read extension manifest ${manifestPath}.`);
    }
  }

  commands.sort(
    (a, b) => a.extensionTitle.localeCompare(b.extensionTitle) || a.commandTitle.localeCompare(b.commandTitle),
  );
  return { commands, warnings: warnings.slice(0, MAX_WARNINGS) };
}
