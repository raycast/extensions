// Show Disk Growth by bucket (DZG-965). Yukun, 2026-11-23: "Yes, plan for 1.2.6", then the same day: build it now, on
// the data Mint keeps today. This reads Mint's folder history; Mint's own `disk.growth` answer replaces this read in
// 1.2.6 (docs/decisions/scan-engine.md, "For 1.2.6: growth recorded at every Scan…").
//
// `folder-shape-history.jsonl` (FolderShape.swift, `FolderShapeHistory`): one line a Scan with every folder of 16 MiB
// and up in the home folder and /private/tmp, as `path → [KiB, files, last use, last write]`. A key line holds every
// folder; the lines between hold only what changed, `gone` takes a folder out and `unmeasured` names one Mint could not
// read. Keys are sorted, so a line starts with `{"at":<seconds>`. Mint keeps 400 days and about 64 MB (81 MB on
// Yukun's Mac, 2026-11-23).
//
// A folder Mint could not read (`unmeasured`: an unreadable folder, what lies under it and every folder above it) is
// unknown, never gone: it keeps the size Mint last read, so it neither grows by its whole size when it is read again nor
// reads "Gone since the last Scan" while it cannot be (review 12-03 C-F6). Mint leaves such a folder out of its key
// lines too and writes no `unmeasured` there (FolderShapeHistory.swift `append`), so a folder unread before a key line
// and missing from it keeps that size as well.
//
// Bounded: the file is read from its end back to the key line before the last `LINE_DAYS` days, then forward from
// there one line at a time, keeping one value per folder per day for those days. Memory follows the folders of one
// reading and the days kept, not the file's length; time follows the readings of those days.
//
// Sizes are kept as Mint writes them, KiB in an Int64 (`FolderShapeHistory.Line.u`): a `Float64Array` holds every
// whole number up to 2^53 KiB exactly, so a folder over 2 TiB keeps its size (an `Int32Array` capped it at 2 TiB, review
// 12-03 X-F3). It costs 8 bytes a folder a day: 30 days of the 10x-folders fixture (142,860 folders) is 34 MB, 17 MB
// more than before; `GROWTH_SCALE=full npm test` holds the stated bound.

import { open } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";

/** How many days a part's line covers. */
export const LINE_DAYS = 30;
const CHUNK = 1 << 20;
const KEY = Buffer.from('"key":true');
/** Bytes kept from the chunk to the right: enough for a line's `{"at":<seconds>` and a key token split in two. */
const CARRY = 64;

export type FolderHistory = {
  /** Local midnight of each day kept, oldest first; the last is the newest reading's day. */
  days: number[];
  /** Each day's last reading (ms). */
  readAt: number[];
  /** Every folder seen in the days kept; its index is its id in `kib`. */
  paths: string[];
  /**
   * Per day, each folder's size in KiB, or -1 where it was not there (under Mint's floor, or gone). A folder Mint could
   * not read that day holds the size it last read.
   */
  kib: Float64Array[];
  /** The newest reading (ms). */
  newestAt: number;
  /** Lines replayed, and lines that did not decode (skipped, never fatal). */
  readings: number;
  skipped: number;
  /** Bytes read forward (the backward scan reads the same bytes once more). */
  bytesRead: number;
};

export type HistoryRead =
  | { status: "ok"; history: FolderHistory }
  /** No file, or one without a whole line: Mint has not recorded a Scan here yet. */
  | { status: "missing" }
  | { status: "unreadable"; message: string };

export function localDay(ms: number): number {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** `days` days before `day` (a local midnight), across daylight-saving changes. */
export function daysBefore(day: number, days: number): number {
  const date = new Date(day);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - days).getTime();
}

