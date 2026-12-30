import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream";
import { markDownloaded } from "./download-mark.js";
import { downloadFileName, freeFilePath } from "./download-name.js";
import { lacksHardLinks, moveWithoutLink } from "./hard-links.js";
import { AbortError, PausedError } from "./run.js";
import { BlockedAddressError, HttpError, type SafeFetchOptions, decoder, openFileResponse } from "./safe-fetch.js";
import type { Visitor } from "./visitor.js";

// A link straight to a file, downloaded by the extension itself through `safe-fetch`'s guard: written to
// `<name>.part` in the download folder and renamed once whole, with a note in the job folder that lets a pause, a
// lost connection or a resume go on where it stopped (a Range request checked against the file's ETag or date).
// Worker-safe: nothing here reaches Raycast.

/** The resume note's name in the job folder. */
export const RESUME_NOTE = "file-resume.json";

/** What a run needs to go on from the part another run left. Lives in the job folder, never in the person's. */
export type ResumeNote = {
  schema: 1;
  /** The link as asked for: every request goes there, since a redirect's target may be a signed address that expires. */
  url: string;
  partPath: string;
  finalPath: string;
  /** The whole file's size, when the server said. */
  size?: number;
  /** A strong ETag; a weak one (`W/…`) is no validator for If-Range. */
  etag?: string;
  lastModified?: string;
  /** The transfer was the file's own bytes, not a compressed transfer unpacked on the way: it can be continued. */
  identity: boolean;
};

/** Thrown for an answer that is a web page: a login, an error page, a page about the file. */
export const WEB_PAGE_MESSAGE = "This link answers with a web page, not a file.";
/** The same, where the person can choose to save the page instead (the Download form). */
export const WEB_PAGE_CHOOSE_WEBSITE = `${WEB_PAGE_MESSAGE} Choose Website to save the page.`;
const WEB_PAGE_TYPES = ["text/html", "application/xhtml+xml"];

/** Free space kept on top of what is left to download. */
export const DISK_MARGIN_BYTES = 64 * 1024 * 1024;

/** The waits between tries after a lost connection, in order; the last one repeats. */
export const RECONNECT_WAITS_MS = [2000, 5000, 15_000, 30_000, 60_000];
/** Tries in a row that each brought less than MIN_PROGRESS_BYTES end the trying, as do MAX_RECONNECTS in one run. */
export const TRIES_WITHOUT_PROGRESS = 5;
export const MIN_PROGRESS_BYTES = 1024 * 1024;
export const MAX_RECONNECTS = 20;
/** How long the transfer, or the wait for an answer, may stand still before it is a lost connection. */
export const FILE_IDLE_MS = 30_000;
/** Statuses that a moment later may be answered: tried again. Every other 4xx, 429 included, is not. */
const RETRY_STATUSES = new Set([408, 500, 502, 503, 504]);
/** Network errors that mean the connection was lost or could not be made just now. */
const RETRY_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "ETIMEDOUT",
  "EPIPE",
  "ENETUNREACH",
  "ENETDOWN",
  "EHOSTUNREACH",
  "EHOSTDOWN",
  "EAI_AGAIN",
  "ENOTFOUND",
  "EADDRNOTAVAIL",
  "ERR_STREAM_PREMATURE_CLOSE",
  "UND_ERR_SOCKET",
]);

export type FileProgress = { bytes: number; total?: number };

