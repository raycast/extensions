import { LocalStorage } from "@raycast/api";
import type { Paper } from "./types";

const SAVED_PAPERS = "saved-papers";
const RECENT_SEARCHES = "recent-searches";
const MAX_RECENT = 15;

export type RecentSearch = { kind: "papers" | "grants"; query: string; at: string };
export type SavedPaper = Paper & { savedAt: string };

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getSavedPapers(): Promise<SavedPaper[]> {
  return readJson<SavedPaper[]>(SAVED_PAPERS, []);
}

export function paperKey(paper: Pick<Paper, "id" | "doi" | "title">): string {
  return (paper.doi ?? paper.id ?? paper.title).toLowerCase();
}

export async function isPaperSaved(paper: Paper): Promise<boolean> {
  const saved = await getSavedPapers();
  return saved.some((item) => paperKey(item) === paperKey(paper));
}

export async function savePaper(paper: Paper): Promise<boolean> {
  const saved = await getSavedPapers();
  if (saved.some((item) => paperKey(item) === paperKey(paper))) return false;
  await LocalStorage.setItem(SAVED_PAPERS, JSON.stringify([{ ...paper, savedAt: new Date().toISOString() }, ...saved]));
  return true;
}

export async function removeSavedPaper(paper: Paper): Promise<void> {
  const saved = await getSavedPapers();
  await LocalStorage.setItem(SAVED_PAPERS, JSON.stringify(saved.filter((item) => paperKey(item) !== paperKey(paper))));
}

export async function clearSavedPapers(): Promise<void> {
  await LocalStorage.removeItem(SAVED_PAPERS);
}

export async function getRecentSearches(kind?: RecentSearch["kind"]): Promise<RecentSearch[]> {
  const recent = await readJson<RecentSearch[]>(RECENT_SEARCHES, []);
  return kind ? recent.filter((item) => item.kind === kind) : recent;
}

export async function addRecentSearch(kind: RecentSearch["kind"], query: string): Promise<void> {
  const recent = await getRecentSearches();
  const next = [
    { kind, query, at: new Date().toISOString() },
    ...recent.filter((item) => !(item.kind === kind && item.query.toLowerCase() === query.toLowerCase())),
  ].slice(0, MAX_RECENT);
  await LocalStorage.setItem(RECENT_SEARCHES, JSON.stringify(next));
}

export async function removeRecentSearch(search: RecentSearch): Promise<void> {
  const recent = await getRecentSearches();
  await LocalStorage.setItem(
    RECENT_SEARCHES,
    JSON.stringify(recent.filter((item) => !(item.kind === search.kind && item.query === search.query))),
  );
}

export async function clearRecentSearches(kind: RecentSearch["kind"]): Promise<void> {
  const recent = await getRecentSearches();
  await LocalStorage.setItem(RECENT_SEARCHES, JSON.stringify(recent.filter((item) => item.kind !== kind)));
}
