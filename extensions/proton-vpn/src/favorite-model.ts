import { canSelect, type Catalog, type Place, type Selection } from "./servers";
import type { Report } from "./status";

// A route saves the pair, never the server that happened to represent it.
export type Favorite = {
  code: string;
  country: string;
  entry?: string;
  entryCode?: string;
  city?: string;
  server?: string;
  name?: string;
  isDefault?: boolean;
};

export function favoriteFor(target: Selection, route = false): Favorite {
  const { code, country, entry, server, city } = target;
  const entryCode = target.secureCore ? target.entryCode : undefined;
  return { code, country, entry, entryCode, ...(!route && { city, server }) };
}

export const favoriteId = (f: Favorite) => JSON.stringify([f.code, f.country, f.entryCode, f.entry, f.city, f.server]);
export const favoriteTitle = (f: Favorite) =>
  f.server ?? (f.entry ? f.entry + " → " + f.country : (f.city ?? f.country));
export const favoriteGroup = (f: Favorite) => (f.entry ? "Secure Core" : f.server ? "Servers" : "Locations");

export function parseFavorites(raw: string | undefined): Favorite[] {
  if (raw === undefined) return [];
  const items: Favorite[] = JSON.parse(raw);
  const valid = (s: unknown) => typeof s === "string" && !!s.trim() && !/\p{Cc}/u.test(s);
  const code = (s: unknown) => typeof s === "string" && /^[A-Z]{2}$/.test(s);
  if (
    !Array.isArray(items) ||
    items.some(
      (f) =>
        !f ||
        !code(f.code) ||
        !valid(f.country) ||
        (f.name !== undefined && !valid(f.name)) ||
        (f.city !== undefined && !valid(f.city)) ||
        (f.server !== undefined && !valid(f.server)) ||
        (f.isDefault !== undefined && typeof f.isDefault !== "boolean") ||
        ((f.entry !== undefined || f.entryCode !== undefined) &&
          (!valid(f.entry) || !code(f.entryCode) || !!f.city !== !!f.server)),
    ) ||
    new Set(items.map(favoriteId)).size !== items.length ||
    items.filter((f) => f.isDefault).length > 1
  )
    throw new Error("Invalid favorites");
  return items;
}

export function resolveFavorite(f: Favorite, catalog?: Catalog, current?: Report["status"]): Place | undefined {
  if (!catalog || catalog.secureCore !== !!f.entry) return;
  // A route is already satisfied by a verified session on any server in the pair.
  if (
    f.entry &&
    !f.server &&
    current?.state === "Connected" &&
    current.session &&
    current.secureCore &&
    current.entry === f.entry &&
    current.country === f.country &&
    current.server &&
    current.city
  ) {
    const active = resolveFavorite({ ...f, server: current.server, city: current.city }, catalog);
    if (active) return active;
  }
  const row = f.server
    ? catalog.serverByName.get(f.server)
    : f.entry
      ? catalog.scRoutes.find(
          (r) => r.target.secureCore && r.target.entryCode === f.entryCode && r.target.code === f.code,
        )
      : f.city
        ? catalog.cityByLower.get(f.city.toLowerCase())
        : catalog.countries.find((r) => r.target.code === f.code);
  if (!row || (row.target.server && catalog.duplicateServers.has(row.target.server))) return;
  if (favoriteId(favoriteFor(row.target, !!f.entry && !f.server)) !== favoriteId(f)) return;
  return canSelect(catalog, row.target) ? row : undefined;
}

export function currentFavorites(status: Report["status"]): Favorite[] {
  if (status?.state !== "Connected" || !status.server || !status.country || status.secureCore === undefined) return [];
  const { server, city, country, entry } = status;
  if (status.secureCore) {
    const match = /^([A-Z]{2})-([A-Z]{2})#[0-9]+$/.exec(server);
    if (!match || !entry || !city || !status.session) return [];
    const route = { entryCode: match[1], code: match[2], country, entry };
    return [{ ...route, city, server }, route];
  }
  const match = /^([A-Z]{2})(?:-[A-Z]{2})?#[0-9]+$/.exec(server);
  if (!match) return [];
  const location = { code: match[1], country };
  return [{ ...location, city, server }, ...(city ? [{ ...location, city }] : []), location];
}

export type Edit = "add" | "remove" | "default" | "clear" | "up" | "down" | { name: string };
export function editFavorites(items: Favorite[], f: Favorite, edit: Edit): Favorite[] {
  const i = items.findIndex((item) => favoriteId(item) === favoriteId(f));
  if (edit === "add") return i < 0 ? [...items, f] : items;
  if (i < 0) return items;
  if (edit === "remove") return items.filter((_, index) => index !== i);
  if (edit === "clear" && !items[i].isDefault) return items;
  if (edit === "default" || edit === "clear")
    return items.map((item, index) => ({ ...item, isDefault: edit === "default" && index === i }));
  const next = [...items];
  if (typeof edit === "object") next[i] = { ...items[i], name: edit.name.trim() || undefined };
  else {
    const step = edit === "up" ? -1 : 1;
    for (let j = i + step; next[j]; j += step)
      if (favoriteGroup(next[j]) === favoriteGroup(f)) {
        [next[i], next[j]] = [next[j], next[i]];
        break;
      }
  }
  return next;
}
