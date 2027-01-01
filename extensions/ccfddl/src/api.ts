import { Cache } from "@raycast/api";
import { Item } from "./types";

export const CATALOG_URL = "https://ccfddl.com/conference/allconf.json";
const cache = new Cache();
const cacheKey = "ccfddl-conference-data";
const maxAge = 60 * 60 * 1000;
const timeout = 8_000;

// Existing follows use the original file path as their local identifier.
export function conferencePath(key: string) {
  return `/conference/${key}.yml`;
}

function validItem(item: Item): boolean {
  return (
    typeof item?.title === "string" &&
    item.title.length > 0 &&
    typeof item.description === "string" &&
    typeof item.sub === "string" &&
    typeof item.rank?.ccf === "string" &&
    typeof item.path === "string" &&
    /^\/conference\/[\w-]+\/[\w&.-]+\.yml$/.test(item.path) &&
    Array.isArray(item.confs) &&
    item.confs.length > 0 &&
    item.confs.every((edition) => Number.isInteger(edition?.year) && Array.isArray(edition.timeline))
  );
}

export function readCatalog(): { items: Item[]; fresh: boolean } {
  try {
    const saved = JSON.parse(cache.get(cacheKey) ?? "null");
    // Earlier versions stored an array, even when some requests failed.
    const items = Array.isArray(saved) ? saved : saved?.items;
    if (Array.isArray(items) && items.length && items.every(validItem)) {
      const age = Date.now() - saved.fetchedAt;
      return { items, fresh: age >= 0 && age < maxAge };
    }
  } catch {
    // A corrupt cache can be replaced by the next successful download.
  }
  return { items: [], fresh: false };
}

export async function fetchJSON(url: string, manual = false): Promise<unknown> {
  const signal = AbortSignal.timeout(timeout);
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(url, { signal, cache: manual ? "no-cache" : "default" });
    if (response.ok) data = await response.json();
  } catch (error) {
    if (signal.aborted) throw new Error("CCF-DDL timed out after 8 seconds.");
    if (error instanceof SyntaxError) throw new Error("CCF-DDL returned invalid JSON.");
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    const code = cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
    const reason = typeof code === "string" && /^[A-Z0-9_]{2,40}$/.test(code) ? ` (${code})` : "";
    throw new Error(`Could not reach CCF-DDL${reason}.`);
  }
  if (!response.ok) throw new Error(`CCF-DDL returned HTTP ${response.status}.`);
  return data;
}

export async function fetchCatalog(manual: boolean): Promise<Item[]> {
  const data = await fetchJSON(CATALOG_URL, manual);
  if (!Array.isArray(data) || !data.length) throw new Error("CCF-DDL returned an empty catalog.");

  const items: Item[] = data.map((record) => ({ ...record, path: conferencePath(record?.conference_key) }));
  if (!items.every(validItem) || new Set(items.map((item) => item.path)).size !== items.length) {
    throw new Error("CCF-DDL returned invalid or duplicate conference records.");
  }
  for (const item of items) item.confs.sort((a, b) => b.year - a.year);
  return items;
}

export function saveCatalog(items: Item[]) {
  cache.set(cacheKey, JSON.stringify({ items, fetchedAt: Date.now() }));
}
