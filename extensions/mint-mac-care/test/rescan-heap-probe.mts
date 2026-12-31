// Run by rescan-heap.test.mts in a worker with Raycast's own limit (`resourceLimits.maxOldGenerationSizeMb: 100`, as
// Raycast 2.13.1 starts each command). Round 15, VM walk 6 F1 (12-04, `/Volumes/MintVMs/runs/raycast-store-1204f/`
// W1-7): Free Disk › Optimizable with its look listed (1,964 rows), ⌘R; the copies answer landed while the disk Scan
// still ran, and the renders went 46 → 71 → 88 MB with a 2,697,506-byte pane, then "Command Out of Memory".
// Round 11's probe (`copies-heap-probe.mts`) took ↵ "Scan Optimizable", not this path.
//
// The walk's steps, through the extension's own code (`mint-scan.tsx` draws each render the same way):
//   1. The opening lists Mint's last Scan and Optimizable's look (its partition too), Optimizable selected.
//   2. ⌘R: both looks; each beat of their bars draws the view again, the rows still listed.
//   3. The copies answer lands (`runMintSurfaceToFile`, a stand-in mint-cli) while the disk Scan still beats: rows
//      drawn from it, then more beats of the disk Scan.
//   4. Its partition lands (`disk.optimize.present`); the look is kept alone (`copiesToKeep`, `keepRecent`).
//   5. More beats; then the disk Scan lands and the answer of both is kept (`answerToKeep`).
// Each render goes through what Raycast 2.13.1's runtime does with a commit (`api/node_modules/@raycast/api/index.js`):
// the changed props against the last model, nothing sent when none changed, else the whole model and its changes as
// JSON, surrogates stripped, gzipped in base64 past 30,000 bytes when that saves a fifth; the payload held until the
// host answers (the next commit here), the last model kept to diff the next. It prints one JSON line.
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { gzipSync } from "node:zlib";