export type FileDownloadOptions = {
  url: string;
  /** The download folder. */
  folder: string;
  /** Where the resume note is kept (in the job folder). */
  noteFile: string;
  /** A stop: the request ends and the part and the note are removed. */
  signal: AbortSignal;
  /** A pause: the request ends, the part and the note stay, and the download rejects with `PausedError`. */
  pauseSignal?: AbortSignal;
  /** Another worker runs the job now: the request ends and nothing is touched. Rejects with `AbortError`. */
  releaseSignal?: AbortSignal;
  /** For tests and the manual check: how names resolve and which addresses may be reached (see `safe-fetch`). */
  fetch?: Pick<SafeFetchOptions, "resolve" | "allowAddress" | "userAgent">;
  /** The person to ask as once the site has kept the file from a guest. Most files are open: they need no login. */
  visitor?: Visitor;
  /** A wait before the first request (a batch's same-site downloads, F9). Ends at once on a stop or a pause. */
  politeWaitMs?: number;
  /** The part the download writes to, as soon as it exists; undefined once the file has its final name. */
  onPart?: (partPath: string | undefined) => void;
  onName?: (name: string) => void;
  onProgress?: (progress: FileProgress) => void;
  /** Tests make the waits and the idle time short, and the free space checked more often. */
  timing?: { waitsMs?: number[]; idleMs?: number; diskCheckBytes?: number };
  /** Free bytes where `folder` is; undefined when that can't be read. */
  freeBytes?: (folder: string) => Promise<number | undefined>;
  /** Marks the finished file as downloaded from the internet (`markDownloaded`); replaced in tests. */
  mark?: (file: string, url: string) => Promise<void>;
};

/** A transfer that ended before the size the server announced: the connection was lost, not the file finished. */
class BrokenTransferError extends Error {
  constructor() {
    super("The connection was lost before the file was complete.");
    this.name = "BrokenTransferError";
  }
}

/** No byte for the idle time: the connection is taken for lost. */
class StalledError extends Error {
  constructor() {
    super("The download stalled.");
    this.name = "StalledError";
  }
}

/** Not enough room on the folder's disk for what is left of the file (`needed`, when the size is known). */
export class DiskSpaceError extends Error {
  constructor(needed?: number) {
    super(
      needed !== undefined
        ? `Not enough free space for this file: it needs about ${formatMb(needed)} more.`
        : "Not enough free space left on the disk for this file.",
    );
    this.name = "DiskSpaceError";
  }
}

/** The link answered with a web page (a login, an error page, a page about the file) instead of the file. */
export class WebPageAnswerError extends Error {
  constructor() {
    super(WEB_PAGE_MESSAGE);
    this.name = "WebPageAnswerError";
  }
}

