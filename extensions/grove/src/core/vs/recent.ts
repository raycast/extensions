import * as fs from "node:fs";
import * as path from "node:path";
import { pathKey } from "../paths";

/** A solution from Visual Studio's "recent" list (Windows only). */
export interface VsRecentItem {
  path: string;
  /** Milliseconds since the epoch; 0 when unknown. */
  lastAccessedMs: number;
  isFavorite: boolean;
}

const SETTINGS_FILE = "ApplicationPrivateSettings.xml";
const INSTANCE_FOLDER = /^\d+\.\d+_[0-9a-fA-F]+$/;

export function defaultVsSettingsRoot(env: NodeJS.ProcessEnv = process.env): string {
  return path.win32.join(env.LOCALAPPDATA ?? "", "Microsoft", "VisualStudio");
}

/**
 * Reads the recent solutions of every Visual Studio instance (`<version>_<id>` folders),
 * keeps the latest access per path, drops files that no longer exist, newest first.
 */
export function readVsRecent(settingsRoot = defaultVsSettingsRoot()): VsRecentItem[] {
  let folders: string[];
  try {
    folders = fs
      .readdirSync(settingsRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && INSTANCE_FOLDER.test(d.name))
      .map((d) => path.join(settingsRoot, d.name));
  } catch {
    return [];
  }

  const byPath = new Map<string, VsRecentItem>();
  for (const folder of folders) {
    let xml: string;
    try {
      // Visual Studio keeps this file open; Node opens files with full sharing on Windows.
      xml = fs.readFileSync(path.join(folder, SETTINGS_FILE), "utf8");
    } catch {
      continue;
    }
    for (const item of parseVsRecent(xml)) {
      const key = pathKey(item.path);
      const existing = byPath.get(key);
      if (!existing || existing.lastAccessedMs < item.lastAccessedMs) {
        byPath.set(key, item);
      }
    }
  }
  return [...byPath.values()].filter((i) => fs.existsSync(i.path)).sort((a, b) => b.lastAccessedMs - a.lastAccessedMs);
}

interface CodeContainer {
  Key?: string;
  Value?: {
    LocalProperties?: { FullPath?: string; Type?: number };
    LastAccessed?: string;
    IsFavorite?: boolean;
  };
}

/** Local solution files (.sln/.slnx) from the `CodeContainers.Offline` collection of the settings XML. */
export function parseVsRecent(xml: string): VsRecentItem[] {
  const json = findCollectionValue(xml);
  if (json === null) {
    return [];
  }
  let containers: unknown;
  try {
    containers = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(containers)) {
    return [];
  }

  const items: VsRecentItem[] = [];
  for (const container of containers as CodeContainer[]) {
    const local = container?.Value?.LocalProperties;
    const raw = local?.FullPath ?? container?.Key;
    if (local?.Type !== 0 || typeof raw !== "string" || !/\.slnx?$/i.test(raw) || !path.win32.isAbsolute(raw)) {
      continue;
    }
    const lastAccessed = Date.parse(container.Value?.LastAccessed ?? "");
    items.push({
      path: path.win32.normalize(raw),
      lastAccessedMs: Number.isNaN(lastAccessed) ? 0 : lastAccessed,
      isFavorite: container.Value?.IsFavorite === true,
    });
  }
  return items;
}

/** The text of `<value name="value">` inside `<collection name="CodeContainers.Offline">`, unescaped. */
function findCollectionValue(xml: string): string | null {
  const collection = /<collection\b[^>]*\bname="CodeContainers\.Offline"[^>]*>([\s\S]*?)<\/collection>/.exec(xml);
  if (!collection) {
    return null;
  }
  const value = /<value\b[^>]*\bname="value"[^>]*>([\s\S]*?)<\/value>/.exec(collection[1]);
  return value ? unescapeXml(value[1]) : null;
}

function unescapeXml(text: string): string {
  const cdata = /^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/.exec(text);
  if (cdata) {
    return cdata[1];
  }
  return text.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (_, entity: string) => {
    switch (entity) {
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "amp":
        return "&";
      case "quot":
        return '"';
      case "apos":
        return "'";
      default:
        return String.fromCodePoint(
          entity[1] === "x" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10),
        );
    }
  });
}