if (isMainThread) {
  const [items, beats] = process.argv.slice(2).map(Number);
  // "live": a full collection as each render is sent, so each reading is what the worker must hold then; "raw": none,
  // each reading is `heapUsed` as the extension's `[mint-heap]` line reads it in the walk.
  const mode = process.argv[4] === "raw" ? "raw" : "live";
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { items, beats: beats || 10, mode },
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

const { items: ITEMS, beats: BEATS, mode: MODE } = workerData as { items: number; beats: number; mode: "live" | "raw" };
const gc = (globalThis as { gc?: () => void }).gc;
if (!gc) throw new Error("run with --expose-gc");
const MB = 2 ** 20;
const heap = () => {
  gc();
  gc();
  return process.memoryUsage().heapUsed;
};
const dir = mkdtempSync(join(tmpdir(), "mint-rescan-heap-"));

// Raycast's Cache keeps its values in files (`@raycast/api` types): so does the stand-in here.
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

const cli = await import("../src/mint-cli.ts");
const panes = await import("../src/mint-panes.ts");
const list = await import("../src/free-disk-list.ts");
const draw = (await import("../src/free-disk-panes.ts")) as typeof import("../src/free-disk-panes.ts") &
  Record<string, unknown>;
const icons = await import("../src/free-disk-icons.ts");
const answer = await import("../src/recent-answer.ts");
const store = await import("../src/recent-store.ts");

const HOME = "/Users/y";
// Mint's answer as 1.2.7 writes it for both halves (`NativeDiskAction.swift`): a third copies (`keeper`), the rest idle
// files stored compressed; paths as long as the walk's.
/** Copies inside a folder Yours lists: left out until the partition says they are offered (the walk's 1,959 → 1,964). */
const CLAIMED = 5;
const EXT = ["mov", "jsonl", "pdf", "psd", "zip", "mp4", "sketch", "json"];
const FILE_KIND = ["Video", "Conversation", "Document", "Image", "Archive", "Video", "Design", "Data"];
function item(index: number, session: string) {
  const id = `${session}-${String(index).padStart(8, "0")}-4E8A-9B7D-${String(index * 7919).padStart(12, "0")}`.slice(
    0,
    36,
  );
  const ext = EXT[index % EXT.length];
  if (index < CLAIMED) {
    return {
      id,
      path: `${HOME}/Downloads/Old Projects/Final cut ${index} copy.mov`,
      keeper: `${HOME}/Documents/Projects/Final cut ${index}.mov`,
      estimatedSavingBytes: 2_400_000,
      effect: "sharing",
      kind: "copy",
      reason: "Identical copy of another file on this Mac",
    };
  }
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
// A stand-in mint-cli: prints the answer it is given, as `mint-cli surface` does.
function standIn(name: string, value: unknown): string {
  const fixture = join(dir, `${name}.json`);
  writeFileSync(fixture, JSON.stringify(value));
  const script = join(dir, `${name}.sh`);
  writeFileSync(script, `#!/bin/sh\nexec /bin/cat "${fixture}"\n`);
  chmodSync(script, 0o755);
  return script;
}
function lookFiles(session: string): { scan: string; present: string } {
  const rows = Array.from({ length: ITEMS }, (_, index) => item(index, session));
  const scan = {
    schemaVersion: 2,
    capability: "surface.v1",
    ok: true,
    action: "disk.optimize.scan",
    sessionID: `COPIES-${session}`,
    complete: true,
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
  return { scan: standIn(`scan-${session}`, scan), present: standIn(`present-${session}`, present) };
}
const trusted = async () => true;
type Copies = NonNullable<Parameters<typeof panes.bucketsOf>[1]>;
type Partition = Parameters<typeof panes.bucketsOf>[3];
type Disk = NonNullable<Parameters<typeof panes.bucketsOf>[0]>;
const copiesOf = async (session: string, files: { scan: string }) =>
  (await cli.runMintSurfaceToFile(
    files.scan,
    { action: "disk.optimize.scan", progressToken: session, includeCompressions: true },
    join(dir, "runs", `look-${session}.json`),
    60_000,
    undefined,
    trusted,
  )) as unknown as Copies;
const presentOf = async (copies: Copies, files: { present: string }) =>
  (await cli.runMintSurface(
    files.present,
    { action: "disk.optimize.present", sessionID: copies.sessionID, diskSessionID: "SAVED" },
    60_000,
    undefined,
    trusted,
  )) as unknown as Partition;

// Mint's last Scan beside it, as the walk listed it: 21 Safe to clean rows, 16 Yours, 5 Keep.
const diskRow = (id: string, path: string, bytes: number, group: string) => ({
  id,
  label: path.split("/").pop()!,
  path,
  sizeBytes: bytes,
  defaultSelected: group === "rebuildable",
  tier: group === "rebuildable" ? "recommended" : "needs-review",
  group,
  chip: group === "rebuildable" ? "Caches" : group === "clutter" ? "Downloads" : "Photos",
});
const diskOf = (sessionID: string) =>
  ({
    sessionID,
    sections: [
      {
        id: "caches",
        title: "Caches",
        items: Array.from({ length: 21 }, (_, i) =>
          diskRow(`${sessionID}-S${i}`, `${HOME}/Library/Caches/com.example.app${i}/Cache.db`, 850_000_000, "rebuildable"),
        ),
      },
      {
        id: "downloads",
        title: "Downloads",
        items: Array.from({ length: 16 }, (_, i) =>
          i === 0
            ? diskRow(`${sessionID}-Y${i}`, `${HOME}/Downloads/Old Projects`, 300_000_000, "clutter")
            : diskRow(`${sessionID}-Y${i}`, `${HOME}/Downloads/Installer ${i}.dmg`, 300_000_000, "clutter"),
        ),
      },
      {
        id: "photos",
        title: "Photos",
        items: Array.from({ length: 5 }, (_, i) =>
          diskRow(`${sessionID}-K${i}`, `${HOME}/Pictures/Library ${i}.photoslibrary`, 740_000_000, "personal"),
        ),
      },
    ],
  }) as unknown as Disk;

// Each kind of row icon macOS draws (`loadIcons`): 36 px PNGs, about 3 KB each as data URIs, bytes gzip cannot shrink.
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

/** One opening's rows: its buckets and each row's icon (`buckets`, `iconKeys`, `rowIcons` in `mint-scan.tsx`). */
function listed(disk: Disk, copies: Copies | undefined, present: Partition) {
  const buckets = panes.bucketsOf(disk, copies, true, present, true);
  const keys = new Map<string, string>();
  for (const bucket of buckets) for (const entry of bucket.entries) keys.set(entry.id, icons.iconKeyOf(entry, probe));
  const images = new Map([...new Set(keys.values())].map((key) => [key, iconImage(key)]));
  return { buckets, rowIcons: { keys, images } };
}

type Item = { id: string; props: Record<string, string> };
let lastModel: Item[] | undefined;
/** What the host has not answered yet: the payload in flight (`Ba`'s active render). */
let inFlight: string | undefined;
let reactHeld: unknown[] = [];
let sent = 0;
let empty = 0;
let largestPayload = 0;
/** Raycast 2.13.1's commit (`zn`, `yN`, `kN`, `RN`), with the host answering a render by the next one. */
function commit(model: Item[]): void {
  const before = new Map((lastModel ?? []).map((one) => [one.id, one.props]));
  const changes: Item[] = [];
  for (const one of model) {
    const was = before.get(one.id);
    const changed: Record<string, string> = {};
    for (const [key, value] of Object.entries(one.props)) if (was?.[key] !== value) changed[key] = value;
    if (Object.keys(changed).length) changes.push({ id: one.id, props: changed });
  }
  lastModel = model;
  if (!changes.length) {
    empty++;
    return;
  }
  const tree = JSON.stringify({ model, changes });
  const stripped = tree.replace(/[^\\](\\ud800|\ud800|\0)/gi, "");
  let payload = stripped;
  if (Buffer.byteLength(stripped) > 30_000) {
    const zipped = gzipSync(stripped).toString("base64");
    if (Buffer.byteLength(zipped) <= Buffer.byteLength(stripped) * 0.8) payload = zipped;
  }
  largestPayload = Math.max(largestPayload, payload.length);
  // What the worker holds while this render is on its way: the model, its JSON, the payload, the last one in flight.
  if (MODE === "live") liveAtSend = Math.max(liveAtSend, heap() - base + 0 * (tree.length + stripped.length));
  inFlight = payload;
  sent++;
}
let liveAtSend = 0;

const pageCache = new Map<string, string>();
/**
 * The selected pane as `mint-scan.tsx` builds it: its rows, then its footer (`after`, round 15). An extension from before
 * round 15 takes no `after`: the footer is added after the rows, as its view did.
 */
function selectedPane(...args: Parameters<typeof draw.rowsMarkdown>): string {
  const after = args[4]?.after ?? "";
  const markdown = draw.rowsMarkdown(...args);
  return markdown.endsWith(after) ? markdown : `${markdown}\n\n${after}`;
}
let largestPane = 0;
let lastPane: string | undefined;
let unchangedPanes = 0;
let base = 0;
let peak = 0;
const perRender: number[] = [];
/** One render of Free Disk, Optimizable selected: its pane, the others' first page, the Scan row's line. */
function render(rows: ReturnType<typeof listed>, beat: { title: string; disk?: number; copies?: number }) {
  const sections = list.sectionsOf(
    rows.buckets.map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: bucket.key === "optimizable" ? beat.copies !== undefined : beat.disk !== undefined,
      answered: true,
      receipt: false,
    })),
    "all",
    new Map(),
  );
  const scanning: Partial<Record<string, number>> = {};
  for (const section of sections)
    scanning[section.key] = section.key === "optimizable" ? beat.copies : beat.disk;
  const status = { kind: "scanning", title: beat.title, subtitle: "", navigationTitle: "", placeholder: "" } as const;
  const model: Item[] = [{ id: "root", props: { navigationTitle: beat.title, searchBarPlaceholder: beat.title } }];
  for (const section of sections) {
    const selected = section.key === "optimizable";
    const banner = draw.paneBanner(section.key, {
      status,
      scanning: scanning as never,
      hasRows: section.state === "rows",
    });
    let markdown = "";
    if (section.state === "rows") {
      const head = draw.paneHead(section, banner);
      const marks = draw.marksOf(section, new Set());
      if (!selected) {
        markdown = draw.rowsMarkdown(section, marks, "dark", pageCache, { icons: rows.rowIcons, head, pages: 1 }, section.title);
      } else {
        const footer = draw.picturesMarkdown(
          [draw.footerPicture(section, [{ title: "Last Scan", text: "2 min ago" }], "dark")],
          section.title,
        );
        markdown = selectedPane(section, marks, "dark", pageCache, { icons: rows.rowIcons, head, after: footer }, section.title);
        largestPane = Math.max(largestPane, markdown.length);
        if (markdown === lastPane) unchangedPanes++;
        lastPane = markdown;
      }
    }
    const left = draw.leftRow(section);
    model.push({
      id: section.key,
      props: { title: section.title, size: left.size, tag: left.tag?.text ?? "", markdown },
    });
  }
  commit(model);
  // React holds this render's props and the last one's, as the probe of round 11 did.
  reactHeld = [model, reactHeld[0]];
  const now = process.memoryUsage().heapUsed - base;
  perRender.push(now);
  peak = Math.max(peak, now);
}

