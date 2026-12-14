import { promises as fs } from "fs";
import path from "path";

export interface ObsidianGlobalFilter {
  marker: string;
  hide: boolean;
}

function parseSettings(json: string): ObsidianGlobalFilter | undefined {
  const settings: unknown = JSON.parse(json);
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new Error("Expected a settings object.");
  }
  const { globalFilter = "", removeGlobalFilter = false } = settings as Record<string, unknown>;
  if (typeof globalFilter !== "string" || typeof removeGlobalFilter !== "boolean") {
    throw new Error("Invalid Global Filter setting types.");
  }
  return globalFilter ? { marker: globalFilter, hide: removeGlobalFilter } : undefined;
}

function ignoreMissingSettings(error: NodeJS.ErrnoException, file: string): undefined {
  if (error.code === "ENOENT") return;
  throw new Error(
    `Couldn't read Obsidian Tasks settings at "${file}". Check that Raycast has read access, then try again.`
  );
}

/** Looks up settings in the nearest vault. Rejects unreadable or malformed settings. */
export async function loadObsidianGlobalFilter(rootPath: string): Promise<ObsidianGlobalFilter | undefined> {
  let folder = await fs.realpath(rootPath);
  while (true) {
    const config = path.join(folder, ".obsidian");
    const stat = await fs.stat(config).catch((error) => ignoreMissingSettings(error, config));
    // Stop at the nearest vault. Use its saved settings even if the Tasks plugin is disabled.
    if (stat?.isDirectory()) {
      const file = path.join(config, "plugins", "obsidian-tasks-plugin", "data.json");
      const json = await fs.readFile(file, "utf8").catch((error) => ignoreMissingSettings(error, file));
      if (json === undefined) return;
      try {
        return parseSettings(json);
      } catch {
        throw new Error(
          `Invalid Obsidian Tasks settings at "${file}". Repair the Tasks settings in Obsidian, then try again.`
        );
      }
    }
    const parent = path.dirname(folder);
    if (parent === folder) return;
    folder = parent;
  }
}

export function matchesGlobalFilter(body: string, filter?: ObsidianGlobalFilter): boolean {
  return !filter || body.includes(filter.marker);
}

export function withGlobalFilter(body: string, filter?: ObsidianGlobalFilter): string {
  return filter && !matchesGlobalFilter(body, filter) ? `${filter.marker} ${body}` : body;
}

export function hideGlobalFilter(title: string, filter?: ObsidianGlobalFilter): string {
  if (!filter?.hide) return title;
  const literal = filter.marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return title.replace(new RegExp(`(^|\\s)${literal}(?=\\s|$)`, "gu"), "").trim();
}
