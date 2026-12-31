import { execFile } from "child_process";
import { promisify } from "util";
import { existsSync } from "fs";
import { join } from "path";
import { environment, showToast, Toast } from "@raycast/api";
import {
  DownloadRecord,
  createDownload,
  isActive,
  isStillWaiting,
  listDownloads,
  runDownload,
} from "./downloads";

export const execFileAsync = promisify(execFile);

const ZLIB_PATH_CANDIDATES = ["/opt/homebrew/bin/zlib", "/usr/local/bin/zlib"];

export function resolveZlibPath(configuredPath: string): string {
  if (configuredPath) return configuredPath;
  if (process.platform === "win32") return "zlib.exe";
  return ZLIB_PATH_CANDIDATES.find((path) => existsSync(path)) ?? "zlib";
}

export function truncate(text: string, max = 40): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const DEFAULT_WEBSITE_DOMAIN = "https://z-library.sk";

function toOrigin(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    return new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    ).origin;
  } catch {
    return undefined;
  }
}

/**
 * Builds the Z-Library website's own search URL for a query. The CLI can be
 * logged in to a backend whose index differs from the website's, so this lets
 * users reach results the CLI search doesn't return. Domain preference order:
 * the user's Domain Override, then the domain of a result we already have,
 * then a default.
 */
export function websiteSearchUrl(
  query: string,
  configuredDomain?: string,
  sampleBookUrl?: string,
  fileFormats: string[] = [],
  language = "",
): string {
  const origin =
    toOrigin(configuredDomain ?? "") ??
    toOrigin(sampleBookUrl ?? "") ??
    DEFAULT_WEBSITE_DOMAIN;
  const params = new URLSearchParams();
  for (const format of fileFormats) params.append("extensions[]", format);
  if (language) params.append("languages[]", language.toLowerCase());
  const queryString = params.toString();
  return `${origin}/s/${encodeURIComponent(query.trim())}${queryString ? `?${queryString}` : ""}`;
}

/**
 * Parses the File Formats preference ("epub, PDF, .mobi") into lowercase
 * extensions without dots or duplicates. An empty list means any format.
 */
export function parseFileFormats(raw?: string): string[] {
  const formats = (raw ?? "")
    .split(/[\s,;]+/)
    .map((format) => format.trim().replace(/^\./, "").toLowerCase())
    .filter(Boolean);
  return [...new Set(formats)];
}

/** One `--ext` flag per format, for `zlib search`. */
export function fileFormatArgs(fileFormats: string[]): string[] {
  return fileFormats.flatMap((format) => ["--ext", format]);
}

/**
 * True if the book is in one of the allowed formats (or no formats are set).
 * Books with an unknown format are left out when a filter is set, so a
 * format the user excluded can't slip through.
 */
export function matchesFileFormats(book: Book, fileFormats: string[]): boolean {
  if (fileFormats.length === 0) return true;
  const extension = book.extension?.trim().replace(/^\./, "").toLowerCase();
  return !!extension && fileFormats.includes(extension);
}

/** Languages offered in the search dropdown; names as `zlib search` takes them. */
export const LANGUAGES = [
  "English",
  "German",
  "French",
  "Spanish",
  "Italian",
  "Portuguese",
  "Russian",
  "Chinese",
  "Japanese",
  "Korean",
  "Arabic",
  "Hindi",
  "Turkish",
  "Dutch",
  "Polish",
  "Latin",
  "Greek",
];

/**
 * A book's languages, capitalized. Some editions list several
 * ("German, italian") and some list none.
 */
export function bookLanguages(book: Book): string[] {
  return (book.language ?? "")
    .split(/[,;/]+/)
    .map((language) => language.trim())
    .filter(Boolean)
    .map((language) => language[0].toUpperCase() + language.slice(1));
}

/** True if no language is chosen or the book is in that language. */
export function matchesLanguage(book: Book, language: string): boolean {
  return !language || bookLanguages(book).includes(language);
}

export function buildExecEnv(zlibDomain?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (zlibDomain) env.ZLIB_DOMAIN = zlibDomain;
  return env;
}

export interface Book {
  id: string;
  hash?: string;
  url: string;
  name: string;
  authors?: string[];
  year?: string;
  extension?: string;
  language?: string;
  size?: string;
  rating?: string;
}

export interface QueueItem extends Book {
  downloaded: boolean;
  queuedAt: number;
}

export const QUEUE_STORAGE_KEY = "download-queue";

