import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** Dictate's own file. */
export const historyPath = join(
  process.platform === "win32"
    ? (process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"))
    : join(homedir(), "Library", "Application Support"),
  "ai.bidlo.dictate",
  "history.db",
);

export type Dictation = {
  id: number;
  said: string;
  timestamp: number;
  word_count: number | null;
  duration_ms: number | null;
};

/**
 * Newest first. The text is what Dictate typed: the cleaned-up version when there is one.
 * Transcribed files are left out.
 */
export function historyQuery(search: string, limit = 200): string {
  // executeSQL takes no parameters, so the text is quoted here.
  const pattern = search
    .trim()
    .replace(/[\\%_]/g, "\\$&")
    .replace(/'/g, "''")
    .replaceAll("\0", "");
  return `
    SELECT id, COALESCE(post_processed_text, transcription_text) AS said, timestamp, word_count, duration_ms
    FROM transcription_history
    WHERE source_name IS NULL
      AND trim(said, char(9, 10, 13, 32)) != ''
      AND said LIKE '%${pattern}%' ESCAPE '\\'
    ORDER BY id DESC
    LIMIT ${limit}`;
}

/** Removes one entry. Its recording goes first, so a failure leaves the entry there to try again. */
export async function removeEntry(id: number, trash: (file: string) => Promise<void>, path = historyPath) {
  const db = new DatabaseSync(path, { timeout: 1000 });
  try {
    const name = db.prepare("SELECT file_name FROM transcription_history WHERE id = ?").get(id)?.file_name;
    // Only ever a file in Dictate's recordings folder. Often it is long gone.
    if (typeof name === "string" && name && name !== ".." && name === basename(name)) {
      const recording = join(dirname(path), "recordings", name);
      if (existsSync(recording)) await trash(recording);
    }
    db.prepare("DELETE FROM transcription_history WHERE id = ?").run(id);
  } finally {
    db.close();
  }
}

/** "Today", "Yesterday", or the date. */
export function dayTitle(timestamp: number, now = new Date()): string {
  const date = new Date(timestamp * 1000);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

export function length(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} sec` : `${Math.floor(seconds / 60)} min ${seconds % 60} sec`;
}
