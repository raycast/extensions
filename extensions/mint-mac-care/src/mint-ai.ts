// What Raycast AI is told when it asks Mint, worked out from Mint's answers.
// The shaping functions are pure, so node can test them; the readers at the
// end run mint-cli or read Mint's own files. Every tool here only reads: to
// act, a person runs one of the extension's commands or opens Mint.

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { formatBytes, parseMintCommandJSON, resolveMintCLI, runMintSurface, verifyBeforeRequest } from "./mint-cli";
import type { MintCLIResolution, MintCommandEnvelope } from "./mint-cli";
import { STATUS_WORDS, growers, parseAtlasHistory, windowStartIndex } from "./mint-model";
import type { AtlasHistoryLine, StatusJSON } from "./mint-model";
import { pilesOf } from "./mint-panes";
import type { DiskScan, MemoryScan } from "./mint-panes";
import { readFolderHistory } from "./growth-history";
import { STEADY_BYTES, atlasEntries, rowsFromLastScan, rowsFromSaved } from "./growth-parts";
import type { GrowthModel, ScanRow } from "./growth-parts";
import { loadGrowth } from "./growth-load";

/** Where a Raycast AI answer sends someone who does not have Mint yet. */
export const MINT_AI_DOWNLOAD_URL = "https://mintstorage.app/r/raycast-ai";

const SUPPORT = join(homedir(), "Library", "Application Support", "Mint");
const GIB = 1024 ** 3;

export type StatusAnswer = StatusJSON &
  Partial<MintCommandEnvelope> & {
    groups?: StatusJSON["groups"] & { scannedAt?: string };
  };

type Group = { name: string; bytes: number; size: string; what: string };

const GROUPS: Array<{ key: keyof NonNullable<StatusJSON["groups"]>; name: string; what: string }> = [
  {
    key: "optimizableBytes",
    name: "Optimizable",
    what: "Identical copies Mint can make share their storage, and idle files it can store compressed in place. Nothing is deleted. Optimize them in Free Disk.",
  },
  {
    key: "safeToCleanBytes",
    name: "Safe to clean",
    what: "Caches, build output, leftovers that apps make again and finished agent worktrees (merged, untouched for a day). Free Disk deletes them permanently, after one question.",
  },
  {
    key: "yoursBytes",
    name: "Yours",
    what: "Your own downloads, captures, conversations and agent worktrees that still hold your work. Only you can decide; choose them in Free Disk.",
  },
  { key: "keepBytes", name: "Keep", what: "Everything Mint leaves alone: macOS, apps and the files they use." },
];

/** The disk as the menu bar's ring states it: used and free now, and the four groups of the last Scan. */
export function diskOverview(status: StatusAnswer | undefined, saved?: StatusJSON["groups"]) {
  // `volume` is exact bytes; an older CLI states only `disk`, whose GB are GiB
  // (mint-model reads them the same way). A full disk's 0 is still a size.
  const total =
    status?.volume?.totalBytes ?? (status?.disk?.totalGB !== undefined ? status.disk.totalGB * GIB : undefined);
  const free = status?.volume?.freeBytes ?? (status?.disk?.freeGB !== undefined ? status.disk.freeGB * GIB : undefined);
  const groups = status?.groups ?? saved;
  const listed: Group[] = groups
    ? GROUPS.map((group) => {
        const bytes = Math.max(0, groups[group.key] ?? 0);
        return { name: group.name, bytes, size: formatBytes(bytes), what: group.what };
      })
    : [];
  return {
    disk:
      total !== undefined && free !== undefined
        ? {
            totalBytes: Math.round(total),
            freeBytes: Math.round(free),
            usedBytes: Math.round(total - free),
            total: formatBytes(total),
            free: formatBytes(free),
            used: formatBytes(total - free),
          }
        : undefined,
    lastScan: status?.groups?.scannedAt,
    groups: listed,
    note: listed.length
      ? "Group sizes come from Mint's last Scan; used and free are measured now. Sizes are decimal, as Finder writes them."
      : "Mint has not scanned this Mac yet. Run Free Disk in Raycast, or press Scan in Mint.",
  };
}