export function downloadsDir(): string {
  return join(environment.supportPath, "downloads");
}

/** Downloads one book, tracked so it shows up in the Downloads command. */
export async function downloadBook(
  zlibPath: string,
  book: Book,
  downloadDir: string,
  execEnv: NodeJS.ProcessEnv,
  record?: DownloadRecord,
): Promise<string> {
  const dir = downloadsDir();
  if (!record && isActive(dir, book.id)) {
    throw new Error("This book is already downloading.");
  }
  return runDownload(
    dir,
    record ?? createDownload(dir, book),
    zlibPath,
    downloadDir,
    execEnv,
  );
}

/** Calls `onPercent` while the CLI reports progress; returns a stop function. */
function watchProgress(
  bookId: string,
  onPercent: (percent: number) => void,
): () => void {
  const timer = setInterval(() => {
    const active = listDownloads(downloadsDir()).find(
      (d) => d.bookId === bookId && d.status === "downloading",
    );
    if (active?.percent !== undefined) onPercent(active.percent);
  }, 1000);
  return () => clearInterval(timer);
}

/** Downloads one book with a progress toast. Resolves true if it was saved. */
export async function downloadWithToast(
  zlibPath: string,
  book: Book,
  downloadDir: string,
  execEnv: NodeJS.ProcessEnv,
): Promise<boolean> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Downloading ${truncate(book.name)}`,
    message: "Starting…",
  });
  const stopWatching = watchProgress(book.id, (percent) => {
    toast.message = `${percent}%`;
  });

  try {
    await downloadBook(zlibPath, book, downloadDir, execEnv);
    toast.style = Toast.Style.Success;
    toast.title = "Downloaded";
    toast.message = book.name;
    return true;
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = "Download failed";
    toast.message = err instanceof Error ? err.message : String(err);
    return false;
  } finally {
    stopWatching();
  }
}

export interface BulkDownloadResult {
  book: Book;
  success: boolean;
  error?: string;
}

/**
 * Downloads books one at a time (sequential, not parallel — kinder to
 * Z-Library's rate limits) while keeping a single progress toast updated.
 * Calls `onEachResult` right after each book settles, so callers can persist
 * per-item state (e.g. marking a queue entry as downloaded) incrementally
 * rather than only at the very end.
 */
export async function runBulkDownload(
  books: Book[],
  options: {
    zlibPath: string;
    downloadDir: string;
    execEnv: NodeJS.ProcessEnv;
    onEachResult?: (result: BulkDownloadResult) => void;
  },
): Promise<BulkDownloadResult[]> {
  const { zlibPath, downloadDir, execEnv, onEachResult } = options;
  const results: BulkDownloadResult[] = [];

  if (books.length === 0) return results;

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Downloading 1 of ${books.length}`,
    message: truncate(books[0].name),
  });

  // List every book as waiting up front, so the Downloads command shows the
  // whole batch and lets individual books be cancelled before they start.
  const dir = downloadsDir();
  const batchId = `batch-${Date.now()}`;
  const records = books.map((book) =>
    isActive(dir, book.id) ? undefined : createDownload(dir, book, batchId),
  );

  for (let i = 0; i < books.length; i++) {
    const book = books[i];
    const record = records[i];
    toast.title = `Downloading ${i + 1} of ${books.length}`;
    toast.message = truncate(book.name);

    let result: BulkDownloadResult;
    const stopWatching = watchProgress(book.id, (percent) => {
      toast.message = `${percent}% · ${truncate(book.name)}`;
    });
    try {
      if (!record) throw new Error("This book is already downloading.");
      if (!isStillWaiting(dir, record.key)) throw new Error("Canceled");
      await downloadBook(zlibPath, book, downloadDir, execEnv, record);
      result = { book, success: true };
    } catch (err) {
      result = {
        book,
        success: false,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      stopWatching();
    }
    results.push(result);
    onEachResult?.(result);
  }

  const succeeded = results.filter((r) => r.success).length;
  const failed = results.length - succeeded;

  if (failed === 0) {
    toast.style = Toast.Style.Success;
    toast.title = `Downloaded ${succeeded} book${succeeded === 1 ? "" : "s"}`;
    toast.message = "";
  } else {
    toast.style = Toast.Style.Failure;
    toast.title = `Downloaded ${succeeded}, failed ${failed}`;
    toast.message = results.find((r) => !r.success)?.error ?? "";
  }

  return results;
}
