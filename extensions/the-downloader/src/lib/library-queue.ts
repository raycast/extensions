import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { isYouTube } from "./detect.js";
import type { DownloadKind } from "./download-session.js";
import { withFileLock } from "./file-lock.js";
import { describeJobOutcome } from "./job-outcome.js";
import type { JobResult, JobSpec, TranscriptValue, WebsiteValue } from "./jobs/files.js";
import { ageMs, readJson, writeJsonAtomic } from "./jobs/files.js";
import { LibraryItem, libraryId, readItem, saveItem } from "./library.js";
import type { FileText, ReadContext } from "./library-text.js";
import type { LocalOrder } from "./local-transcript.js";
import { AbortError } from "./run.js";
import type { VideoDownloadResult } from "./ytdlp.js";

// What waits to be read into the library, and who reads it: a process of its own, started by whoever adds something,
// that takes one file after another and leaves when none is left. It works on after Raycast is closed, one at a time
// and with a low priority, and what it was at when the computer went off is read again. Worker-safe: no Raycast here.

/** What reading needs, written by the commands from the preferences for the processes that have none. */
export type LibrarySettings = {
  schema: 1;
  /** Library: Make Downloads Searchable. */
  on: boolean;
  worker: { path: string; execPath?: string };
  tools: {
    ytdlPath: string;
    ffmpegPath: string;
    ffprobePath: string;
    denoPath: string;
    forceIpv4: boolean;
    idleMs: number;
    useConfig?: boolean;
  };
  /** The speech recognition on this computer; undefined when it isn't to be used. */
  local?: LocalOrder;
};

export type LibraryOrder = Pick<LibraryItem, "filePath" | "kind"> &
  Partial<Pick<LibraryItem, "title" | "url" | "uploader" | "thumbnail" | "duration" | "at">>;
type WaitingOrder = LibraryOrder & { schema: 1; at: number; addedAt: number; tries?: number };

const settingsFile = (root: string) => path.join(root, "settings.json");
const stateFile = (root: string) => path.join(root, "state.json");
const queueDir = (root: string) => path.join(root, "queue");
const orderFile = (root: string, id: string) => path.join(queueDir(root), `${id}.json`);

export function readLibrarySettings(root: string): LibrarySettings | undefined {
  return readJson<LibrarySettings>(settingsFile(root));
}

export function writeLibrarySettings(root: string, settings: LibrarySettings): void {
  if (JSON.stringify(readLibrarySettings(root)) === JSON.stringify(settings)) return;
  // Never made only to say that it is off.
  if (!settings.on && !fs.existsSync(root)) return;
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  writeJsonAtomic(settingsFile(root), settings);
}

/** A YouTube video's own link, from the id its file name ends with ("Title (jNQXAC9IVRw).mp4"). */
function linkFromName(listUrl: string, filePath: string): { url: string; title: string } | undefined {
  if (!isYouTube(listUrl)) return undefined;
  const match = /^(.*\S)\s*[([]([\w-]{11})[)\]]$/.exec(path.basename(filePath, path.extname(filePath)));
  return match ? { url: `https://www.youtube.com/watch?v=${match[2]}`, title: match[1] } : undefined;
}

const LIBRARY_KINDS: DownloadKind[] = ["video", "audio", "website", "transcript", "file"];

/** The files a finished job saved that have words in them. */
export function ordersOf(
  spec: JobSpec,
  result: Pick<JobResult, "outcome" | "snapshot" | "savedCount" | "finishedAt">,
): LibraryOrder[] {
  const { outcome, snapshot, finishedAt: at } = result;
  if (!outcome.ok || !LIBRARY_KINDS.includes(snapshot.kind)) return [];
  const { kind } = snapshot;
  if (spec.kind === "video") {
    const { files } = outcome.value as VideoDownloadResult;
    if (files.length > 1) {
      return files.map((filePath) => ({ filePath, kind, at, ...linkFromName(spec.init.url, filePath) }));
    }
  }
  const { filePath, status } = describeJobOutcome(spec, result);
  if (status !== "done" || !filePath) return [];
  const { title = (outcome.value as Partial<WebsiteValue & TranscriptValue>).title, meta, url } = snapshot;
  return [
    {
      filePath,
      kind,
      at,
      url,
      ...(title ? { title } : {}),
      ...(meta?.uploader ? { uploader: meta.uploader } : {}),
      ...(meta?.thumbnail ? { thumbnail: meta.thumbnail } : {}),
      ...(meta?.duration ? { duration: meta.duration } : {}),
    },
  ];
}

/**
 * Have files read into the library, when it is on. `skipKnown`: not the ones that are in it already. How many were
 * added; the reader is still to be started (`startReader`).
 */
export function offerFiles(root: string, orders: LibraryOrder[], o: { skipKnown?: boolean } = {}): number {
  if (!readLibrarySettings(root)?.on) return 0;
  const added = new Set<string>();
  for (const order of orders) {
    const id = libraryId(order.filePath);
    if (added.has(id) || (o.skipKnown && (readItem(root, id) || fs.existsSync(orderFile(root, id))))) continue;
    if (!fs.statSync(order.filePath, { throwIfNoEntry: false })?.isFile()) continue;
    fs.mkdirSync(queueDir(root), { recursive: true, mode: 0o700 });
    const now = Date.now();
    writeJsonAtomic(orderFile(root, id), {
      schema: 1,
      ...order,
      at: order.at ?? now,
      addedAt: now + added.size / 1_000,
    } satisfies WaitingOrder);
    added.add(id);
  }
  return added.size;
}

