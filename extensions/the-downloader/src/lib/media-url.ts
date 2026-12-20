import { liveToolError } from "./live.js";
import { AbortError } from "./run.js";

// Copy Media URL: what yt-dlp prints for `--print urls`, and what is said about it. A media URL carries a signature
// and often the address of the computer that asked (YouTube's `…/ip/1.2.3.4/…`), so it goes to the clipboard and
// nowhere else: never into an error, a log line or the history.

/** The http(s) URLs yt-dlp printed, one per requested format, in its order; any other line is dropped. */
export function parseMediaUrls(stdout: string): string[] {
  const urls = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      if (!/^https?:\/\/\S+$/i.test(line)) return false;
      try {
        return ["http:", "https:"].includes(new URL(line).protocol);
      } catch {
        return false;
      }
    });
  return [...new Set(urls)];
}

/**
 * A failed `fetchMediaUrls` as an error fit to show: yt-dlp's `ERROR:` lines, or else what it said, with every link
 * cut to its host (`liveToolError`). execa's own message, which repeats the whole command, is never used when the
 * tool said something. A cancel stays a cancel.
 */
export function mediaUrlFailure(error: unknown): Error {
  if (error instanceof AbortError) return error;
  const e = error as { stderr?: unknown; exitCode?: unknown; message?: unknown } | null;
  const stderr = typeof e?.stderr === "string" ? e.stderr : "";
  const message = typeof e?.message === "string" ? e.message : String(error);
  const said = liveToolError(stderr.trim() ? stderr : message);
  const code = typeof e?.exitCode === "number" ? ` (exit code ${e.exitCode})` : "";
  return new Error(said ?? `yt-dlp gave no media URL${code}.`);
}

/** What the toast says once the URLs are on the clipboard. */
export function mediaUrlCopied(count: number): { title: string; message?: string } {
  if (count === 1) return { title: "Media URL Copied" };
  return {
    title: `${count} Media URLs Copied`,
    message: count === 2 ? "Video and audio are separate at this quality." : "Each stream has its own URL.",
  };
}
