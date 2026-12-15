import { LocalStorage } from "@raycast/api";

export interface ClosedTab {
  id: string;
  url: string;
  title: string;
  closedAt: number;
  /** Why it was closed, e.g. "Closed", "Old tabs" or "Duplicates". */
  reason: string;
  /** Tabs closed together share a batch. */
  batchId: string;
  /** Profile directory the tab lived in, when known. */
  profile?: string;
}

const KEY = "closed-tabs";
const MAX_ENTRIES = 300;

export async function listClosedTabs(): Promise<ClosedTab[]> {
  const raw = await LocalStorage.getItem<string>(KEY);
  if (!raw) {
    return [];
  }
  try {
    return JSON.parse(raw) as ClosedTab[];
  } catch {
    return [];
  }
}

/** Remembers closed tabs (newest first) so they can be restored later. */
export async function recordClosedTabs(entries: Omit<ClosedTab, "id">[]): Promise<void> {
  if (entries.length === 0) {
    return;
  }
  const current = await listClosedTabs();
  const added = entries.map((entry, index) => ({
    ...entry,
    id: `${entry.closedAt}-${index}-${Math.random().toString(36).slice(2, 7)}`,
  }));
  await LocalStorage.setItem(KEY, JSON.stringify([...added, ...current].slice(0, MAX_ENTRIES)));
}

export async function removeClosedTabs(ids: string[]): Promise<void> {
  const drop = new Set(ids);
  const current = await listClosedTabs();
  await LocalStorage.setItem(KEY, JSON.stringify(current.filter((entry) => !drop.has(entry.id))));
}
