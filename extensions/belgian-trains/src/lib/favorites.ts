import type { FavoriteRoute } from "./types";

export const FAVORITES_KEY = "favorite-routes";

export interface AsyncStore {
  getItem(key: string): Promise<string | undefined>;
  setItem(key: string, value: string): Promise<void>;
}

export function routeKey(route: FavoriteRoute): string {
  return `${route.from.id}>${route.to.id}`;
}

export function reverseRoute(route: FavoriteRoute): FavoriteRoute {
  return { from: route.to, to: route.from };
}

export function addRoute(routes: FavoriteRoute[], route: FavoriteRoute): FavoriteRoute[] {
  if (route.from.id === route.to.id || routes.some((r) => routeKey(r) === routeKey(route))) return routes;
  return [...routes, route];
}

export function removeRoute(routes: FavoriteRoute[], route: FavoriteRoute): FavoriteRoute[] {
  return routes.filter((r) => routeKey(r) !== routeKey(route));
}

/** Puts a removed route back where it was. A route that was saved again meanwhile stays where it is. */
export function insertRoute(routes: FavoriteRoute[], route: FavoriteRoute, index: number): FavoriteRoute[] {
  if (routes.some((r) => routeKey(r) === routeKey(route))) return routes;
  return [...routes.slice(0, index), route, ...routes.slice(index)];
}

export function moveRoute(routes: FavoriteRoute[], route: FavoriteRoute, offset: -1 | 1): FavoriteRoute[] {
  const index = routes.findIndex((r) => routeKey(r) === routeKey(route));
  const target = index + offset;
  if (index < 0 || target < 0 || target >= routes.length) return routes;
  const next = [...routes];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function isRoute(value: unknown): value is FavoriteRoute {
  const route = value as FavoriteRoute | null;
  return [route?.from, route?.to].every((s) => typeof s?.id === "string" && typeof s?.name === "string");
}

export async function readFavorites(store: AsyncStore): Promise<FavoriteRoute[]> {
  const raw = await store.getItem(FAVORITES_KEY);
  if (!raw) return [];
  // Throw on damaged data so a later save cannot silently overwrite it.
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error("Saved favorite routes are damaged.");
  return value.filter(isRoute);
}

// All favorite mutations in this command runtime share one queue.
let pendingWrite = Promise.resolve();

export function updateFavorites(
  store: AsyncStore,
  change: (routes: FavoriteRoute[]) => FavoriteRoute[],
): Promise<FavoriteRoute[]> {
  const operation = pendingWrite.then(async () => {
    const current = await readFavorites(store);
    const next = change(current);
    if (next !== current) await store.setItem(FAVORITES_KEY, JSON.stringify(next));
    return next;
  });
  // A failed operation must not prevent later mutations from running.
  pendingWrite = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation;
}
