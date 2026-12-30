import { LocalStorage } from "@raycast/api";
import { readableAuthors } from "./citation";
import type { Paper } from "./types";

// Each saved paper is its own LocalStorage item ("saved-paper:<id>"), so two
// saves that overlap (a command and an AI tool, or two quick ⌘S presses) never
// overwrite each other's list. The old single-list key is migrated on read.
const LEGACY_SAVED_PAPERS = "saved-papers";
const SAVED_PAPER_PREFIX = "saved-paper:";
const RECENT_SEARCHES = "recent-searches";
const MAX_RECENT = 15;

export type RecentSearch = { kind: "papers" | "grants"; query: string; at: string };
export type SavedPaper = Paper & { savedAt: string };

// Runs read-modify-write updates one after another inside this process.
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeDoi(doi: string | null | undefined): string | undefined {
  const value = doi
    ?.trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .toLowerCase();
  return value || undefined;
}

// Storage key of a paper: its stable id, else its DOI, else its title.
export function paperKey(paper: Pick<Paper, "id" | "doi" | "title">): string {
  return (paper.id?.trim() || normalizeDoi(paper.doi) || paper.title.trim()).toLowerCase();
}

// The same paper can arrive with and without its DOI (search result vs. AI
// tool input): treat it as one paper when the ids or the DOIs match.
export function samePaper(a: Pick<Paper, "id" | "doi" | "title">, b: Pick<Paper, "id" | "doi" | "title">): boolean {
  if (paperKey(a) === paperKey(b)) return true;
  const doiA = normalizeDoi(a.doi);
  return doiA !== undefined && doiA === normalizeDoi(b.doi);
}

async function migrateLegacyList(): Promise<void> {
  const legacy = await readJson<SavedPaper[] | null>(LEGACY_SAVED_PAPERS, null);
  if (!legacy) return;
  for (const paper of legacy) {
    const key = SAVED_PAPER_PREFIX + paperKey(paper);
    if ((await LocalStorage.getItem<string>(key)) === undefined) await LocalStorage.setItem(key, JSON.stringify(paper));
  }
  await LocalStorage.removeItem(LEGACY_SAVED_PAPERS);
}

async function readSavedPapers(): Promise<Array<{ key: string; paper: SavedPaper }>> {
  await migrateLegacyList();
  const items = await LocalStorage.allItems<Record<string, string>>();
  const papers: Array<{ key: string; paper: SavedPaper }> = [];
  for (const [key, raw] of Object.entries(items)) {
    if (!key.startsWith(SAVED_PAPER_PREFIX)) continue;
    try {
      papers.push({ key, paper: JSON.parse(raw) as SavedPaper });
    } catch {
      // Skip an unreadable item instead of hiding every saved paper.
    }
  }
  return papers.sort((a, b) => b.paper.savedAt.localeCompare(a.paper.savedAt));
}

export async function getSavedPapers(): Promise<SavedPaper[]> {
  // Papers saved before author names were normalized read like new ones.
  return serialized(async () =>
    (await readSavedPapers()).map(({ paper }) => ({
      ...paper,
      authors: readableAuthors(paper.authors, paper.provider),
    })),
  );
}

export async function isPaperSaved(paper: Paper): Promise<boolean> {
  const saved = await getSavedPapers();
  return saved.some((item) => samePaper(item, paper));
}

export async function savePaper(paper: Paper): Promise<boolean> {
  return serialized(async () => {
    const saved = await readSavedPapers();
    if (saved.some((item) => samePaper(item.paper, paper))) return false;
    await LocalStorage.setItem(
      SAVED_PAPER_PREFIX + paperKey(paper),
      JSON.stringify({ ...paper, savedAt: new Date().toISOString() }),
    );
    return true;
  });
}

export async function removeSavedPaper(paper: Paper): Promise<void> {
  return serialized(async () => {
    for (const item of await readSavedPapers()) {
      if (samePaper(item.paper, paper)) await LocalStorage.removeItem(item.key);
    }
  });
}

export async function clearSavedPapers(): Promise<void> {
  return serialized(async () => {
    for (const item of await readSavedPapers()) await LocalStorage.removeItem(item.key);
  });
}

export async function getRecentSearches(kind?: RecentSearch["kind"]): Promise<RecentSearch[]> {
  const recent = await readJson<RecentSearch[]>(RECENT_SEARCHES, []);
  return kind ? recent.filter((item) => item.kind === kind) : recent;
}

async function updateRecentSearches(change: (recent: RecentSearch[]) => RecentSearch[]): Promise<void> {
  return serialized(async () => {
    const recent = await readJson<RecentSearch[]>(RECENT_SEARCHES, []);
    await LocalStorage.setItem(RECENT_SEARCHES, JSON.stringify(change(recent)));
  });
}

export async function addRecentSearch(kind: RecentSearch["kind"], query: string): Promise<void> {
  return updateRecentSearches((recent) =>
    [
      { kind, query, at: new Date().toISOString() },
      ...recent.filter((item) => !(item.kind === kind && item.query.toLowerCase() === query.toLowerCase())),
    ].slice(0, MAX_RECENT),
  );
}

export async function removeRecentSearch(search: RecentSearch): Promise<void> {
  return updateRecentSearches((recent) =>
    recent.filter((item) => !(item.kind === search.kind && item.query === search.query)),
  );
}

export async function clearRecentSearches(kind: RecentSearch["kind"]): Promise<void> {
  return updateRecentSearches((recent) => recent.filter((item) => item.kind !== kind));
}
