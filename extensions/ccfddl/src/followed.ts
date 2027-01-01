import { Cache, LocalStorage } from "@raycast/api";
import { JSON_SCHEMA, load } from "js-yaml";
import { nextDeadline } from "./deadlines";
import { Conference, Item } from "./types";

export const FOLLOWED_KEY = "followed-conferences";
export type Series = Pick<Item, "path" | "title">;

const cache = new Cache({ namespace: "followed-conferences" });
const maxAge = 60 * 60 * 1000;

type Snapshot = { confs: Conference[]; fetchedAt: number };

export function seriesId({ path, title }: Series) {
  return `${path}:${title}`;
}

export function seedCache(item: Item) {
  // Search results can be arbitrarily old. They are only a fallback until the first successful refresh.
  const id = seriesId(item);
  if (!cache.has(id)) cache.set(id, JSON.stringify({ confs: item.confs, fetchedAt: 0 }));
}

async function refreshSeries(series: Series, signal: AbortSignal) {
  const id = seriesId(series);
  let snapshot: Snapshot | undefined;
  try {
    const cached = JSON.parse(cache.get(id) ?? "null");
    if (Array.isArray(cached?.confs) && Number.isFinite(cached.fetchedAt)) snapshot = cached;
  } catch {
    cache.remove(id);
  }

  const age = Date.now() - (snapshot?.fetchedAt ?? 0);
  if (snapshot && snapshot.fetchedAt > 0 && age >= 0 && age < maxAge) return { confs: snapshot.confs, stale: false };

  try {
    const response = await fetch(`https://raw.githubusercontent.com/ccfddl/ccf-deadlines/main${series.path}`, {
      signal,
    });
    if (!response.ok) throw new Error("Could not fetch conference");
    const items = load(await response.text(), { schema: JSON_SCHEMA });
    const item = Array.isArray(items) ? items.find((entry): entry is Item => entry?.title === series.title) : undefined;
    if (!Array.isArray(item?.confs) || !item.confs.some((edition) => Array.isArray(edition?.timeline))) {
      throw new Error("Missing conference data");
    }
    cache.set(id, JSON.stringify({ confs: item.confs, fetchedAt: Date.now() }));
    return { confs: item.confs, stale: false };
  } catch {
    return { confs: snapshot?.confs ?? [], stale: true };
  }
}

export async function loadDeadlines() {
  const followed: Series[] = JSON.parse((await LocalStorage.getItem<string>(FOLLOWED_KEY)) ?? "[]");
  const series = new Map<string, Series>();
  for (const item of followed) {
    if (typeof item?.title !== "string" || !/^\/conference\/[\w-]+\/[\w&.-]+\.yml$/.test(item.path)) {
      throw new Error("Invalid followed conference");
    }
    series.set(seriesId(item), item);
  }

  const signal = AbortSignal.timeout(8000);
  const results = await Promise.all(
    Array.from(series, async ([id, item]) => ({ id, title: item.title, ...(await refreshSeries(item, signal)) })),
  );
  const now = Date.now();
  const unavailable: string[] = [];
  const deadlines = results.flatMap(({ id, title, confs, stale }) => {
    const deadline = nextDeadline(confs, now);
    if (!deadline && stale) unavailable.push(title);
    return deadline ? [{ id, title, stale, ...deadline }] : [];
  });
  deadlines.sort((a, b) => a.time - b.time || a.title.localeCompare(b.title));
  return { deadlines: deadlines.slice(0, 12), following: followed.length > 0, unavailable };
}
