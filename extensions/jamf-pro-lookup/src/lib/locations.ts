/**
 * Location lookups (buildings / departments / sites), all read-only GETs.
 *
 * Why this exists: computers-inventory RSQL can filter by `buildingId` and
 * `departmentId` but only by numeric id (never by name), and cannot filter by
 * site at all. So to let a user search "London" or "Marketing" we resolve those
 * names → ids here, then feed the ids into the inventory filter. Site is handled
 * separately as a client-side dropdown because the API can't filter by it.
 */

import { jamfGet } from "./jamf";

export interface NamedEntity {
  id: string;
  name: string;
}

interface PagedEntities {
  totalCount?: number;
  results?: NamedEntity[];
}

/** GET /api/v1/buildings — paginated wrapper. */
export async function getBuildings(): Promise<NamedEntity[]> {
  const page = await jamfGet<PagedEntities>("/api/v1/buildings", {
    "page-size": 2000,
    page: 0,
    sort: "name:asc",
  });
  return (page.results ?? []).map(({ id, name }) => ({ id, name }));
}

/** GET /api/v1/departments — paginated wrapper. */
export async function getDepartments(): Promise<NamedEntity[]> {
  const page = await jamfGet<PagedEntities>("/api/v1/departments", {
    "page-size": 2000,
    page: 0,
    sort: "name:asc",
  });
  return (page.results ?? []).map(({ id, name }) => ({ id, name }));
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
  return list.filter((e) => e.name?.toLowerCase().includes(q)).map((e) => String(e.id));
}

/** id → name lookup for resolving inventory's numeric building/department ids. */
export function idNameMap(list: NamedEntity[]): Map<string, string> {
  return new Map(list.map((e) => [String(e.id), e.name]));
}