/** Memory as Mint's Memory page shows it: what is in use and the apps in each pile, sized by what quitting gives back. */
export function memoryOverview(scan: MemoryScan | undefined, appsPerPile = 5) {
  const piles = pilesOf(scan);
  return {
    used: scan?.usedBytes ? formatBytes(scan.usedBytes) : undefined,
    total: scan?.totalBytes ? formatBytes(scan.totalBytes) : undefined,
    usedBytes: scan?.usedBytes ?? undefined,
    totalBytes: scan?.totalBytes ?? undefined,
    piles: piles.map((pile) => ({
      name: pile.title,
      bytes: pile.bytes,
      size: formatBytes(pile.bytes),
      apps: pile.apps.slice(0, appsPerPile).map((app) => ({ name: app.name, size: formatBytes(app.size) })),
      moreApps: Math.max(0, pile.apps.length - appsPerPile),
    })),
    note: "Idle apps are the ones Mint would quit by itself; run Free Memory to quit them. Sizes add up to what quitting gives back.",
  };
}

/** A reading older than this is said with its date: Raycast AI tells the person how old the answer is. */
export const STALE_AFTER_MS = 2 * 86_400_000;

/** `stale` and the newest reading's date when Mint's newest record is more than two days old (review 12-03 C-F8). */
function staleness(newest: number, now: number): { stale?: true; newestReading?: string; staleNote?: string } {
  if (!Number.isFinite(newest) || now - newest <= STALE_AFTER_MS) return {};
  const days = Math.floor((now - newest) / 86_400_000);
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(newest));
  return {
    stale: true,
    newestReading: new Date(newest).toISOString(),
    staleNote: `Mint's newest record is from ${date}, ${days} days ago: say how old it is. A Scan in Free Disk brings it up to date.`,
  };
}

/** What grew over the last `days`, from the history Mint keeps of its whole-disk map. */
export function growthOverview(lines: AtlasHistoryLine[], days = 7, limit = 8, now = Date.now()) {
  if (lines.length < 2) {
    return {
      grew: [],
      note: "Mint needs at least two disk maps to tell what grew. Each Scan in Mint adds one.",
    };
  }
  const start = lines[windowStartIndex(lines, days)];
  const last = lines[lines.length - 1];
  const describe = (view: "sources" | "categories") =>
    growers(lines, view, days)
      .filter((row) => (row.change ?? 0) >= 50_000_000)
      .slice(0, limit)
      .map((row) => ({
        name: row.title,
        now: formatBytes(row.now),
        grewBy: formatBytes(row.change ?? 0),
        grewByBytes: row.change,
      }));
  const usedChange =
    typeof last.usedBytes === "number" && typeof start.usedBytes === "number"
      ? last.usedBytes - start.usedBytes
      : undefined;
  const { staleNote, ...stale } = staleness(Date.parse(last.date), now);
  const note =
    "Mint records only the largest apps and folders on each map, so something new among them has no growth to state.";
  return {
    from: start.date,
    to: last.date,
    ...stale,
    usedChange:
      usedChange === undefined ? undefined : `${usedChange >= 0 ? "+" : "−"}${formatBytes(Math.abs(usedChange))}`,
    grewByAppOrFolder: describe("sources"),
    grewByCategory: describe("categories"),
    note: staleNote ? `${staleNote} ${note}` : note,
  };
}

/**
 * What grew, as Show Disk Growth shows it: Mint's folder history in the groups of its last Scan (growth-load.ts), so
 * Raycast AI and the command answer the same (review 12-03 C-F8). The fields keep the names the tool has always
 * answered with: the groups are its categories, the parts its apps and folders.
 */
export function bucketGrowthOverview(model: GrowthModel, limit = 8, now = Date.now()) {
  const grew = (bytes: number) => ({ grewBy: formatBytes(Math.abs(bytes)), grewByBytes: bytes });
  const parts = model.buckets
    .flatMap((bucket) => bucket.parts.map((part) => ({ part, group: bucket.title })))
    .filter(({ part }) => (part.change ?? 0) >= STEADY_BYTES)
    .sort((a, b) => (b.part.change ?? 0) - (a.part.change ?? 0))
    .slice(0, limit);
  const { staleNote, ...stale } = staleness(model.newestAt, now);
  const note =
    "What grew in your home folder, from Mint's records at each Scan, each part in the group of Mint's last Scan. Keep is what Mint leaves alone.";
  return {
    from: new Date(model.windowStart).toISOString(),
    to: new Date(model.newestAt).toISOString(),
    ...stale,
    grewByAppOrFolder: parts.map(({ part, group }) => ({
      name: part.title,
      group,
      ...(part.owner && part.owner !== part.title ? { app: part.owner } : {}),
      path: part.path,
      now: formatBytes(part.now),
      ...grew(part.change ?? 0),
    })),
    grewByCategory: model.buckets
      .filter((bucket) => bucket.grew > 0)
      .map((bucket) => ({ name: bucket.title, parts: bucket.grew, ...grew(bucket.change) })),
    note: staleNote ? `${staleNote} ${note}` : note,
  };
}