const out: Record<string, number | string | boolean> = { items: ITEMS, beats: BEATS, mode: MODE };
/** Between two beats: the walk drew about one a second; a tenth of that here, time for V8 to collect as it goes. */
const ticks = async () => new Promise((resolve) => setTimeout(resolve, 100));
const before = lookFiles("OLD");
const next = lookFiles("NEW");
const saved = diskOf("SAVED");
base = heap();

// 1. The opening: Mint's last Scan and Optimizable's look listed (this opening's earlier answer, as in W1-4 → W1-7).
let copies: Copies | undefined = await copiesOf("OLD", before);
let present: Partition = await presentOf(copies, before);
store.keepRecent(store.FREE_DISK_ANSWER + ":copies", { at: Date.now(), data: { copies, present } });
let rows = listed(saved, copies, present);
render(rows, { title: "Mint's last Scan" });
out.heapOpenMB = (heap() - base) / MB;

// 2. ⌘R: both looks beat, the rows still listed.
for (let beat = 0; beat < BEATS; beat++) {
  const share = beat / (BEATS * 3);
  render(rows, { title: `Scanning · ${Math.floor(share * 100)}%`, disk: share, copies: share * 2 });
  await ticks();
}
out.heapLookMB = (heap() - base) / MB;

// 3. The copies answer lands while the disk Scan still beats: its rows drawn, the earlier answer let go.
copies = await copiesOf("NEW", next);
rows = listed(saved, copies, undefined);
for (let beat = 0; beat < BEATS; beat++) {
  const share = (BEATS + beat) / (BEATS * 3);
  render(rows, { title: `Scanning · ${Math.floor(share * 100)}%`, disk: share });
  await ticks();
}
out.heapLandedMB = (heap() - base) / MB;

