// Run by copies-heap.test.mts in a worker with Raycast's own limit (`resourceLimits.maxOldGenerationSizeMb: 100`, as
// Raycast 2.13.1 starts each command), so the heap it reports is this look's alone. Round 11, VM walk 5 F2: ↵ "Scan
// Optimizable" in Free Disk ended in "Command Out of Memory" (100 MB JS heap) twice with 1,865 files listed at 4.5 GB.
//
// The walk's steps, through the extension's own code:
//   1. An earlier opening kept Optimizable's look alone (`copiesToKeep`, round 9; nothing before it).
//   2. Free Disk opens: it reads that look back and lists it, Optimizable selected, every row drawn.
//   3. ↵ "Scan Optimizable": the pane is drawn again at each beat of the look's bar, the rows still listed.
//   4. Mint's answer lands: read from the file a stand-in mint-cli writes (`runMintSurfaceToFile`), with its partition
//      (`runMintSurface`, `disk.optimize.present`); the rows are drawn again from it.
//   5. The opening keeps it for the next one (`copiesToKeep`, `dropKeptCopies`, `keepRecent`).
// Each render does what Raycast does with each commit (the whole tree as JSON, gzipped past 30 KB). Raycast's Cache
// keeps its values in files: so does the stand-in here. What the view holds between renders is read from its source
// (`mint-scan.tsx`), so the probe holds what the view holds. It prints what it measured, as one JSON line.
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { gzipSync } from "node:zlib";

// Started by the test: this file again, in a worker with Raycast's heap limit; its line, or how it ended.
if (isMainThread) {
  const [items, beats] = process.argv.slice(2).map(Number);
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { items, beats: beats || 40 },
    resourceLimits: { maxOldGenerationSizeMb: 100 },
  });
  const line = await new Promise<Record<string, unknown>>((resolve) => {
    worker.once("message", (out: Record<string, unknown>) => resolve(out));
    worker.once("error", (error: Error & { code?: string }) =>
      resolve({ items, ended: error.code ?? "error", message: error.message }),
    );
    worker.once("exit", (code) => resolve({ items, ended: `exit ${code}` }));
  });
  console.log(JSON.stringify(line));
  process.exit(0);
}

register("./raycast-api-hook.mjs", import.meta.url);

const { items: ITEMS, beats: BEATS } = workerData as { items: number; beats: number };
const gc = (globalThis as { gc?: () => void }).gc;
if (!gc) throw new Error("run with --expose-gc");
const MB = 2 ** 20;
const heap = () => {
  gc();
  gc();
  return process.memoryUsage().heapUsed;
};
let peak = 0;
const sample = () => {
  peak = Math.max(peak, process.memoryUsage().heapUsed);
};
const dir = mkdtempSync(join(tmpdir(), "mint-copies-heap-"));

// Raycast's Cache "only maintains a lightweight index in memory and stores the actual data in separate files on disk"
// (`@raycast/api` types): the stand-in's in-memory map is set aside here for files.
const { Cache } = (await import("@raycast/api")) as unknown as {
  Cache: { prototype: Record<string, (...args: string[]) => unknown> };
};
const cacheDir = join(dir, "cache");
mkdirSync(cacheDir);
const fileOf = (key: string) => join(cacheDir, createHash("sha1").update(key).digest("hex"));
Cache.prototype.get = (key: string) => {
  try {
    return readFileSync(fileOf(key), "utf8");
  } catch {
    return undefined;
  }
};
Cache.prototype.set = (key: string, value: string) => writeFileSync(fileOf(key), value);
Cache.prototype.remove = (key: string) => {
  rmSync(fileOf(key), { force: true });
  return true;
};
const cacheBytes = (key: string) => {
  try {
    return statSync(fileOf(key)).size;
  } catch {
    return 0;
  }
};

const cli = await import("../src/mint-cli.ts");
const panes = await import("../src/mint-panes.ts");
const list = (await import("../src/free-disk-list.ts")) as typeof import("../src/free-disk-list.ts") &
  Record<string, unknown>;
const draw = await import("../src/free-disk-panes.ts");
const icons = await import("../src/free-disk-icons.ts");
const answer = (await import("../src/recent-answer.ts")) as Record<string, unknown>;
const store = (await import("../src/recent-store.ts")) as Record<string, unknown>;
const view = readFileSync(new URL("../src/mint-scan.tsx", import.meta.url), "utf8");

