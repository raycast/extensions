/**
 * Location lookups (buildings / departments / sites), all read-only GETs.
 *
 * Why this exists: computers-inventory RSQL can filter by `buildingId` and
 * `departmentId` but only by numeric id (never by name), and cannot filter by
 * site at all. So to let a user search "London" or "Marketing" we resolve those
 * names → ids here, then feed the ids into the inventory filter. Site is handled
 * separately as a client-side dropdown because the API can't filter by it.
 */

import { jamfGet, jamfGetAll } from "./jamf";

export interface NamedEntity {
  id: string;
  name: string;
}

/** GET /api/v1/buildings — every page. */
export async function getBuildings(): Promise<NamedEntity[]> {
  const results = await jamfGetAll<NamedEntity>("/api/v1/buildings", { sort: "name:asc,id:asc" });
  return results.map(({ id, name }) => ({ id, name }));
}

/** GET /api/v1/departments — every page. */
export async function getDepartments(): Promise<NamedEntity[]> {
  const results = await jamfGetAll<NamedEntity>("/api/v1/departments", { sort: "name:asc,id:asc" });
  return results.map(({ id, name }) => ({ id, name }));
}

/** GET /api/v1/sites — returns a bare array, not a paginated wrapper. */
export async function getSites(): Promise<NamedEntity[]> {
  const sites = await jamfGet<NamedEntity[]>("/api/v1/sites");
  return Array.isArray(sites) ? sites.map(({ id, name }) => ({ id, name })) : [];
}

/** Ids of entities whose name contains the query (case-insensitive). */
export function matchIds(list: NamedEntity[], query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  // Exact and prefix matches first, so they survive the search's per-type cap.
  const rank = (name: string) => (name === q ? 0 : name.startsWith(q) ? 1 : 2);
  return list
    .filter((e) => e.name?.toLowerCase().includes(q))
    .sort((a, b) => rank(a.name.toLowerCase()) - rank(b.name.toLowerCase()))
    .map((e) => String(e.id));
}

/** id → name lookup for resolving inventory's numeric building/department ids. */
export function idNameMap(list: NamedEntity[]): Map<string, string> {
  return new Map(list.map((e) => [String(e.id), e.name]));
}

/** Buildings, departments and sites, plus the first failure message if any part failed. */
export interface Locations {
  buildings: NamedEntity[];
  departments: NamedEntity[];
  sites: NamedEntity[];
  error?: string;
}

export const EMPTY_LOCATIONS: Locations = { buildings: [], departments: [], sites: [] };

/**
 * Load all three lookups together. A failed part keeps its list from
 * `previous` (the last good load), so one failure doesn't wipe it from the cache.
 */
export async function getLocations(previous: Locations = EMPTY_LOCATIONS): Promise<Locations> {
  const [b, d, s] = await Promise.allSettled([getBuildings(), getDepartments(), getSites()]);
  const failed = [b, d, s].find((r): r is PromiseRejectedResult => r.status === "rejected");
  return {
    buildings: b.status === "fulfilled" ? b.value : previous.buildings,
    departments: d.status === "fulfilled" ? d.value : previous.departments,
    sites: s.status === "fulfilled" ? s.value : previous.sites,
    error: failed ? String(failed.reason instanceof Error ? failed.reason.message : failed.reason) : undefined,
  };
}
