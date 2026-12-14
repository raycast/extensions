import { promises as fs } from "fs";
import path from "path";

export interface ObsidianGlobalFilter {
  marker: string;
  hide: boolean;
}

function ignoreMissingSettings(error: NodeJS.ErrnoException, file: string): undefined {
  if (error.code === "ENOENT") return;
  throw new Error(
    `Couldn't read Obsidian Tasks settings at "${file}". Check that Raycast has read access, then try again.`
  );
}

/** Looks up settings in the nearest vault. Rejects unreadable or malformed settings. */
export async function loadObsidianGlobalFilter(rootPath: string): Promise<ObsidianGlobalFilter | undefined> {
  for (let folder = await fs.realpath(rootPath); ; folder = path.dirname(folder)) {
    const config = path.join(folder, ".obsidian");
    const stat = await fs.stat(config).catch((error) => ignoreMissingSettings(error, config));
    if (stat?.isDirectory()) {
      // Do not inherit settings from a parent of the nearest vault.
      const file = path.join(config, "plugins", "obsidian-tasks-plugin", "data.json");
      const json = await fs.readFile(file, "utf8").catch((error) => ignoreMissingSettings(error, file));
      if (json === undefined) return;
      try {
        const settings: unknown = JSON.parse(json);
        if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error();
        const { globalFilter = "", removeGlobalFilter = false } = settings as Record<string, unknown>;
        if (typeof globalFilter !== "string" || typeof removeGlobalFilter !== "boolean") throw new Error();
        return globalFilter ? { marker: globalFilter, hide: removeGlobalFilter } : undefined;
      } catch {
        throw new Error(
          `Invalid Obsidian Tasks settings at "${file}". Repair the Tasks settings in Obsidian, then try again.`
        );
      }
    }
    if (folder === path.dirname(folder)) return;
  }
}

export function withGlobalFilter(body: string, filter?: ObsidianGlobalFilter): string {
  return filter && !body.includes(filter.marker) ? `${filter.marker} ${body}` : body;
}

export function hideGlobalFilter(title: string, filter?: ObsidianGlobalFilter): string {
  if (!filter?.hide) return title;
  const literal = filter.marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return title.replace(new RegExp(`(^|\\s)${literal}(?=\\s|$)`, "gu"), "").trim();
}
