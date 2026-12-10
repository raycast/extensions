import { titleFromMarkdown } from "./render";

export type HistoryEntry = {
  id: string;
  title: string;
  markdown: string;
  /** Milliseconds since the epoch. */
  previewedAt: number;
};

export const HISTORY_LIMIT = 20;

/**
 * Puts the document first, replacing the entry with the same id (an editing session) or the same text,
 * and drops anything past the limit.
 */
export function addHistoryEntry(
  entries: HistoryEntry[],
  markdown: string,
  id: string,
  now: number,
  limit = HISTORY_LIMIT,
): HistoryEntry[] {
  const entry: HistoryEntry = { id, title: titleFromMarkdown(markdown), markdown, previewedAt: now };
  return [entry, ...entries.filter((existing) => existing.id !== id && existing.markdown !== markdown)].slice(0, limit);
}

export function removeHistoryEntry(entries: HistoryEntry[], id: string): HistoryEntry[] {
  return entries.filter((entry) => entry.id !== id);
}

/** Keeps only well-formed entries, so a corrupted store never crashes a command. */
export function parseHistory(raw: string | undefined): HistoryEntry[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (entry): entry is HistoryEntry =>
        typeof entry === "object" &&
        entry !== null &&
        typeof entry.id === "string" &&
        typeof entry.title === "string" &&
        typeof entry.markdown === "string" &&
        typeof entry.previewedAt === "number",
    );
  } catch {
    return [];
  }
}
