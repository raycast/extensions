import { describeYtdlpError, hasPlaylist, type FriendlyError } from "../utils.js";
import type { Entry, ReadResult } from "./batch-entries.js";
import { BATCH_LIMIT, type BatchPick } from "./batch-start.js";
import { readingTitle, readProblems, startedToast, totalReadFailure } from "./choose-videos.js";
import { isWebUrl, plural } from "./history-labels.js";
import { extractLinks } from "./links.js";

// What Download Multiple Videos does with its links before anything downloads,
// and what it says about it. Nothing here touches Raycast's UI.

const SINGLES_AT_ONCE = 3;

// `error` is missing when the link was read but its video can't be downloaded.
export type SkippedLink = { link: string; reason: string; error?: FriendlyError };

const UNAVAILABLE_REASONS: Record<NonNullable<Entry["unavailable"]>, string> = {
  Live: "Live streams are not supported.",
  Private: "This video is private.",
  Deleted: "This video was deleted.",
  Unavailable: "This video is unavailable.",
};

// A guess from the link alone, for pacing the reads. Only a read tells for sure.
export function isPlaylistLink(link: string): boolean {
  return hasPlaylist(link) || (URL.canParse(link) && /\/playlists?(?:\/|$)/i.test(new URL(link).pathname));
}

async function runPool<T>(items: T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
  // The workers share one iterator, so each takes the next item.
  const queue = items.values();
  const worker = async () => {
    for (const item of queue) await run(item);
  };
  await Promise.all(Array.from({ length: limit }, worker));
}

// Reads playlists one at a time and other links a few at a time, side by side.
// Results and skipped links keep the order of `links`. Rejects once aborted.
export async function readLinks(
  links: string[],
  options: {
    read: (link: string, signal: AbortSignal) => Promise<ReadResult>;
    signal: AbortSignal;
    onProgress?: (done: number) => void;
  },
): Promise<{ results: ReadResult[]; skipped: SkippedLink[] }> {
  const { read, signal, onProgress } = options;
  const outcomes = new Map<string, ReadResult | SkippedLink>();

  const readOne = async (link: string) => {
    if (signal.aborted) return;
    let outcome: ReadResult | SkippedLink;
    try {
      const result = await read(link, signal);
      const unavailable = result.playlist ? undefined : result.entries[0]?.unavailable;
      outcome = unavailable ? { link, reason: UNAVAILABLE_REASONS[unavailable] } : result;
    } catch (cause) {
      const error = describeYtdlpError(cause);
      outcome = { link, reason: error.message, error };
    }
    if (signal.aborted) return;
    outcomes.set(link, outcome);
    onProgress?.(outcomes.size);
  };

  await Promise.all([
    runPool(links.filter(isPlaylistLink), 1, readOne),
    runPool(
      links.filter((link) => !isPlaylistLink(link)),
      SINGLES_AT_ONCE,
      readOne,
    ),
  ]);
  signal.throwIfAborted();

  const ordered = links.map((link) => outcomes.get(link)).filter((outcome) => outcome !== undefined);
  return {
    results: ordered.filter((outcome) => "entries" in outcome),
    skipped: ordered.filter((outcome) => "link" in outcome),
  };
}

export function toPicks(results: ReadResult[]): BatchPick[] {
  return results.flatMap(({ entries }) => entries.map((entry) => ({ entry })));
}

// The form's text once a batch has taken the first videos picked: the links that
// are left when there were more videos than one batch downloads. Text edited
// since it was submitted stays as it is. `results` are the reads as they came,
// before dedupeEntries.
export function textAfterBatch({
  current,
  submitted,
  results,
  picks,
}: {
  current: string;
  submitted: string;
  results: ReadResult[];
  picks: BatchPick[];
}): string {
  if (current !== submitted || picks.length <= BATCH_LIMIT) return current;
  const taken = new Set(picks.slice(0, BATCH_LIMIT).map(({ entry }) => entry.key));
  const done = new Set(
    results.filter(({ entries }) => entries.every(({ key }) => taken.has(key))).map(({ source }) => source),
  );
  return extractLinks(submitted)
    .filter((link) => !done.has(link))
    .join("\n");
}

export function formReadingTitle(done: number, total: number): string {
  // The chooser's wording for one link calls it a playlist.
  return total === 1 ? "Reading Link…" : readingTitle(done, total);
}

export const skippedCount = (skipped: number) => `${plural(skipped, "Link")} Skipped`;

export function startedWithSkipped(
  counts: { started: number; conflicts: number; total: number },
  skipped: number,
): { title: string; message?: string } {
  const toast = startedToast(counts);
  if (skipped === 0) return toast;
  // Past the limit, the title is a full sentence and the counts go in the message.
  if (counts.total > BATCH_LIMIT) {
    return { ...toast, message: [toast.message, skippedCount(skipped)].filter(Boolean).join(", ") };
  }
  return { title: `${toast.title}, ${skippedCount(skipped)}` };
}

// `problems` has a line for each skipped link.
export function skippedSummary(skipped: SkippedLink[]): { title: string; message: string; problems: string } {
  const summary = readProblems(skipped);
  return skipped.every(({ error }) => error) ? summary : { ...summary, title: skippedCount(skipped.length) };
}

// What to say when every link was skipped.
export function nothingToStart(skipped: SkippedLink[]): {
  title: string;
  message: string;
  problems: string;
  needsUpdate: boolean;
} {
  const summary = { ...skippedSummary(skipped), needsUpdate: false };
  const failures = skipped.flatMap(({ link, error }) => (error ? [{ link, error }] : []));
  if (failures.length === 0) {
    const [{ reason }] = skipped;
    return skipped.every((other) => other.reason === reason) ? { ...summary, message: reason } : summary;
  }
  const { toastTitle, message, needsUpdate } = totalReadFailure(failures);
  if (needsUpdate) return { ...summary, title: toastTitle, message, needsUpdate };
  return failures.length === skipped.length ? { ...summary, message } : summary;
}

// Puts the links of open tabs below the text, leaving out those already in it.
export function addTabLinks(text: string, urls: (string | undefined)[]): { text: string; added: number } {
  const present = new Set(extractLinks(text));
  const found = new Set(urls.flatMap((url) => (url && isWebUrl(url) ? extractLinks(url).slice(0, 1) : [])));
  const links = [...found].filter((link) => !present.has(link));
  if (links.length === 0) return { text, added: 0 };
  return { text: [text.trimEnd(), ...links].filter(Boolean).join("\n"), added: links.length };
}

export function addedLinksTitle(added: number): string {
  return added === 0 ? "No New Links in Browser Tabs" : `Added ${plural(added, "Link")}`;
}
