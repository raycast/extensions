import { LocalStorage } from "@raycast/api";
import { fetchCatalog, readCatalog, saveCatalog } from "./api";
import { nextDeadline } from "./deadlines";
import { Item } from "./types";

export const FOLLOWED_KEY = "followed-conferences";
export type Series = Pick<Item, "path" | "title">;

export function seriesId({ path, title }: Series) {
  return `${path}:${title}`;
}

export async function loadDeadlines(manual: boolean) {
  const followed: Series[] = JSON.parse((await LocalStorage.getItem<string>(FOLLOWED_KEY)) ?? "[]");
  if (
    !Array.isArray(followed) ||
    !followed.every((item) => typeof item?.title === "string" && typeof item.path === "string")
  ) {
    throw new Error("Invalid followed conferences");
  }
  if (!followed.length) return { deadlines: [], following: false, unavailable: [] };

  const catalog = readCatalog();
  let items = catalog.items;
  let stale = false;
  if (manual || !catalog.fresh) {
    try {
      items = await fetchCatalog(manual);
      saveCatalog(items);
    } catch {
      stale = true;
    }
  }

  const byId = new Map(items.map((item) => [seriesId(item), item]));
  const series = new Map(followed.map((item) => [seriesId(item), item.title]));
  const now = Date.now();
  const unavailable: string[] = [];
  const deadlines = Array.from(series).flatMap(([id, title]) => {
    const item = byId.get(id);
    const deadline = item && nextDeadline(item.confs, now);
    if (!item || (!deadline && stale)) unavailable.push(title);
    return deadline ? [{ id, title, stale, ...deadline }] : [];
  });
  deadlines.sort((a, b) => a.time - b.time || a.title.localeCompare(b.title));
  return { deadlines: deadlines.slice(0, 12), following: true, unavailable };
}
