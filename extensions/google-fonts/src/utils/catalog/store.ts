import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { environment } from "@raycast/api";
import type { Catalog } from "../../types/catalog";
import { CACHE_SCHEMA } from "../cacheSchema";
import { getLogger } from "../logger";

const log = getLogger("Catalog");

/** Refetch in the background once the cached catalog is older than this. */
export const CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const catalogPath = () => join(environment.supportPath, `catalog-${CACHE_SCHEMA}.json`);

/** The cached catalog, or undefined when there is none or it cannot be read. Shared by every command and tool. */
export function readCatalog(): Catalog | undefined {
  try {
    const catalog = JSON.parse(readFileSync(catalogPath(), "utf8")) as Catalog;
    return Array.isArray(catalog.families) && catalog.families.length > 0 ? catalog : undefined;
  } catch (error) {
    // ENOENT is the normal first launch; anything else is a corrupt or unreadable cache.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") log.warn("Cached catalog is unreadable; refetching", error);
    return undefined;
  }
}

/** Write atomically, then remove catalogs written under an older schema. */
export function writeCatalog(catalog: Catalog): void {
  mkdirSync(environment.supportPath, { recursive: true });
  const target = catalogPath();
  const temp = `${target}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(catalog));
  renameSync(temp, target);
  for (const name of readdirSync(environment.supportPath)) {
    // Committed catalogs only: another process's in-progress `.tmp` must survive until it renames.
    if (/^catalog-[0-9a-f]+\.json$/.test(name) && join(environment.supportPath, name) !== target) {
      rmSync(join(environment.supportPath, name), { force: true });
    }
  }
}

export function isStale(catalog: Catalog): boolean {
  return Date.now() - catalog.fetchedAt > CATALOG_MAX_AGE_MS;
}

export type CatalogDiff = { added: string[]; removed: string[] };

/** Newest additions first, so a toast can name the ones worth seeing. */
export function diffCatalogs(previous: Catalog, next: Catalog): CatalogDiff {
  const before = new Set(previous.families.map((f) => f.family));
  const after = new Set(next.families.map((f) => f.family));
  const added = next.families
    .filter((f) => !before.has(f.family))
    .sort((a, b) => b.dateAdded.localeCompare(a.dateAdded))
    .map((f) => f.family);
  const removed = previous.families.filter((f) => !after.has(f.family)).map((f) => f.family);
  return { added, removed };
}