/** What waits to be read, in order. */
export function waiting(root: string): (LibraryOrder & { id: string })[] {
  let names: string[];
  try {
    names = fs.readdirSync(queueDir(root));
  } catch {
    return [];
  }
  return names
    .filter((name) => /^[0-9a-f]{24}\.json$/.test(name))
    .map((name) => ({ id: name.slice(0, 24), order: readJson<WaitingOrder>(path.join(queueDir(root), name)) }))
    .flatMap(({ id, order }) => (order ? [{ ...order, id }] : []))
    .sort((a, b) => a.addedAt - b.addedAt);
}

export const waitingCount = (root: string) => waiting(root).length;

/** Leave out everything that still waits. */
export function clearWaiting(root: string): void {
  fs.rmSync(queueDir(root), { recursive: true, force: true });
}

export type LibraryState = { title: string; stage: string; percent?: number; left: number };

const BEAT_MS = 3_000;

/** What is being read now; undefined when nothing is. */
export function libraryState(root: string): LibraryState | undefined {
  const age = ageMs(stateFile(root));
  if (age === undefined || age > 5 * BEAT_MS) return undefined;
  return readJson<LibraryState & { schema: 1 }>(stateFile(root));
}

/** Start the process that reads what waits. One that finds another at it leaves again. */
export function startReader(root: string): void {
  const worker = readLibrarySettings(root)?.worker;
  if (!worker) return;
  const child = spawn(worker.execPath ?? process.execPath, [worker.path, "library", root], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.once("error", () => undefined);
  child.unref();
}

/** Something waits and nobody reads it (the computer was turned off, say). */
export function readerNeeded(root: string): boolean {
  return !!readLibrarySettings(root)?.on && waitingCount(root) > 0 && !libraryState(root);
}

export type ReadDeps = {
  textOf: (order: LibraryOrder, o: ReadContext, settings: LibrarySettings) => Promise<FileText>;
  signal?: AbortSignal;
  onSpawn?: ReadContext["onSpawn"];
};

/** A file that ended the reader this many times isn't tried again. */
const MAX_TRIES = 3;

const nameOf = (order: LibraryOrder) =>
  order.title?.trim() || path.basename(order.filePath, path.extname(order.filePath));

/** Read what waits until nothing does; how many were read. 0 as well when another process is at it. */
export async function readQueue(root: string, deps: ReadDeps): Promise<number> {
  const signal = deps.signal ?? new AbortController().signal;
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  // A moment's wait: the one that is just leaving may have looked before this file was added.
  const read = await withFileLock(path.join(root, "reader.lock"), { waitMs: 5_000, signal }, async () => {
    let count = 0;
    for (;;) {
      const settings = readLibrarySettings(root);
      const order = waiting(root)[0] as (WaitingOrder & { id: string }) | undefined;
      if (!settings?.on || !order || signal.aborted) return count;
      if (await readOne(root, order, settings, { ...deps, signal })) count++;
    }
  });
  return read ?? 0;
}

async function readOne(
  root: string,
  { id, ...order }: WaitingOrder & { id: string },
  settings: LibrarySettings,
  deps: ReadDeps & { signal: AbortSignal },
): Promise<boolean> {
  const done = () => fs.rmSync(orderFile(root, id), { force: true });
  if (!fs.existsSync(order.filePath)) {
    done();
    return false;
  }
  const tries = (order.tries ?? 0) + 1;
  writeJsonAtomic(orderFile(root, id), { ...order, tries } satisfies WaitingOrder);
  const title = nameOf(order);
  const state = { stage: "Reading", percent: undefined as number | undefined };
  const tell = () => {
    try {
      const left = waitingCount(root) - 1;
      writeJsonAtomic(stateFile(root), { schema: 1, title, ...state, left });
    } catch {
      /* only the view's line depends on it */
    }
  };
  tell();
  const beat = setInterval(tell, BEAT_MS);
  const workDir = path.join(root, "work");
  let text: FileText | undefined;
  let note: string | undefined;
  try {
    if (tries > MAX_TRIES) throw new Error("It couldn't be read: reading it stopped several times.");
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.mkdirSync(workDir, { recursive: true, mode: 0o700 });
    text = await deps.textOf(
      order,
      {
        signal: deps.signal,
        onSpawn: deps.onSpawn ?? (() => undefined),
        workDir,
        onStage: (stage, percent) => {
          Object.assign(state, { stage, percent });
          tell();
        },
      },
      settings,
    );
  } catch (error) {
    // Told to stop: it is read from the beginning next time, and this wasn't its fault.
    if (deps.signal.aborted || error instanceof AbortError) {
      writeJsonAtomic(orderFile(root, id), order);
      return false;
    }
    note = error instanceof Error ? error.message : String(error);
  } finally {
    clearInterval(beat);
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.rmSync(stateFile(root), { force: true });
  }
  const { filePath, kind, url, uploader, thumbnail, duration, at } = order;
  saveItem(
    root,
    {
      ...{ schema: 1, id, filePath, title, kind, at },
      ...(url ? { url } : {}),
      ...(uploader ? { uploader } : {}),
      ...(thumbnail ? { thumbnail } : {}),
      ...(duration ? { duration } : {}),
      ...(text?.language ? { language: text.language } : {}),
      text: text?.from ?? "none",
      ...(note ? { note: note.slice(0, 300) } : {}),
    },
    text?.parts ?? [],
  );
  done();
  return true;
}