// 4. Its partition: the rows drawn from it, and the look kept alone for the next opening.
present = await presentOf(copies, next);
rows = listed(saved, copies, present);
const alone = answer.copiesToKeep({
  at: Date.now(),
  scanned: false,
  copies,
  present,
  partitioned: true,
  copiesSpent: false,
});
store.dropKeptCopies();
if (alone) store.keepRecent(store.FREE_DISK_ANSWER + ":copies", alone);
for (let beat = 0; beat < BEATS; beat++) {
  const share = (2 * BEATS + beat) / (BEATS * 3);
  render(rows, { title: `Scanning · ${Math.floor(share * 100)}%`, disk: share });
  await ticks();
}
out.heapPartitionedMB = (heap() - base) / MB;

// 5. The disk Scan lands: the answer of both kept.
const scanned = diskOf("NEW-DISK");
rows = listed(scanned, copies, present);
const both = answer.answerToKeep({
  at: Date.now(),
  disk: scanned,
  copies,
  present,
  partitioned: true,
  diskSession: "NEW-DISK",
  copiesSpent: false,
});
if (both) {
  store.keepRecent(store.FREE_DISK_ANSWER, both);
  store.forgetRecent(store.FREE_DISK_ANSWER + ":copies");
}
for (let i = 0; i < 3; i++) render(rows, { title: "Scan finished just now" });
out.heapScannedMB = (heap() - base) / MB;

out.peakMB = peak / MB;
out.liveAtSendMB = liveAtSend / MB;
out.highestRenderAt = perRender.indexOf(peak);
out.renders = perRender.length;
out.sent = sent;
out.unchanged = empty;
out.baseMB = base / MB;
out.paneMB = largestPane / MB;
out.unchangedPanes = unchangedPanes;
out.payloadMB = largestPayload / MB;
out.pagesKept = pageCache.size;
out.rowsDrawnMost = Number(draw.ROWS_DRAWN_MOST);
reactHeld = [];
inFlight = undefined;
lastModel = undefined;
void copies;
rmSync(dir, { recursive: true, force: true });
for (const key of Object.keys(out))
  if (typeof out[key] === "number" && !Number.isInteger(out[key])) out[key] = Math.round(Number(out[key]) * 100) / 100;
parentPort!.postMessage(out);