// --- Reading Mint ------------------------------------------------------------

/** The signed mint-cli, or an error Raycast AI can say in plain words. */
export function readyMintCLI(resolution: MintCLIResolution = resolveMintCLI()): string {
  if (resolution.status === "ready") return resolution.path;
  if (resolution.status === "incompatible") {
    throw new Error(
      "Mint needs an update for this. Open Mac Status in Raycast and press ↵: Raycast updates Mint, then ask again.",
    );
  }
  if (resolution.status === "slow") {
    throw new Error("Your Mac is busy right now. Try again in a moment.");
  }
  if (resolution.status === "untrusted") {
    throw new Error(
      `Mint's command-line tool was found, but its DZG Studio signature could not be verified. Download Mint Direct again from ${MINT_AI_DOWNLOAD_URL}; open it once, then ask again.`,
    );
  }
  throw new Error(
    `Mint Direct's command-line tool was not found. The Mac App Store and Setapp editions do not include it. Download Mint Direct for free from ${MINT_AI_DOWNLOAD_URL}; open it once from Applications, then ask again.`,
  );
}

/** Mint's status, or an error that says Mint did not answer: never "not scanned yet" for a failed read. */
export async function readStatus(
  cli: string,
  verify: (cli: string, action: string) => Promise<boolean> = verifyBeforeRequest,
): Promise<StatusAnswer> {
  // The same check every surface request makes first: a command may draw from a kept answer without one.
  if (!(await verify(cli, "status"))) {
    throw new Error("Mint CLI signature could not be verified before this action.");
  }
  return new Promise((resolve, reject) => {
    execFile(
      cli,
      ["status", "--json"],
      { encoding: "utf8", timeout: 30_000, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const answer = parseMintCommandJSON<StatusAnswer>(stdout || undefined, "status.v1");
        if (answer && !answer.error && !error) {
          resolve(answer);
        } else {
          // Out of its 30 s (mint-cli still checking Mint.app on a cold Mac, VM walk 6 W6): the approved busy line, not
          // Node's "Command failed" with the command line.
          const ranOut = error?.killed ? STATUS_WORDS.busy : undefined;
          const detail = answer?.error || stderr?.trim() || ranOut || error?.message || "no valid answer";
          reject(new Error(`Mint did not report the disk (${detail}). Try again in a moment.`));
        }
      },
    );
  });
}

export async function readAtlasHistory(support = SUPPORT): Promise<AtlasHistoryLine[]> {
  const text = await readFile(join(support, "volume-atlas-history.jsonl"), "utf8").catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return "";
    throw error;
  });
  return parseAtlasHistory(text);
}

type SavedRows = { available: boolean; sections?: DiskScan["sections"] };

/**
 * What grew over the last `days` (1 to 30), read as Show Disk Growth reads it (mint-why.tsx): Mint's folder history,
 * its last Scan as `disk.saved` answers it (30 s, as the command waits) or else `last-scan.json`, its disk map for
 * owners. When the buckets cannot be drawn (no folder history yet, no Scan, one that cannot be read), it answers from
 * Mint's disk-map history as the command's view by app does. Read-only.
 */
export async function readDiskGrowth(
  cli: string,
  days = 7,
  options: { support?: string; home?: string; now?: number; savedRows?: () => Promise<ScanRow[] | undefined> } = {},
) {
  const support = options.support ?? SUPPORT;
  const now = options.now ?? Date.now();
  const load = await loadGrowth(
    {
      history: () => readFolderHistory(join(support, "folder-shape-history.jsonl")),
      savedRows:
        options.savedRows ??
        (async () => {
          const answer = await runMintSurface<SavedRows>(cli, { action: "disk.saved" }, 30_000);
          return answer.available && answer.sections ? rowsFromSaved(answer) : undefined;
        }),
      fileRows: async () => rowsFromLastScan(JSON.parse(await readFile(join(support, "last-scan.json"), "utf8")))?.rows,
      atlas: async () => atlasEntries(JSON.parse(await readFile(join(support, "volume-atlas-v2.json"), "utf8"))),
      home: options.home ?? homedir(),
    },
    { windowDays: days },
  );
  if (load.status === "ok") return bucketGrowthOverview(load.model, 8, now);
  return growthOverview(await readAtlasHistory(support), days, 8, now);
}