// What the view holds of the look an earlier opening kept, read from its source: a state for the whole opening (round
// 9), or a box this opening's own answer empties (round 11). Before round 9 nothing was kept of a look alone.
const keptAlone = typeof answer.copiesToKeep === "function" && typeof list.copiesLookKey === "function";
const heldForOpening = /const \[lookAlone\] = useState\(\(\) => readRecent<CopiesLook>\(copiesKey\)\);/.test(view);
const letGoOnAnswer = /if \(!copies\.data\) return;[^}]*keptAlone\.current = undefined;/.test(view);

const HOME = "/Users/y";
// Mint's answer, as `NativeDiskAction.swift` writes it for 1.1.3's two halves: a third copies (`keeper`), the rest idle
// files Mint stores compressed; paths as long as the walk's (`~/.codex/sessions/…/rollout-….jsonl`, Documents).
const EXT = ["mov", "jsonl", "pdf", "psd", "zip", "mp4", "sketch", "json"];
const FILE_KIND = ["Video", "Conversation", "Document", "Image", "Archive", "Video", "Design", "Data"];
function item(index: number, session: string) {
  const id = `${session}-${String(index).padStart(8, "0")}-4E8A-9B7D-${String(index * 7919).padStart(12, "0")}`.slice(
    0,
    36,
  );
  const ext = EXT[index % EXT.length];
  if (index % 3 === 0) {
    return {
      id,
      path: `${HOME}/Library/Mobile Documents/com~apple~CloudDocs/Backups/Client ${index % 40}/Final cut ${index} copy.${ext}`,
      keeper: `${HOME}/Documents/Projects/Client ${index % 40}/Exports/Final cut ${index}.${ext}`,
      estimatedSavingBytes: 2_400_000 + index * 37,
      effect: "sharing",
      kind: "copy",
      reason: "Identical copy of another file on this Mac",
    };
  }
  return {
    id,
    path: `${HOME}/.codex/sessions/2026/11/${String((index % 28) + 1).padStart(2, "0")}/rollout-2026-11-06T10-22-33-019a5f7e-${String(index).padStart(6, "0")}.${ext}`,
    kind: "compression",
    estimatedSavingBytes: 2_000_000 + index * 53,
    reason: "Not opened in 90 days",
    fileKind: FILE_KIND[index % FILE_KIND.length],
  };
}
/** Mint's copies answer for one look (`session`), and its partition, as files a stand-in mint-cli prints. */
function lookFiles(session: string): { scan: string; present: string } {
  const rows = Array.from({ length: ITEMS }, (_, index) => item(index, session));
  const envelope = {
    schemaVersion: 2,
    capability: "surface.v1",
    ok: true,
    action: "disk.optimize.scan",
    sessionID: `COPIES-${session}`,
    complete: true,
    walkedFiles: ITEMS * 260,
    candidateFiles: ITEMS * 4,
    hashedFiles: ITEMS * 2,
    hashedBytes: ITEMS * 9_000_000,
    cacheHits: ITEMS,
    scanMilliseconds: 6_000,
    includesCompressions: true,
    items: rows,
    effect: "Identical copies share storage and idle files are stored compressed; all files remain in place.",
  };
  const present = {
    schemaVersion: 2,
    capability: "surface.v1",
    ok: true,
    action: "disk.optimize.present",
    offeredItemIDs: rows.map((one) => one.id),
    supersededDiskItemIDs: [],
    scanItemCount: ITEMS,
  };
  return { scan: standIn(`scan-${session}`, envelope), present: standIn(`present-${session}`, present) };
}
// A stand-in mint-cli: prints the answer it is given, as `mint-cli surface` does.
function standIn(name: string, value: unknown): string {
  const fixture = join(dir, `${name}.json`);
  writeFileSync(fixture, JSON.stringify(value));
  const script = join(dir, `${name}.sh`);
  writeFileSync(script, `#!/bin/sh\nexec /bin/cat "${fixture}"\n`);
  chmodSync(script, 0o755);
  return script;
}
const trusted = async () => true;
type Copies = NonNullable<Parameters<typeof panes.bucketsOf>[1]>;
type Partition = Parameters<typeof panes.bucketsOf>[3];
async function look(session: string, files: { scan: string; present: string }) {
  const answerFile = join(dir, "runs", `look-${session}.json`);
  const copies = (await cli.runMintSurfaceToFile(
    files.scan,
    { action: "disk.optimize.scan", progressToken: session, includeCompressions: true },
    answerFile,
    60_000,
    undefined,
    trusted,
  )) as unknown as Copies;
  const present = (await cli.runMintSurface(
    files.present,
    { action: "disk.optimize.present", sessionID: copies.sessionID, diskSessionID: "SAVED" },
    60_000,
    undefined,
    trusted,
  )) as unknown as Partition;
  return { copies, present, bytes: statSync(answerFile).size };
}

