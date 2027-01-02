import os from "node:os";
import { environment } from "@raycast/api";
import { forceIpv4, getDenoPath, getffmpegPath, getIdleTimeoutMs, getytdlPath } from "./utils.js";
import { ytdlpConfigUsed } from "./lib/config.js";
import type { LoginChoice } from "./lib/run.js";
import { NoTranscriptError, TranscriptTools, fetchSubtitlesWith, srtToSegments } from "./lib/transcript-core.js";
import { Video } from "./types.js";

export * from "./lib/transcript-core.js";

/**
 * Pick a scratch directory for the subtitle download. Prefer Raycast's support
 * path (writable on every install, survives the session) and fall back to the
 * OS temp dir if support is unavailable (e.g. invoked outside a Raycast
 * environment in tests). NOT the user's downloadPath — that may be read-only,
 * a slow network mount, or shared across concurrent transcript extractions.
 */
function transcriptScratchRoot(): string {
  try {
    if (environment.supportPath) return environment.supportPath;
  } catch {
    /* `environment` isn't bound (e.g. in tests) — fall through */
  }
  return os.tmpdir();
}

/** The tools and settings a transcript needs, from the preferences. */
export function transcriptTools(): TranscriptTools {
  return { ...transcriptJobTools(), scratchRoot: transcriptScratchRoot() };
}

/** The tools a transcript job carries: the worker fetches the captions into the job's own folder, not a scratch root. */
export function transcriptJobTools(): Omit<TranscriptTools, "scratchRoot"> {
  return {
    ytdlPath: getytdlPath(),
    ffmpegPath: getffmpegPath(),
    denoPath: getDenoPath(),
    forceIpv4,
    idleMs: getIdleTimeoutMs(),
    useConfig: ytdlpConfigUsed(),
  };
}

/** `guest`: without any login, not even one yt-dlp's configuration file may hold. For what an AI tool is given. */
export type ReadAs = LoginChoice & { guest?: boolean };

/**
 * Fetch a video's metadata and the raw SRT of its best matching subtitle track
 * (uploaded or automatic). `requested` is a language code or `auto`.
 */
export async function fetchSubtitles(
  url: string,
  requested: string,
  signal?: AbortSignal,
  { guest, ...login }: ReadAs = {},
): Promise<{ video: Video; srt: string; language: string }> {
  const tools = transcriptTools();
  return fetchSubtitlesWith(guest ? { ...tools, useConfig: false } : tools, url, requested, { signal, ...login });
}

/**
 * The transcript as timestamped segments, plus the metadata fetched on the way.
 * `language` defaults to the video's own language, falling back to English.
 * `login` is for a video kept from guests (see `orWithLogin`).
 */
export async function fetchTranscriptSegments(
  url: string,
  language = "auto",
  signal?: AbortSignal,
  login: ReadAs = {},
) {
  const { video, srt, language: found } = await fetchSubtitles(url, language, signal, login);
  const segments = srtToSegments(srt);
  if (segments.length === 0) {
    throw new NoTranscriptError("This video's captions have no usable text.", video);
  }
  return { video, segments, language: found };
}
