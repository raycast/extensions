import { logger } from "@chrismessina/raycast-logger";
import { execa } from "execa";
import { getCommonArgs, getYtdlpEnv } from "../utils.js";
import { UNTITLED, type Entry, type ReadResult } from "./batch-entries.js";
import { errorForLog, redactUrlSecrets } from "./log-text.js";

// Some sites, SoundCloud among them, list a playlist without its tracks' titles.
// The chooser reads each one after the list opens.
export type EntryDetails = { name: string; duration?: number; uploader?: string };

const AT_ONCE = 3;

const log = logger.child("[batch]");

// A carousel item's link is its post, and an embedded stream's is a media file.
export function needsDetails({ title, unavailable, playlistItem, referer }: Entry): boolean {
  return title === UNTITLED && !unavailable && !playlistItem && !referer;
}

export function parseDetails(stdout: string): EntryDetails | undefined {
  let info: { title?: unknown; duration?: unknown; uploader?: unknown } | null;
  try {
    info = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!info || typeof info.title !== "string" || !info.title) return undefined;
  return {
    name: info.title,
    ...(typeof info.duration === "number" && { duration: info.duration }),
    ...(typeof info.uploader === "string" && info.uploader && { uploader: info.uploader }),
  };
}

export async function readEntryDetails(
  url: string,
  ytdlPath: string,
  signal: AbortSignal,
): Promise<EntryDetails | undefined> {
  // --simulate overrides a --no-simulate in the user's yt-dlp config.
  const args = [...getCommonArgs(), "--simulate", "--no-playlist", "-J", "--", url];
  log.debug("Reading track details", { args: args.map(redactUrlSecrets) });
  const { stdout } = await execa(ytdlPath, args, { env: getYtdlpEnv(ytdlPath), cancelSignal: signal });
  return parseDetails(stdout);
}

// A track that can't be read keeps the name from its link: it still downloads,
// and yt-dlp names the file.
export async function fillEntryDetails(
  entries: Entry[],
  read: (entry: Entry) => Promise<EntryDetails | undefined>,
  onDetails: (key: string, details: EntryDetails) => void,
  signal: AbortSignal,
): Promise<void> {
  log.log(`Reading details for ${entries.length} untitled tracks`);
  let next = 0;
  const work = async () => {
    while (next < entries.length && !signal.aborted) {
      const entry = entries[next++];
      const details = await read(entry).catch((error) => {
        if (!signal.aborted)
          log.warn("Couldn't read track details", { url: redactUrlSecrets(entry.url), error: errorForLog(error) });
        return undefined;
      });
      if (details && !signal.aborted) onDetails(entry.key, details);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
}

export function withDetails(results: ReadResult[], key: string, details: EntryDetails): ReadResult[] {
  return results.map((result) =>
    result.entries.some((entry) => entry.key === key)
      ? { ...result, entries: result.entries.map((entry) => (entry.key === key ? { ...entry, ...details } : entry)) }
      : result,
  );
}