// Mint's last Scan beside it, as the walk listed it: 35 Safe to clean rows, 5 Keep.
const diskRow = (id: string, path: string, bytes: number, group: string) => ({
  id,
  label: path.split("/").pop()!,
  path,
  sizeBytes: bytes,
  defaultSelected: group === "rebuildable",
  tier: group === "rebuildable" ? "recommended" : "needs-review",
  group,
  chip: group === "rebuildable" ? "Caches" : "Photos",
});
const disk = {
  sessionID: "SAVED",
  sections: [
    {
      id: "caches",
      title: "Caches",
      items: Array.from({ length: 35 }, (_, i) =>
        diskRow(`S${i}`, `${HOME}/Library/Caches/com.example.app${i}/Cache.db`, 500_000_000, "rebuildable"),
      ),
    },
    {
      id: "photos",
      title: "Photos",
      items: Array.from({ length: 5 }, (_, i) =>
        diskRow(`K${i}`, `${HOME}/Pictures/Library ${i}.photoslibrary`, 740_000_000, "personal"),
      ),
    },
  ],
};

// Each kind of row icon macOS draws (`loadIcons`): 36 px PNGs, about 3 KB each as data URIs, as compressed as a PNG
// (bytes that gzip cannot shrink).
function iconImage(key: string): string {
  let seed = [...key].reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 2_166_136_261) || 1;
  const bytes = Buffer.alloc(2_300);
  for (let i = 0; i < bytes.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    bytes[i] = seed & 0xff;
  }
  return `data:image/png;base64,${bytes.toString("base64")}`;
}
const probe = { kind: () => "file" as const, app: () => undefined };

/**
 * What Raycast does with each commit, as the `@raycast/api` bundled with Raycast 2.13.1 on this Mac does it
 * (`api/node_modules/@raycast/api/index.js`, `kN`): the whole tree as JSON, every commit, and past 30,000 bytes a gzip
 * of it in base64, sent when it saves a fifth. The VM's Raycast may differ.
 */
function commit(model: unknown): string {
  const tree = JSON.stringify({ model, changes: {} });
  if (Buffer.byteLength(tree) <= 30_000) return tree;
  const zipped = gzipSync(tree.replace(/[^\\](\\ud800|\ud800|\0)/gi, "")).toString("base64");
  return Buffer.byteLength(zipped) > Buffer.byteLength(tree) * 0.8 ? tree : zipped;
}

/** One opening's rows: its buckets, each row's icon (`buckets`, `iconKeys`, `rowIcons`), its page cache. */
function listed(copies: Copies | undefined, present: Partition) {
  const buckets = panes.bucketsOf(disk as never, copies, true, present, true);
  const keys = new Map<string, string>();
  for (const bucket of buckets) for (const entry of bucket.entries) keys.set(entry.id, icons.iconKeyOf(entry, probe));
  const images = new Map([...new Set(keys.values())].map((key) => [key, iconImage(key)]));
  return { buckets, rowIcons: { keys, images } };
}
const pageCache = new Map<string, string>();
// What React and Raycast hold between commits: this render's props and the last one's, and the last tree sent.
let held: unknown[] = [];
let largestCommit = 0;
let largestPane = 0;
let commits = 0;
/** One render of Free Disk with Optimizable selected: its pane whole, the other buckets' first page. */
function render(rows: ReturnType<typeof listed>, banner?: { text: string; share: number; tone: "run" }) {
  const sections = list.sectionsOf(
    rows.buckets.map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: Boolean(banner) && bucket.key === "optimizable",
      answered: true,
      receipt: false,
    })),
    "all",
    new Map(),
  );
  const model = sections.map((section) => {
    const selected = section.key === "optimizable";
    let markdown =
      section.state === "rows"
        ? draw.rowsMarkdown(
            section,
            draw.marksOf(section, new Set()),
            "dark",
            pageCache,
            {
              icons: rows.rowIcons,
              head: draw.paneHead(section, selected ? banner : undefined),
              pages: selected ? undefined : 1,
            },
            section.title,
          )
        : "";
    if (selected && section.state === "rows")
      markdown += `\n\n${draw.picturesMarkdown([draw.footerPicture(section, [], "dark")], section.title)}`;
    if (selected) largestPane = Math.max(largestPane, markdown.length);
    return { name: "ray-list-item", props: { id: section.key, title: section.title, detail: { markdown } } };
  });
  const tree = commit(model);
  largestCommit = Math.max(largestCommit, tree.length);
  commits++;
  sample();
  held = [model, held[0], tree];
}