function atOf(head: Buffer): number | undefined {
  const match = /^\{"at":(\d+)/.exec(head.toString("latin1", 0, Math.min(head.length, 40)));
  return match ? Number(match[1]) : undefined;
}

/**
 * Where to start reading: the key line at or before the first day kept, found from the file's end. Returns the
 * newest reading's time too. Reads only the bytes between that line and the end.
 */
async function startOf(
  handle: FileHandle,
  size: number,
  lineDays: number,
  chunk: number,
): Promise<{ offset: number; newestAt: number } | undefined> {
  let pos = size;
  let carry = Buffer.alloc(0);
  let openKey = false;
  let newestAt: number | undefined;
  let since: number | undefined;
  while (pos > 0) {
    const chunkStart = Math.max(0, pos - chunk);
    const buf = Buffer.alloc(pos - chunkStart);
    const { bytesRead } = await handle.read(buf, 0, buf.length, chunkStart);
    if (bytesRead !== buf.length) throw new Error("folder history changed while it was read");
    // A key token split between this chunk and the one to its right belongs to the line open at this chunk's end.
    const seam = carry.length ? Buffer.concat([buf.subarray(Math.max(0, buf.length - KEY.length)), carry]) : undefined;
    let segEnd = buf.length;
    let from = buf.length - 1;
    for (;;) {
      const nl = from >= 0 ? buf.lastIndexOf(10, from) : -1;
      const segStart = nl + 1;
      if (buf.subarray(segStart, segEnd).indexOf(KEY) >= 0) openKey = true;
      if (seam && segEnd === buf.length && nl < buf.length - KEY.length && seam.indexOf(KEY) >= 0) openKey = true;
      if (nl < 0 && chunkStart > 0) break; // the open line goes on to the left
      // A whole line starts at `segStart` (or the file starts here).
      const start = chunkStart + segStart;
      const head =
        segStart + 40 <= buf.length || !carry.length
          ? buf.subarray(segStart, segStart + 40)
          : Buffer.concat([buf.subarray(segStart), carry]);
      if (start < size && head.length && head[0] !== 10) {
        const at = atOf(head);
        if (at !== undefined) {
          if (newestAt === undefined) {
            newestAt = at * 1000;
            since = daysBefore(localDay(newestAt), lineDays - 1);
          }
          if (openKey && since !== undefined && at * 1000 < since) return { offset: start, newestAt };
        }
      }
      openKey = false;
      if (nl < 0) break;
      segEnd = nl;
      from = nl - 1;
    }
    // Only the open line's first bytes: a key token on the line after it is not this line's.
    const firstNl = buf.indexOf(10);
    carry = Buffer.from(buf.subarray(0, Math.min(CARRY, firstNl >= 0 ? firstNl : buf.length)));
    pos = chunkStart;
  }
  return newestAt === undefined ? undefined : { offset: 0, newestAt };
}

type Line = { at?: unknown; key?: unknown; u?: unknown; gone?: unknown; unmeasured?: unknown };

/**
 * Mint's folder history for the last `lineDays` days, one value per folder per day (the day's last reading). A line
 * that does not decode is skipped and counted. A missing file is `missing`; any other failure is `unreadable`.
 */
export async function readFolderHistory(
  file: string,
  /** `chunkBytes`: the size of each read, for tests that put every boundary in a different place (at least 64). */
  options: {
    lineDays?: number;
    signal?: AbortSignal;
    chunkBytes?: number;
    /** The folders to keep, for a reader of a few (AI Agents): the rest are read past and hold no memory. */
    only?: (path: string) => boolean;
  } = {},
): Promise<HistoryRead> {
  const lineDays = options.lineDays ?? LINE_DAYS;
  const chunk = Math.max(CARRY, options.chunkBytes ?? CHUNK);
  let handle: FileHandle;
  try {
    handle = await open(file, "r");
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return { status: "missing" };
    return { status: "unreadable", message: (error as Error)?.message ?? String(error) };
  }
  try {
    const { size } = await handle.stat();
    const start = await startOf(handle, size, lineDays, chunk);
    if (!start) return { status: "missing" };
    const firstDay = daysBefore(localDay(start.newestAt), lineDays - 1);

    const ids = new Map<string, number>();
    const paths: string[] = [];
    const cur: number[] = [];
    /** 1 for a folder Mint could not read at its last reading: it keeps the size it last read. */
    const unread: number[] = [];
    const idOf = (path: string) => {
      let id = ids.get(path);
      if (id === undefined) {
        id = paths.length;
        ids.set(path, id);
        paths.push(path);
        cur.push(-1);
        unread.push(0);
      }
      return id;
    };
    const days: number[] = [];
    const readAt: number[] = [];
    const kib: Float64Array[] = [];
    let day: number | undefined;
    let lastAt = 0;
    const close = () => {
      if (day === undefined || day < firstDay) return;
      days.push(day);
      readAt.push(lastAt);
      kib.push(Float64Array.from(cur));
    };

    let readings = 0;
    let skipped = 0;
    const take = (text: string) => {
      if (!text) return;
      let line: Line;
      try {
        line = JSON.parse(text) as Line;
      } catch {
        skipped += 1;
        return;
      }
      if (typeof line.at !== "number" || !line.u || typeof line.u !== "object") {
        skipped += 1;
        return;
      }
      const at = line.at * 1000;
      const lineDay = localDay(at);
      if (day !== undefined && lineDay !== day) close();
      day = lineDay;
      lastAt = at;
      readings += 1;
      const units = line.u as Record<string, unknown>;
      // A key line holds every folder Mint could read; one it could not read is left out and keeps its last size.
      if (line.key === true) for (let id = 0; id < cur.length; id += 1) if (!unread[id]) cur[id] = -1;
      for (const path in units) {
        if (options.only && !options.only(path)) continue;
        const row = units[path];
        if (Array.isArray(row) && typeof row[0] === "number" && Number.isFinite(row[0])) {
          const id = idOf(path);
          cur[id] = Math.max(row[0], 0);
          unread[id] = 0;
        }
      }
      if (line.key !== true) {
        for (const [list, gone] of [
          [line.gone, true],
          [line.unmeasured, false],
        ] as const) {
          if (!Array.isArray(list)) continue;
          for (const path of list) {
            const id = typeof path === "string" ? ids.get(path) : undefined;
            if (id === undefined) continue;
            if (gone) {
              cur[id] = -1;
              unread[id] = 0;
            } else if (cur[id] >= 0) {
              unread[id] = 1;
            }
          }
        }
      }
    };
    // Forward from the key line, one line at a time; a line may span many chunks. Each line is decoded once, from its
    // own bytes: a newline never sits inside a character.
    let pos = start.offset;
    let pending: Buffer[] = [];
    for (;;) {
      if (options.signal?.aborted) throw new Error("ended");
      const buf = Buffer.allocUnsafe(chunk);
      const { bytesRead: n } = await handle.read(buf, 0, chunk, pos);
      if (n === 0) break;
      pos += n;
      let lineStart = 0;
      for (;;) {
        const nl = buf.indexOf(10, lineStart);
        if (nl < 0 || nl >= n) break;
        if (pending.length) {
          pending.push(buf.subarray(lineStart, nl));
          take(Buffer.concat(pending).toString("utf8"));
          pending = [];
        } else {
          take(buf.toString("utf8", lineStart, nl));
        }
        lineStart = nl + 1;
      }
      if (lineStart < n) pending.push(buf.subarray(lineStart, n));
    }
    if (pending.length) take(Buffer.concat(pending).toString("utf8"));
    close();
    if (!readings) return { status: "missing" };
    return {
      status: "ok",
      history: { days, readAt, paths, kib, newestAt: start.newestAt, readings, skipped, bytesRead: pos - start.offset },
    };
  } catch (error) {
    return { status: "unreadable", message: (error as Error)?.message ?? String(error) };
  } finally {
    await handle.close().catch(() => undefined);
  }
}