function formatMb(bytes: number): string {
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.ceil(bytes / 1024 ** 2)} MB`;
}

/**
 * True for a failure that a moment later may go away: a lost or refused connection, a stall, a busy server. A name
 * that can't be found (`ENOTFOUND`) is that only once some of the file arrived (`started`): offline reads the same,
 * but a mistyped host fails at once instead of after every try.
 */
export function isRetryable(error: unknown, started = true): boolean {
  if (error instanceof BrokenTransferError || error instanceof StalledError) return true;
  if (error instanceof HttpError) return RETRY_STATUSES.has(error.status);
  if (error instanceof BlockedAddressError || error instanceof DiskSpaceError) return false;
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  if (code === "ENOTFOUND") return started;
  if (code && RETRY_CODES.has(code)) return true;
  // Node's own words for a response cut off mid-body.
  return error instanceof Error && (error.message === "aborted" || /socket hang up/i.test(error.message));
}

function readNote(file: string, url: string, folder: string): ResumeNote | undefined {
  try {
    const note = JSON.parse(fs.readFileSync(file, "utf8")) as ResumeNote;
    if (note?.schema !== 1 || note.url !== url) return undefined;
    // Only a part of this download, in its folder, under the name the note gives: a note is never a way to write
    // anywhere else.
    const dir = path.resolve(folder);
    if (path.dirname(path.resolve(note.finalPath)) !== dir) return undefined;
    if (path.resolve(note.partPath) !== `${path.resolve(note.finalPath)}.part`) return undefined;
    return note;
  } catch {
    return undefined;
  }
}

function writeNote(file: string, note: ResumeNote): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(note), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function sizeOf(file: string): number | undefined {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() ? stat.size : undefined;
  } catch {
    return undefined;
  }
}

function removeQuietly(file: string): void {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    /* still locked, or gone */
  }
}

/** True for an answer that someone signed in may get another one instead of: a private file is also "not found". */
function keptFromGuests(error: unknown): boolean {
  return error instanceof WebPageAnswerError || (error instanceof HttpError && [401, 403, 404].includes(error.status));
}

/** `bytes a-b/total` (total may be `*`); undefined when it isn't one. */
export function parseContentRange(
  header: string | undefined,
): { start: number; end: number; total?: number } | undefined {
  const match = /^\s*bytes\s+(\d+)-(\d+)\/(\d+|\*)\s*$/i.exec(header ?? "");
  if (!match) return undefined;
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (end < start) return undefined;
  return { start, end, total: match[3] === "*" ? undefined : Number(match[3]) };
}

/** The validator to send with If-Range: a strong ETag, else Last-Modified. */
function validatorOf(note: ResumeNote): string | undefined {
  return note.etag ?? note.lastModified;
}

/** A wait that ends at once on any of `signals`; rejects then with nothing in particular (the caller looks). */
function wait(ms: number, signals: AbortSignal[]): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signals.some((s) => s.aborted)) return reject(new AbortError());
    const done = () => {
      clearTimeout(timer);
      for (const s of signals) s.removeEventListener("abort", done);
      reject(new AbortError());
    };
    const timer = setTimeout(() => {
      for (const s of signals) s.removeEventListener("abort", done);
      resolve();
    }, ms);
    for (const s of signals) s.addEventListener("abort", done, { once: true });
  });
}

/**
 * Move the finished part to its final name without ever writing over a file: a hard link fails when the name is
 * taken (a file made there meanwhile), and the next free name is used then. On a volume without hard links the name is
 * taken by an empty file first (see `moveWithoutLink`).
 */
function moveIntoPlace(partPath: string, finalPath: string): string {
  const next = () => freeFilePath(path.dirname(finalPath), path.basename(finalPath));
  let target = finalPath;
  for (;;) {
    try {
      fs.linkSync(partPath, target);
      removeQuietly(partPath);
      return target;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (code === "EEXIST") {
        target = next();
        continue;
      }
      if (!lacksHardLinks(error)) throw error;
    }
    if (moveWithoutLink(partPath, target)) return target;
    target = next();
  }
}

async function folderFreeBytes(folder: string): Promise<number | undefined> {
  try {
    const disk = await fsp.statfs(folder);
    return disk.blocks > 0 ? disk.bavail * disk.bsize : undefined;
  } catch {
    return undefined;
  }
}

/**
 * How an attempt ended: the file is whole; the part can't be continued and is asked for again whole; or a clean 206
 * ended where it said it would, short of the file's end (a server that sends a file in capped chunks): ask for more.
 */
type Attempt = "complete" | "restart" | "more";

/** How often, in bytes written, the free space is looked at during a transfer. */
export const DISK_CHECK_BYTES = 64 * 1024 * 1024;

/**
 * Download `o.url` into `o.folder` (see the top of this file). Resolves with the saved file once it is whole and has
 * its final name. Rejects with `AbortError` on a stop (the part and the note removed) or a release (nothing touched),
 * with `PausedError` on a pause (both kept), with `PausedError("interrupted")` when the connection stayed lost after
 * every try and some of the file is in the part (both kept, for a resume), and with the failure otherwise (nothing
 * left behind).
 */
export async function downloadDirectFile(o: FileDownloadOptions): Promise<{ filePath: string; bytes: number }> {
  const waits = o.timing?.waitsMs ?? RECONNECT_WAITS_MS;
  const idleMs = o.timing?.idleMs ?? FILE_IDLE_MS;
  const diskCheckBytes = o.timing?.diskCheckBytes ?? DISK_CHECK_BYTES;
  const freeBytes = o.freeBytes ?? folderFreeBytes;
  // Where the last clean 206 ended when the server named no total: a 416 there means the file is whole.
  let cleanEndAt: number | undefined;
  const signals = [o.signal, o.pauseSignal, o.releaseSignal].filter((s): s is AbortSignal => s !== undefined);
  const link = new URL(o.url);
  let note = readNote(o.noteFile, o.url, o.folder);
  // A part that is gone (removed by hand) leaves nothing to go on from: the download starts over under a free name.
  if (note && sizeOf(note.partPath) === undefined) note = undefined;
  if (note) {
    o.onPart?.(note.partPath);
    o.onName?.(path.basename(note.finalPath));
  }

  const ended = (): Error | undefined => {
    if (o.releaseSignal?.aborted) return new AbortError();
    if (o.signal.aborted) {
      if (note) {
        removeQuietly(note.partPath);
        o.onPart?.(undefined);
      }
      removeQuietly(o.noteFile);
      return new AbortError();
    }
    if (o.pauseSignal?.aborted) return new PausedError();
    return undefined;
  };
  const fail = (error: unknown): unknown => {
    if (note) {
      removeQuietly(note.partPath);
      o.onPart?.(undefined);
    }
    removeQuietly(o.noteFile);
    return error;
  };

  // Ask once with Range; when the answer cannot be continued (a changed file, a range elsewhere) once more without.
  let fresh = false;
  // The last answer was a clean 206 of a file the server sends in capped chunks: the next one is asked for at once.
  let inChunks = false;
  // Set once a guest was refused and the person's browser has cookies for the link's site.
  let visitor: Visitor | undefined;

  const attempt = async (onBytes: (n: number) => void): Promise<Attempt> => {
    const have = note ? (sizeOf(note.partPath) ?? 0) : 0;
    // Gone on from only with a validator, which tells that the file is still the one the part holds: a changed file can
    // have the same size, and the two would be spliced. Without one it is downloaded again from the start, except for
    // the next chunk of a capped transfer, which can't be had whole.
    const ranged =
      !fresh && note !== undefined && note.identity && have > 0 && (validatorOf(note) !== undefined || inChunks);
    inChunks = false;
    const controller = new AbortController();
    let stalled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        stalled = true;
        controller.abort();
      }, idleMs);
    };
    const stop = () => controller.abort();
    for (const s of signals) s.addEventListener("abort", stop);
    if (signals.some((s) => s.aborted)) controller.abort();
    let handle: fsp.FileHandle | undefined;
    let body: import("node:stream").Readable | undefined;
    try {
      arm();
      let response;
      try {
        response = await openFileResponse(
          o.url,
          { ...o.fetch, ...(visitor ? { visitor: { headers: visitor.headers.bind(visitor) } } : {}) },
          controller.signal,
          ranged && note ? { range: `bytes=${have}-`, ifRange: validatorOf(note) } : {},
        );
      } catch (error) {
        if (error instanceof HttpError && error.status === 416 && ranged && note) {
          // Asked for bytes past the end: the part is the whole file when it is as long as the file was (or, with
          // no size ever named, when the last clean 206 ended exactly there).
          if (note.size !== undefined) return have === note.size ? "complete" : "restart";
          return cleanEndAt === have ? "complete" : "restart";
        }
        throw error;
      }
      body = response.body;
      const type = response.contentType.split(";")[0].trim().toLowerCase();
      if (WEB_PAGE_TYPES.includes(type)) throw new WebPageAnswerError();
      if (response.status !== 200 && response.status !== 206) {
        throw new HttpError(response.status, response.url.hostname);
      }

      const etag = String(response.headers.etag ?? "").trim();
      const strongEtag = etag && !/^W\//i.test(etag) ? etag : undefined;
      const lastModified = String(response.headers["last-modified"] ?? "").trim() || undefined;
      let offset = 0;
      let total: number | undefined;
      // A 206's own length: fewer bytes than that is a broken transfer, whatever the total says.
      let expected: number | undefined;
      if (response.status === 206) {
        const range = parseContentRange(String(response.headers["content-range"] ?? ""));
        if (!range) {
          if (ranged) return "restart";
          throw new Error("The server sent part of a file it wasn't asked for.");
        }
        if (!ranged) {
          if (range.start !== 0) throw new Error("The server sent part of a file it wasn't asked for.");
        } else if (range.start !== have) {
          return "restart";
        } else if (note && !validatorOf(note) && (range.total === undefined || range.total !== note.size)) {
          // Nothing tells this file from the one the part holds but its size: another size is another file.
          return "restart";
        } else if (
          note &&
          // A 206 has to name the ETag the whole file would have: one without it says nothing about the version.
          ((note.etag !== undefined && strongEtag !== note.etag) ||
            (lastModified !== undefined && note.lastModified !== undefined && lastModified !== note.lastModified) ||
            (range.total !== undefined && note.size !== undefined && range.total !== note.size))
        ) {
          // A server that ignores If-Range sends the rest of another version: appending it would make a file that
          // is neither. Its own validator or size gives it away.
          return "restart";
        }
        offset = range.start;
        total = range.total ?? note?.size;
        expected = range.end - range.start + 1;
      }

      const encoding = String(response.headers["content-encoding"] ?? "")
        .trim()
        .toLowerCase();
      // The name decides whether a gzip transfer is the file itself: `data.tar.gz` sent as "gzip" is not unpacked.
      const name = note
        ? path.basename(note.finalPath)
        : downloadFileName({
            disposition: response.headers["content-disposition"],
            answered: response.url,
            link,
            contentType: response.contentType,
          });
      const gzipFile = /\.(gz|tgz)$/i.test(name) && (encoding === "gzip" || encoding === "x-gzip");
      const unzip = gzipFile ? undefined : decoder(encoding);
      // A transfer unpacked on the way can't be continued: its bytes on disk aren't the server's.
      if (unzip && offset > 0) return "restart";
      if (response.status === 200) {
        const length = Number(response.headers["content-length"]);
        total = !unzip && Number.isFinite(length) && length >= 0 ? length : undefined;
      }

      if (!note) {
        // The part is created exclusively under a name nothing has: never over a file that is there.
        for (;;) {
          const finalPath = freeFilePath(o.folder, name);
          const partPath = `${finalPath}.part`;
          try {
            handle = await fsp.open(partPath, "wx");
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
            throw error;
          }
          note = { schema: 1, url: o.url, partPath, finalPath, identity: !unzip };
          o.onPart?.(partPath);
          o.onName?.(path.basename(finalPath));
          break;
        }
      } else {
        handle = await fsp.open(note.partPath, offset === 0 ? "w" : "a");
      }

      if (total !== undefined) {
        const free = await freeBytes(o.folder);
        const needed = total - offset + DISK_MARGIN_BYTES;
        if (free !== undefined && free < needed) throw new DiskSpaceError(total - offset);
      }

      note = { ...note, size: total, etag: strongEtag, lastModified, identity: !unzip };
      writeNote(o.noteFile, note);
      fresh = false;

      // A body cut off, or ended by a stop or a stall, ends the unpacking with it: it would wait for more forever.
      const stream = unzip ? pipeline(response.body, unzip, () => undefined) : response.body;
      if (unzip) {
        const end = () => unzip.destroy(Object.assign(new Error("aborted"), { code: "ECONNRESET" }));
        if (controller.signal.aborted) end();
        else controller.signal.addEventListener("abort", end, { once: true });
      }
      let bytes = offset;
      // Other things fill a disk too, and a file of unknown size was never checked: looked at as it grows.
      let sinceCheck = 0;
      try {
        for await (const chunk of stream) {
          if (controller.signal.aborted) throw new AbortError();
          await handle.write(chunk as Buffer);
          bytes += (chunk as Buffer).length;
          sinceCheck += (chunk as Buffer).length;
          onBytes((chunk as Buffer).length);
          o.onProgress?.({ bytes, total });
          if (sinceCheck >= diskCheckBytes) {
            sinceCheck = 0;
            const free = await freeBytes(o.folder);
            if (free !== undefined && free < DISK_MARGIN_BYTES) {
              throw new DiskSpaceError(total !== undefined ? total - bytes : undefined);
            }
          }
          arm();
        }
      } finally {
        unzip?.destroy();
      }
      await handle.close();
      handle = undefined;
      if (expected !== undefined && bytes - offset < expected) throw new BrokenTransferError();
      if (total !== undefined && bytes < total) {
        // A 206 that ended cleanly where it said it would, short of the end: the server sends the file in chunks.
        if (expected !== undefined) return "more";
        throw new BrokenTransferError();
      }
      if (total !== undefined && bytes > total) {
        throw new Error("The server sent more of the file than it said it would. Nothing was kept.");
      }
      if (expected !== undefined && total === undefined) {
        // No total named: whole only once a request past this point answers 416.
        cleanEndAt = bytes;
        return "more";
      }
      return "complete";
    } catch (error) {
      if (stalled) throw new StalledError();
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
      for (const s of signals) s.removeEventListener("abort", stop);
      body?.destroy();
      await handle?.close().catch(() => undefined);
    }
  };

  try {
    if (o.politeWaitMs && o.politeWaitMs > 0 && !note) await wait(o.politeWaitMs, signals);
  } catch {
    throw ended() ?? new AbortError();
  }

  let triesInRow = 0;
  let reconnects = 0;
  let lastError: unknown;
  for (;;) {
    const stop = ended();
    if (stop) throw stop;
    let gained = 0;
    let outcome: Attempt;
    try {
      outcome = await attempt((n) => (gained += n));
    } catch (error) {
      const stop = ended();
      if (stop) throw stop;
      if (!visitor && o.visitor && keptFromGuests(error)) {
        const signedIn = await o.visitor.signedIn(link, AbortSignal.any(signals)).catch(() => false);
        if (signedIn) visitor = o.visitor;
        // Asked again, or, after a stop, ended by the loop's own check.
        if (signedIn || signals.some((s) => s.aborted)) continue;
      }
      const started = note !== undefined && (sizeOf(note.partPath) ?? 0) > 0;
      if (!isRetryable(error, started)) throw fail(error);
      lastError = error;
      triesInRow = gained >= MIN_PROGRESS_BYTES ? 1 : triesInRow + 1;
      if (triesInRow > TRIES_WITHOUT_PROGRESS || reconnects >= MAX_RECONNECTS) {
        // U2: what arrived stays for a resume; with nothing downloaded there is nothing to go on from.
        if (note && (sizeOf(note.partPath) ?? 0) > 0) throw new PausedError("interrupted");
        throw fail(lastError);
      }
      reconnects++;
      try {
        await wait(waits[Math.min(triesInRow - 1, waits.length - 1)], signals);
      } catch {
        throw ended() ?? new AbortError();
      }
      continue;
    }
    if (outcome === "more") {
      inChunks = true;
      // A capped chunk that brought enough goes on at once and is no lost connection. A tiny one counts as a try, so
      // a server that sends a few bytes at a time still ends the trying.
      if (gained >= MIN_PROGRESS_BYTES) {
        triesInRow = 0;
        continue;
      }
      triesInRow++;
      if (triesInRow > TRIES_WITHOUT_PROGRESS || reconnects >= MAX_RECONNECTS) {
        if (note && (sizeOf(note.partPath) ?? 0) > 0) throw new PausedError("interrupted");
        throw fail(new BrokenTransferError());
      }
      reconnects++;
      try {
        await wait(waits[Math.min(triesInRow - 1, waits.length - 1)], signals);
      } catch {
        throw ended() ?? new AbortError();
      }
      continue;
    }
    if (outcome === "restart") {
      // The part can't be continued: it is emptied and the file asked for whole, once.
      if (fresh) throw fail(new Error("The server's answers to a resumed download didn't fit together."));
      fresh = true;
      if (note) {
        try {
          fs.truncateSync(note.partPath, 0);
        } catch {
          /* opened for writing from the start anyway */
        }
      }
      continue;
    }
    // Whole: checked against the size the server named, then given its final name.
    const current = note as ResumeNote;
    const size = sizeOf(current.partPath) ?? 0;
    if (current.size !== undefined && size !== current.size) {
      throw fail(new Error("The file on disk isn't the size the server said. Nothing was kept."));
    }
    const filePath = moveIntoPlace(current.partPath, current.finalPath);
    o.onPart?.(undefined);
    removeQuietly(o.noteFile);
    await (o.mark ?? markDownloaded)(filePath, o.url);
    return { filePath, bytes: size };
  }
}