const out: Record<string, number | string | boolean> = {
  items: ITEMS,
  beats: BEATS,
  keptAlone,
  heldForOpening,
  letGoOnAnswer,
};
const keepRecent = store.keepRecent as (key: string, value: unknown) => unknown;
const readRecent = store.readRecent as (key: string) => { at: number; data: { copies?: Copies; present?: Partition } };
const dropKeptCopies = store.dropKeptCopies as undefined | (() => void);
const copiesKey = keptAlone ? (list.copiesLookKey as (key: string) => string)("free-disk:2") : "free-disk:2:copies";
const before = lookFiles("OLD");
const next = lookFiles("NEW");

// 1. An earlier opening's look, kept alone (round 9 on). Its own heap is gone with that opening: nothing of it is
// left referenced here once this returns.
async function earlierOpening(): Promise<void> {
  const earlier = await look("OLD", before);
  keepRecent(copiesKey, { at: Date.now() - 4 * 60_000, data: { copies: earlier.copies, present: earlier.present } });
}
if (keptAlone) await earlierOpening();
const base = heap();

// 2. Free Disk opens and lists it.
let opening: { current?: ReturnType<typeof readRecent> } = { current: keptAlone ? readRecent(copiesKey) : undefined };
const forOpening = heldForOpening ? opening.current : undefined;
let rows = listed(opening.current?.data.copies, opening.current?.data.present);
render(rows);
out.heapOpenMB = (heap() - base) / MB;

// 3. ↵ "Scan Optimizable": a beat of the bar re-renders the view, the kept rows still listed.
for (let beat = 0; beat < BEATS; beat++) {
  const share = beat / (BEATS + 10);
  render(rows, { text: `Scanning Optimizable · ${Math.floor(share * 100)}%`, share, tone: "run" });
  await new Promise((resolve) => setImmediate(resolve));
}
out.heapLookMB = (heap() - base) / MB;

// 4. Mint's answer lands, and the rows are drawn from it (its partition, the icons: a few renders).
const landed = await look("NEW", next);
out.answerBytes = landed.bytes;
if (letGoOnAnswer) opening = { current: undefined };
rows = listed(landed.copies, landed.present);
for (let i = 0; i < 4; i++) render(rows);
out.heapLandedMB = (heap() - base) / MB;
out.copiesHeld = 1 + (opening.current || forOpening ? 1 : 0);

// 5. Kept for the next opening (round 9's effect): alone, the kept answer's older copies dropped, one record replaced.
if (keptAlone) {
  const alone = (answer.copiesToKeep as (input: object) => unknown)({
    at: Date.now(),
    scanned: false,
    copies: landed.copies,
    present: landed.present,
    partitioned: true,
    copiesSpent: false,
  });
  dropKeptCopies?.();
  keepRecent(copiesKey, alone);
  out.keptBytes = cacheBytes(copiesKey);
}
render(rows);
sample();
out.heapKeptMB = (heap() - base) / MB;
out.peakMB = (peak - base) / MB;
out.baseMB = base / MB;
out.paneMB = largestPane / MB;
out.commitMB = largestCommit / MB;
out.commits = commits;
out.pagesKept = pageCache.size;
held = [];
void forOpening;
rmSync(dir, { recursive: true, force: true });
for (const key of Object.keys(out))
  if (typeof out[key] === "number" && !Number.isInteger(out[key])) out[key] = Math.round(Number(out[key]) * 100) / 100;
parentPort!.postMessage(out);
