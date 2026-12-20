import { AbortError, DEFAULT_IDLE_MS, OnSpawn, PausedError, eitherSignal, runWithWatchdog } from "./run.js";
import { isSiteBlock } from "./site-block.js";
import { compressNumbers } from "./video-numbers.js";

export type GalleryDownloadOptions = {
  url: string;
  destination: string;
  cookiesFromBrowser?: string;
  /** Cap how many files gallery-dl downloads in one run (`--range 1-<n>`). */
  maxFiles?: number;
  /**
   * Only these files, by their 1-based position in the gallery's own list (Pick Items): `--range 2,5,7-9` in place of
   * the cap's range, and no linked gallery (each would count its files from 1 again). See `galleryPositions`.
   */
  items?: number[];
  /** Polite pause between files (`--sleep`, e.g. `"1-3"`). */
  sleep?: string;
  /** Polite pause between API requests (`--sleep-request`, seconds). */
  sleepRequest?: number;
  /** Idle-watchdog window in ms. Defaults to DEFAULT_IDLE_MS if omitted. */
  idleMs?: number;
  /** Aborting cancels the download mid-flight. */
  abortSignal?: AbortSignal;
  /**
   * Aborting ends the download for a resume: it rejects with `PausedError`. Nothing is removed either way; the files
   * saved so far are whole files the next run skips. A stop that comes as well is a stop.
   */
  pauseSignal?: AbortSignal;
  /** Called once with the tool's pid right after it is spawned, so the worker can end it later. */
  onSpawn?: OnSpawn;
};

/** A usable file cap: a positive whole number, else none. */
function fileCap(maxFiles: number | undefined): number | undefined {
  return maxFiles && Number.isInteger(maxFiles) && maxFiles > 0 ? maxFiles : undefined;
}

/**
 * The positions of a pick as gallery-dl's `--range` takes them: whole numbers from 1 (anything else is dropped, so
 * only numbers ever reach the command line), each once, in order. With a cap, only the lowest `maxFiles` of them: a
 * pick never saves more than one run may.
 */
export function galleryPositions(items: readonly unknown[], maxFiles?: number): number[] {
  const positions = [
    ...new Set(items.filter((n): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0)),
  ].sort((a, b) => a - b);
  const cap = fileCap(maxFiles);
  return cap === undefined ? positions : positions.slice(0, cap);
}

/**
 * A file filter that lets every file through, on both runs of a pick: the listing and the download. For a range
 * whose lowest number is above 1, gallery-dl asks the extractor to skip ahead (`skip_files(lower - 1)`) and counts
 * from what that returns; some skip whole posts that hold several files or none (DeviantArt, Gelbooru pools), so
 * the positions would drift from the listing's, which starts at 1 and never skips. gallery-dl leaves the shortcut out
 * whenever a file filter is set (`Job._prepare_predicates`), so with this both runs count file by file. Given on the
 * command line it also stands in for a `file-filter` (or `image-filter`) of the person's own config, on both runs
 * alike, so the two still see the same files.
 */
export const PICK_FILE_FILTER = ["--filter", "True"] as const;

/** Build gallery-dl CLI args. `-d` is the base dir; gallery-dl creates per-site subfolders. */
export function buildGalleryArgs(o: GalleryDownloadOptions): string[] {
  const args = ["-d", o.destination];
  if (o.cookiesFromBrowser) args.push("--cookies-from-browser", o.cookiesFromBrowser);
  if (o.items !== undefined) {
    const positions = galleryPositions(Array.isArray(o.items) ? o.items : [], o.maxFiles);
    // A pick left with no position must never become a download of the whole gallery.
    if (positions.length === 0) throw new Error("No gallery items were picked, so nothing was downloaded.");
    // The positions count the files of the link's own extractor. A linked gallery (a child extractor) counts its own
    // from 1 again and the listing did not follow it, so children are left out: `--chapter-filter` is the name of
    // `--child-filter` that gallery-dl 1.32 still takes.
    args.push("--range", compressNumbers(positions), "--chapter-filter", "False", ...PICK_FILE_FILTER);
  } else {
    const cap = fileCap(o.maxFiles);
    if (cap !== undefined) args.push("--range", `1-${cap}`);
  }
  if (o.sleep) args.push("--sleep", o.sleep);
  if (o.sleepRequest && o.sleepRequest > 0) args.push("--sleep-request", String(o.sleepRequest));
  args.push(o.url);
  return args;
}

/**
 * Detect a gallery-dl error caused by the site requiring a logged-in session
 * (Instagram redirects to its login page, Twitter prints "Login required" when
 * the resource is gated, etc.). The fix is to set the Cookies from Browser
 * preference so gallery-dl uses the user's existing browser session.
 */
export function isLoginRequiredError(error: unknown): boolean {
  if (!(error instanceof Error) || isSiteBlock(error.message)) return false;
  return (
    /redirect to login|login required|authentication required/i.test(error.message) ||
    // gallery-dl's own login errors, as a download run logs them: `[site][error] AuthRequired: 'cookies' needed to
    // access this resource`, `[site][error] AuthenticationError: Invalid login credentials` (`Job.run` writes the
    // class name, a colon and the message). Matched by the class name only, case and all: the message is the site's.
    /\b(?:AuthRequired|AuthenticationError): /.test(error.message)
  );
}

export type GalleryProgress = { files: number };

/** gallery-dl failed after saving `files` files — it exits non-zero when only some of a gallery's items fail. */
export class GalleryDownloadError extends Error {
  constructor(
    message: string,
    readonly files: number,
  ) {
    super(message);
    this.name = "GalleryDownloadError";
  }
}

/** Run gallery-dl; onProgress fires as files land. Resolves with the count or rejects with stderr or a watchdog kill. */
export async function runGalleryDownload(
  binaryPath: string,
  options: GalleryDownloadOptions,
  onProgress: (p: GalleryProgress) => void,
): Promise<GalleryProgress> {
  let files = 0;
  const handleLine = (line: string) => {
    const trimmed = line.trim();
    // gallery-dl prints one path per file. Lines beginning with "#" mark files
    // it SKIPPED because they already exist on disk — not new downloads — so a
    // re-run of an already-fetched gallery would otherwise report them as
    // downloaded. Count only real, non-skip output lines. Newline-buffered
    // (onStdoutLine) so a path split across two stream chunks counts once.
    if (trimmed.length > 0 && !trimmed.startsWith("#")) {
      files += 1;
      onProgress({ files });
    }
  };
  let run: { code: number | null; stderr: string };
  try {
    run = await runWithWatchdog(binaryPath, buildGalleryArgs(options), {
      idleMs: options.idleMs ?? DEFAULT_IDLE_MS,
      onStdoutLine: handleLine,
      abortSignal: eitherSignal(options.abortSignal, options.pauseSignal),
      onSpawn: options.onSpawn,
    });
  } catch (error) {
    if (error instanceof AbortError && options.pauseSignal?.aborted && !options.abortSignal?.aborted) {
      throw new PausedError();
    }
    throw error;
  }
  const { code, stderr } = run;
  if (code === 0) return { files };
  throw new GalleryDownloadError(stderr.trim() || `gallery-dl exited with code ${code}`, files);
}
