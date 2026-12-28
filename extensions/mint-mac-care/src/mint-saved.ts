import { execFile } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { formatCompact } from "./mint-cli";
import { groupsFromPresentation } from "./mint-model";
import { pageOptimizable, scannedAgo } from "./recent-answer";
import type { StatusJSON } from "./mint-model";

/**
 * The four groups of the last Scan, from the file Mint saves after it
 * (disk-presentation-v1.json): the bytes the menu bar's Disk ring draws.
 */
export function savedGroups(): StatusJSON["groups"] | undefined {
  try {
    const file = join(homedir(), "Library", "Application Support", "Mint", "disk-presentation-v1.json");
    return groupsFromPresentation(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return undefined;
  }
}

/**
 * The same four groups with the time Mint saved them (the file's modification
 * time): what Free Disk shows within a second while it scans again.
 */
export function savedGroupsAt(): { groups: NonNullable<StatusJSON["groups"]>; at: number } | undefined {
  try {
    const file = join(homedir(), "Library", "Application Support", "Mint", "disk-presentation-v1.json");
    const json = JSON.parse(readFileSync(file, "utf8")) as { scannedAt?: unknown };
    const groups = groupsFromPresentation(json);
    // The Scan's own time; the file's is only when the Disk page last drew it (it redraws without scanning).
    const scanned = typeof json.scannedAt === "string" ? Date.parse(json.scannedAt) : Number.NaN;
    const at = Number.isFinite(scanned) ? scanned : statSync(file).mtimeMs;
    return groups && Number.isFinite(at) ? { groups, at } : undefined;
  } catch {
    return undefined;
  }
}

let pageRead: { file: string; stamp: string | undefined } | undefined;

/** The Disk page's figures as one word: it changes when they do, not each time Mint writes the file again. */
export function pageStamp(): string | undefined {
  try {
    const stat = statSync(join(homedir(), "Library", "Application Support", "Mint", "disk-presentation-v1.json"));
    const file = `${stat.size}:${stat.mtimeMs}`;
    if (pageRead?.file !== file) {
      const saved = savedGroupsAt();
      pageRead = { file, stamp: saved && JSON.stringify(saved) };
    }
    return pageRead.stamp;
  } catch {
    return undefined;
  }
}

/**
 * Mint's last Scan as its menu bar counts it (`disk-opportunity-snapshot.json`): when it ran and what it can free.
 * Every Scan writes it, Mint's hourly look included, and a clean lowers it; the Disk page's file above is written
 * only when that page draws. Undefined when Mint has not scanned on this Mac.
 */
export function lastMintScan(): { at: number; reclaimableBytes: number } | undefined {
  try {
    const file = join(homedir(), "Library", "Application Support", "Mint", "disk-opportunity-snapshot.json");
    return parseOpportunity(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return undefined;
  }
}

/** The menu bar's figure as a line: what can be freed, or that nothing is waiting (after Auto Care, say). */
export function freedLine(bytes: number): string {
  return bytes > 0 ? `${formatCompact(bytes)} can be freed` : "Nothing to free right now";
}

/**
 * The one Disk total Free Disk and Mac Status show: Optimizable + Safe to clean (Yukun, 2026-12-03, V-T1: "Yes, use
 * those", the total without Yours). Yours, What Mint did not sort and Keep are never in it; each keeps its own figure.
 * Both commands call this, so neither holds a second copy of the rule (`freeDiskTotal` is Free Disk's call).
 *
 * Optimizable, one rule in both (2026-11-23): Raycast's own copies look when one is listed (`looked`); else the Disk
 * page's figure (`page`, drawn at `pageAt`) while Mint has not looked at copies since (`copiesAt`, `pageOptimizable`);
 * else not known ("—", `optimizableUnknown`). Safe to clean is known when the command has a Scan's figure for it;
 * else not known ("—", `safeToCleanUnknown`).
 *
 * The total (`getBack`) says what is known and never claims nothing where a part was not looked at (the lead's check of
 * 12-03: only Yours listed read "Nothing to free at this Scan"): the known parts' sum when it is above 0; 0 only when
 * both parts were looked at; otherwise none, and the screens show "—". So Safe to clean listed with Optimizable not
 * known still has a total (VM walk 3 12-03 W3-DA), and so does Optimizable listed with Safe to clean not known.
 * `known`: some part is known, so the screen has figures of its own and no "nothing" from elsewhere stands in.
 *
 * `waiting` (Mac Status only): Safe to clean's figure, the one Free Disk lists, is on its way from Mint (round 11, VM
 * walk 5 F1). No total meanwhile, as Free Disk shows none while it reads Mint's last Scan, and Safe to clean waits
 * ("…"), never "—".
 */
export function diskTotal(input: {
  looked?: number;
  page?: number;
  pageAt?: number;
  copiesAt?: number;
  safeToClean?: number;
  waiting?: boolean;
  /** Safe to clean's read did not answer (Mac Status only). */
  failed?: boolean;
}): {
  getBack?: number;
  optimizable?: number;
  optimizableUnknown: boolean;
  safeToCleanUnknown: boolean;
  known: boolean;
  /** A part's read did not answer and nothing stands in for it: the total says "—", as that part does. */
  totalUnknown: boolean;
} {
  const { safeToClean } = input;
  const optimizable = input.looked ?? pageOptimizable(input.page, input.pageAt, input.copiesAt);
  const known = optimizable !== undefined || safeToClean !== undefined;
  const optimizableUnknown = optimizable === undefined && (input.page !== undefined || safeToClean !== undefined);
  const safeToCleanUnknown = safeToClean === undefined && optimizable !== undefined && !input.waiting;
  const sum = (optimizable ?? 0) + (safeToClean ?? 0);
  const complete = optimizable !== undefined && safeToClean !== undefined;
  // A part that did not answer is not a part that was not looked at: the total never reads smaller than what is there
  // (round 15, VM walk 6 F4).
  const totalUnknown = Boolean(input.failed) && safeToClean === undefined;
  const getBack = known && !input.waiting && !totalUnknown && (sum > 0 || complete) ? sum : undefined;
  return { getBack, optimizable, optimizableUnknown, safeToCleanUnknown, known, totalUnknown };
}

/**
 * Mac Status's search bar: the Disk total with Auto Care's state; with no total, the menu bar's own line once Mint has
 * answered (`answered`), never a wait. Words are drafts for Yukun.
 */
export function statusSearchLine(input: {
  getBack?: number;
  /** Some part of the total is known (`diskTotal`): with no total, Auto Care's state alone, never Mint's "nothing". */
  known?: boolean;
  answered: boolean;
  menuBar?: { at: number; reclaimableBytes: number };
  onFor: string[];
  now?: number;
  /** Safe to clean's figure is on its way (`diskTotal`'s `waiting`): the wait is said, never another figure. */
  waiting?: boolean;
}): string {
  const care = input.onFor.length ? `Auto Care on for ${input.onFor.join(" and ")}` : "Auto Care off";
  if (input.getBack === undefined) {
    if (input.waiting) return "Asking Mint…";
    // A part was not looked at and the rest holds 0: nothing is claimed either way (the lead's check of 12-03).
    if (input.known) return care;
    if (input.answered && input.menuBar)
      return `${freedLine(input.menuBar.reclaimableBytes)} · last Scan ${scannedAgo(input.menuBar.at, input.now)}`;
    return input.answered ? "Mac Status" : "Asking Mint…";
  }
  return `${formatCompact(input.getBack)} can come back · ${care}`;
}

/** The extension's word for what no named part holds (`chipOf` in `mint-panes.ts`). */
const OTHER = "Other";

/** The most labels a Mac Status pane lists under its figure: the pane's room beside Auto Care and the Scan's age. */
export const PARTS_SHOWN = 5;

/**
 * What a Mac Status pane lists under its figure (`headline`): its parts, largest first, adding up to it (contracts.md,
 * "One fact, one expression": a parent equals the sum of the children it lists). VM walk 5 O2: Safe to clean's 17.6
 * GB sat over the Disk page's places, 49.7 GB, and Optimizable's 4.5 GB over 4.04 GB. Parts past `PARTS_SHOWN`, and
 * what the parts do not name, are one more line, "Other" (the extension's own word for rows of no named kind,
 * `chipOf`); a part already called that takes it. Parts that add up to more than the figure are another figure's:
 * none are listed. None for no figure, or no part named.
 */
export function paneParts(
  headline: number | undefined,
  parts: ReadonlyArray<{ title: string; bytes: number }>,
  most = PARTS_SHOWN,
): Array<{ title: string; bytes: number }> {
  if (headline === undefined || !(headline > 0)) return [];
  const named = parts.filter((part) => part.bytes > 0).sort((a, b) => b.bytes - a.bytes);
  const sum = named.reduce((total, part) => total + part.bytes, 0);
  if (!named.length || sum > headline) return [];
  const rest = headline - sum;
  const room = rest > 0 || named.length > most ? most - 1 : most;
  const shown = named.slice(0, room);
  const other = rest + named.slice(room).reduce((total, part) => total + part.bytes, 0);
  if (other <= 0) return shown;
  const own = shown.find((part) => part.title === OTHER);
  const listed = own
    ? shown.map((part) => (part === own ? { title: OTHER, bytes: part.bytes + other } : part))
    : [...shown, { title: OTHER, bytes: other }];
  return listed.sort((a, b) => Number(a.title === OTHER) - Number(b.title === OTHER) || b.bytes - a.bytes);
}

export function parseOpportunity(json: unknown): { at: number; reclaimableBytes: number } | undefined {
  const snapshot = json as { scannedAt?: unknown; reclaimableBytes?: unknown } | undefined;
  const at = typeof snapshot?.scannedAt === "string" ? Date.parse(snapshot.scannedAt) : Number.NaN;
  const bytes = snapshot?.reclaimableBytes;
  return Number.isFinite(at) && typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0
    ? { at, reclaimableBytes: bytes }
    : undefined;
}

/**
 * Mint's storage categories by their stable ids, in the extension's English: never the saved titles, which follow
 * Mint's language (Yukun, 2026-11-13: Chinese beside English in one pane). An id not here is not shown.
 */
export const PLACE_NAMES: Record<string, string> = {
  "storage:applications": "Applications",
  "storage:documents": "Documents",
  "storage:iCloudDrive": "iCloud Drive",
  "storage:mail": "Mail",
  "storage:messages": "Messages",
  "storage:photos": "Photos",
  "storage:music": "Music",
  "storage:tv": "TV",
  "storage:podcasts": "Podcasts",
  "storage:books": "Books",
  "storage:developer": "Developer",
  "storage:trash": "Trash",
  "storage:otherUsers": "Other users",
  "storage:macOS": "macOS",
  "storage:systemData": "System Data",
};

/**
 * Where Mint's last Scan found what can come back, from the same saved file: each storage category with its
 * Optimizable, Safe to clean and Yours bytes, and when that Scan ran. Mac Status and Free Disk show them.
 */
export type SavedPlace = { title: string; optimizable: number; safeToClean: number; yours: number };
export function placesFromPresentation(json: unknown): { scannedAt?: string; places: SavedPlace[] } | undefined {
  const saved = json as
    { scannedAt?: string; tree?: Array<{ id?: string; decisionBytes?: Record<string, number> }> } | undefined;
  if (!saved || !Array.isArray(saved.tree)) return undefined;
  const bytes = (row: { decisionBytes?: Record<string, number> }, keys: string[]) =>
    keys.reduce((sum, key) => sum + Math.max(0, row.decisionBytes?.[key] ?? 0), 0);
  const places = saved.tree
    .filter((row) => typeof row.id === "string" && PLACE_NAMES[row.id])
    .map((row) => ({
      title: PLACE_NAMES[row.id as string],
      optimizable: bytes(row, ["optimizable"]),
      safeToClean: bytes(row, ["rebuildable", "leftovers"]),
      yours: bytes(row, [
        "clutter",
        "compressible",
        "cleanNow",
        "asNeeded",
        "personal",
        "appsAndFiles",
        "duplicatesSimilar",
      ]),
    }));
  return { scannedAt: typeof saved.scannedAt === "string" ? saved.scannedAt : undefined, places };
}

export function savedPlaces(): { scannedAt?: string; places: SavedPlace[] } | undefined {
  try {
    const file = join(homedir(), "Library", "Application Support", "Mint", "disk-presentation-v1.json");
    return placesFromPresentation(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return undefined;
  }
}

/**
 * How many loose files each organized folder would sort, as the menu bar's
 * dropdown last measured it (organize-folder-progress.json): shown at once,
 * then replaced by a fresh preview.
 */
export function savedFolderProgress(organized: Record<string, number> = {}): Record<string, number> {
  try {
    const file = join(homedir(), "Library", "Application Support", "Mint", "organize-folder-progress.json");
    const saved = JSON.parse(readFileSync(file, "utf8")) as Record<string, { total?: number; inPlace?: number }>;
    const counts = Object.fromEntries(
      Object.entries(saved)
        .filter(([, value]) => typeof value.total === "number" && typeof value.inPlace === "number")
        .map(([path, value]) => [path, Math.max(0, (value.total ?? 0) - (value.inPlace ?? 0))]),
    );
    return countsAfterOrganize(counts, statSync(file).mtimeMs, organized);
  } catch {
    return {};
  }
}

/**
 * The menu bar's counts less each folder organized from Raycast since they were written (VM walk 8 12-19 L3: Organize
 * sorted 12 Desktop files, Mint said 2 left, and Mac Status kept "Desktop · 14 to sort" from the file Mint had not
 * written again). Such a folder has no saved count, so Mac Status and Organize count it afresh, as for a new folder.
 */
export function countsAfterOrganize(
  counts: Record<string, number>,
  writtenAt: number,
  organized: Record<string, number>,
): Record<string, number> {
  return Object.fromEntries(Object.entries(counts).filter(([path]) => !((organized[path] ?? 0) > writtenAt)));
}

/**
 * Where Mint has found copies on this Mac before, from its last Optimizable
 * scan (clone-dedupe-scan.json): the sources Optimize Storage lists while it
 * looks again.
 */
export function savedSourceKeys(): string[] {
  try {
    const file = join(homedir(), "Library", "Application Support", "Mint", "clone-dedupe-scan.json");
    const saved = JSON.parse(readFileSync(file, "utf8")) as { given?: Record<string, unknown> };
    return Object.keys(saved.given ?? {});
  } catch {
    return [];
  }
}

/**
 * What each Scan found, as the island keeps it (island-history.json, Mint
 * 1.1.2): the raw text, or nothing when the file is not there.
 */
export function savedIslandHistory(): string | undefined {
  try {
    return readFileSync(join(homedir(), "Library", "Application Support", "Mint", "island-history.json"), "utf8");
  } catch {
    return undefined;
  }
}

/** One of Mint's settings as `defaults read com.mint.app <key>` prints it; undefined when it is not set. */
export function mintDefault(key: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(
      "/usr/bin/defaults",
      ["read", "com.mint.app", key],
      { encoding: "utf8", timeout: 5_000 },
      (error, stdout) => resolve(error ? undefined : stdout.trim()),
    );
  });
}

/**
 * Whether Mint's first run has finished on this Mac, read from Mint's own
 * config (`preferences.hasCompletedOnboarding`, AppConfig.Preferences). False
 * when Mint has never written one (installed from Raycast and never opened) or
 * says false; true when it says true or says nothing (a config from before the
 * flag, which Mint itself reads as finished once it has folders). Raycast can
 * run every request without the first run, but the first run is where Mint
 * sets up its folders and Auto Care, and its clean does not count toward the
 * free week: Mac Status offers Open Mint until it is done.
 */
export function mintSetupFinished(
  file = join(homedir(), "Library", "Application Support", "Mint", "config.json"),
): boolean {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException)?.code !== "ENOENT";
  }
  try {
    const flag = (JSON.parse(text) as { preferences?: { hasCompletedOnboarding?: unknown } }).preferences
      ?.hasCompletedOnboarding;
    return flag !== false;
  } catch {
    return true;
  }
}

/**
 * When Mint last looked at copies (the time `clone-dedupe-scan.json` was written, by Mint's own look or a Raycast
 * one): the Disk page's Optimizable figure from before it no longer says what Mint knows (`pageOptimizable`).
 */
export function lastCopiesLook(): number | undefined {
  try {
    return statSync(join(homedir(), "Library", "Application Support", "Mint", "clone-dedupe-scan.json")).mtimeMs;
  } catch {
    return undefined;
  }
}

/**
 * Which `last-scan.json` is there now (its size and when it was written): `disk.saved`'s rows come from it, and a
 * Scan or a clean writes it again (2026-11-23).
 */
export function lastScanStamp(): string | undefined {
  try {
    const stat = statSync(join(homedir(), "Library", "Application Support", "Mint", "last-scan.json"));
    return `${stat.size}:${Math.round(stat.mtimeMs)}`;
  } catch {
    return undefined;
  }
}
