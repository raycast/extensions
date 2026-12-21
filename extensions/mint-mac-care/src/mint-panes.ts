// What each command lists and the picture beside each row, without Raycast:
// the commands draw these, and the tests and the offline renders call the
// same functions on real data.

import { homedir } from "node:os";
import { formatCompact, plural } from "./mint-cli";
import {
  PILE_COLORS,
  TIER_COLORS,
  attributed,
  displaySource,
  memoryScale,
  sourceOf,
  sourceOrder,
  sourceTitle,
} from "./mint-model";
import { PANE_WIDTH, accent, listSVG, markdownImage } from "./mint-visuals";
import type { Appearance, ListRow } from "./mint-visuals";

export function baseName(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
}

// ---------------------------------------------------------------------------
// Optimize Storage: Optimizable's two halves by the source they live in.
// ---------------------------------------------------------------------------

/**
 * One file Optimize changes: an identical copy that shares its kept file's
 * storage, or (Mint 1.1.3) an idle file stored compressed in place. `reason`
 * is the app's own word for the row ("Identical copy", "Idle file").
 */
export type Copy = {
  id: string;
  path: string;
  /** The file a copy shares its storage with; absent for an idle file. */
  keeper?: string | null;
  estimatedSavingBytes: number;
  kind?: "copy" | "compression";
  reason?: string;
  fileKind?: string;
};
export type OptimizeScan = { sessionID: string; complete?: boolean; includesCompressions?: boolean; items: Copy[] };
/**
 * Mint 1.1.3's `disk.optimize.present`: the review's items the Disk page
 * offers against a Scan's rows, and the rows the page leaves out because the
 * same file is offered to share instead.
 */
export type OptimizePresent = { offeredItemIDs: string[]; supersededDiskItemIDs: string[] };
/** One file and its copies within one source, or one idle file: a file counts where it lives, as the app counts it. */
export type CopyGroup = {
  id: string;
  keeper: string;
  source: string;
  copies: Copy[];
  bytes: number;
  kind: "copy" | "compression";
};
export type Source = { key: string; groups: CopyGroup[]; bytes: number };

export const isCompression = (copy: Copy): boolean => copy.kind === "compression";

/** The scan's items the Disk page lists: all of them until Mint has said which. */
export function presented(scan: OptimizeScan | undefined, present: OptimizePresent | undefined): Copy[] {
  const items = scan?.items ?? [];
  if (!present) return items;
  const offered = new Set(present.offeredItemIDs);
  return items.filter((item) => offered.has(item.id));
}

export function groupCopies(copies: Copy[], home = homedir()): CopyGroup[] {
  const byID = new Map<string, CopyGroup>();
  for (const copy of copies) {
    const source = sourceOf(copy.path, home);
    const compression = isCompression(copy);
    const keeper = compression ? copy.path : (copy.keeper ?? copy.path);
    const id = compression ? `${source}\u0000${copy.path}\u0000compression` : `${source}\u0000${keeper}`;
    const group = byID.get(id) ?? {
      id,
      keeper,
      source,
      copies: [],
      bytes: 0,
      kind: compression ? ("compression" as const) : ("copy" as const),
    };
    group.copies.push(copy);
    group.bytes += Math.max(0, copy.estimatedSavingBytes);
    byID.set(id, group);
  }
  return [...byID.values()].sort((a, b) => b.bytes - a.bytes);
}

export function sourcesOf(groups: CopyGroup[]): Source[] {
  const bySource = new Map<string, Source>();
  for (const group of groups) {
    const source = bySource.get(group.source) ?? { key: group.source, groups: [], bytes: 0 };
    source.groups.push(group);
    source.bytes += group.bytes;
    bySource.set(group.source, source);
  }
  return [...bySource.values()].sort((a, b) => sourceOrder(a.key) - sourceOrder(b.key) || b.bytes - a.bytes);
}

/** The sources a scan can fill, before it has: these three on every Mac, the AI tools Mint has found here before. */
export function expectedSources(seen: string[]): Source[] {
  const keys = new Set(["files", "apps", "tmp", ...seen.map(displaySource)]);
  return [...keys]
    .sort((a, b) => sourceOrder(a) - sourceOrder(b) || a.localeCompare(b))
    .map((key) => ({ key, groups: [], bytes: 0 }));
}

/** The scan's sources, with Files, Apps & data and Temporary files listed even when empty. */
export function sourcesWithBase(found: Source[]): Source[] {
  const keys = new Set(found.map((source) => source.key));
  const empty = ["files", "apps", "tmp"].filter((key) => !keys.has(key)).map((key) => ({ key, groups: [], bytes: 0 }));
  // A source with nothing to give back goes last (2026-11-20: Free Disk opened on "Files · None").
  return [...found, ...empty].sort(
    (a, b) =>
      Number(a.bytes === 0) - Number(b.bytes === 0) || sourceOrder(a.key) - sourceOrder(b.key) || b.bytes - a.bytes,
  );
}

/** How many files a run changes, in the app's words: copies that share, idle files compressed. */
export function optimizableCount(copies: number, idle: number): string {
  if (idle === 0)
    return `${plural(copies, "file")} ${copies === 1 ? "shares its" : "share their"} copies · nothing deleted`;
  if (copies === 0) return `${plural(idle, "idle file")} stored compressed · nothing deleted`;
  return `${plural(copies, "copy", "copies")} shared, ${plural(idle, "idle file")} compressed · nothing deleted`;
}

/** A group's line in a list: its copies, or the app's word for an idle file. */
export function groupDetail(group: { kind?: "copy" | "compression"; copies: Copy[] }): string {
  return group.kind === "compression" ? (group.copies[0]?.reason ?? "Idle file") : `${group.copies.length + 1} copies`;
}

/**
 * `bothHalves`: this Mint lists idle files too (1.1.3), so an empty source
 * says nothing to optimize, not only no copies.
 */
export function sourcePicture(
  source: Source,
  all: Source[],
  appearance: Appearance,
  state: RunState = {},
  bothHalves = false,
): string {
  const struck = state.struck ?? new Set<string>();
  const gone = state.gone ?? new Set<string>();
  const ids = (group: CopyGroup) => group.copies.map((copy) => copy.id);
  const listed = source.groups.filter((group) => !isDone(ids(group), gone));
  const left = listed.filter((group) => !isDone(ids(group), struck));
  const remainingOf = (groups: CopyGroup[]) =>
    groups.reduce((sum, group) => sum + (isDone(ids(group), struck) ? 0 : group.bytes), 0);
  const shown = listed.slice(0, 10);
  const rows: ListRow[] = shown.map((group) => ({
    title: baseName(group.keeper),
    detail: state.receipt && !isDone(ids(group), struck) ? "kept" : groupDetail(group),
    value: formatCompact(group.bytes),
    struck: isDone(ids(group), struck),
  }));
  const leftIdle = left.filter((group) => group.kind === "compression").length;
  const label = state.running
    ? state.running
    : state.receipt
      ? left.length
        ? `${formatCompact(state.receipt.bytes)} ${state.receipt.text} · ${left.length} kept`
        : `${state.receipt.text} · ${plural(source.groups.length, "file")}`
      : source.groups.length
        ? optimizableCount(left.length - leftIdle, leftIdle)
        : bothHalves
          ? "Nothing to optimize here right now"
          : "No identical copies here right now";
  const value =
    state.receipt && left.length === 0
      ? formatCompact(state.receipt.bytes)
      : source.groups.length || state.receipt
        ? formatCompact(remainingOf(source.groups))
        : "None";
  const parts = all.map((other) => ({ bytes: remainingOf(other.groups), lit: other.key === source.key }));
  const picture = listSVG({
    appearance,
    value,
    label,
    color: TIER_COLORS.optimizable,
    rows,
    more: listed.length > shown.length ? `+${listed.length - shown.length} more · ⌘↵` : undefined,
    whole: all.length > 1 && remainingOf(source.groups) > 0 ? parts : undefined,
  });
  return markdownImage(picture.svg, PANE_WIDTH, picture.height);
}

// ---------------------------------------------------------------------------
// Free Disk: the Disk page's groups.
// ---------------------------------------------------------------------------

export type DiskItem = {
  id: string;
  label: string;
  path: string;
  sizeBytes: number;
  defaultSelected: boolean;
  tier: "recommended" | "needs-review";
  /** Mint 1.0.81: the Disk page's group and its chip there. */
  group?: string | null;
  chip?: string | null;
  /** Why the Disk page would not let this row be ticked now (its `blockingReason`), or null. */
  blockedReason?: string | null;
  /** The agent whose data this is (`claude`, `codex`…), or null: Free Disk draws that app's icon on the row. */
  agentSource?: string | null;
  /** Mint 1.2.8, Free Disk only: a Keep row's verdict, as the Disk page's box asks it (`RaycastKeepRemoval`). */
  keepRemoval?: KeepRemoval | null;
};
/**
 * Whether the person may remove a Keep row (Mint 1.2.8, `RaycastKeepRemoval.listing`): the Disk page's verdict, the
 * page's reason when it stays, and, when it can go, its whole size and what goes with it in the page's words.
 */
export type KeepRemoval = {
  removable: boolean;
  /** Held for now (something runs inside it): a dimmed box on the page, with `reason`. */
  held: boolean;
  reason?: string | null;
  kind?: string | null;
  /** What removing it takes: the folder's whole size (`KeepRemovalPolicy.wholeBytes`). */
  bytes: number;
  /** What goes with it (`KeepRemovalConfirmation.consequenceLine`), in the order the page's dialog states them. */
  consequence?: string | null;
  consequenceOrder?: number | null;
};
/** Mint 1.2.8: Keep as the Disk page lists it, for Free Disk's person request only; absent from an older Mint. */
export type DiskKeep = { rows: DiskItem[]; omittedCount?: number; omittedBytes?: number };
export type DiskSection = { id: string; title: string; items: DiskItem[] };
export type DiskScan = { sessionID: string; notice?: string | null; sections: DiskSection[]; keep?: DiskKeep | null };

/** Whether a Keep row may be ticked: only when Mint says the Disk page would tick it (feature detection, not a version). */
export function keepRemovable(entry: Pick<Entry, "item">): boolean {
  return entry.item?.keepRemoval?.removable === true;
}

/**
 * The Disk page's groups. `keep` is its read-only fourth (DiskFlowDrawer.swift `DiskDrawerKeepScope`, Yukun 2026-09-26:
 * "用户只能看，但是不能删"): listed by Free Disk so every row of Mint's last Scan is there, never ticked or acted on, and
 * left out of `bucketKeys`, so no total counts it as something to free.
 */
export type BucketKey = "optimizable" | "safeToClean" | "yours" | "look" | "keep";
/** One row of a group; `ids` are the request ids it stands for (a file and its copies are one row). */
export type Entry = {
  id: string;
  ids: string[];
  title: string;
  detail?: string;
  path: string;
  bytes: number;
  item?: DiskItem;
  /** Optimizable only: a file and its copies, or one idle file. */
  kind?: "copy" | "compression";
};
/**
 * Whether a row starts ticked in Free Disk's review, as the Disk page's Safe to clean starts
 * (`safeToCleanStartingTicks`, detectors.md 2026-10-28 "all of it starts ticked"): every row there but one the page
 * blocks (`blockedReason`), a Git worktree git can rebuild included (Yukun, 2026-11-22: "和 App 一样勾上"). The
 * surface's `defaultSelected` is the older recommendation, not the page's tick, so it is not read here. Optimizable
 * starts ticked (nothing is deleted); Yours starts empty, the person's own.
 */
export function startsTicked(bucket: BucketKey, entry: Entry): boolean {
  if (bucket === "yours" || bucket === "look" || bucket === "keep") return false;
  return !entry.item?.blockedReason;
}

export type Bucket = {
  key: BucketKey;
  title: string;
  color: string;
  entries: Entry[];
  bytes: number;
  /** Optimizable from a Mint that lists idle files too (1.1.3). */
  bothHalves?: boolean;
};

const BUCKETS: Record<BucketKey, { title: string; color: string }> = {
  optimizable: { title: "Optimizable", color: TIER_COLORS.optimizable },
  safeToClean: { title: "Safe to clean", color: TIER_COLORS.safeToClean },
  yours: { title: "Yours", color: TIER_COLORS.yours },
  look: { title: "Needs a look", color: TIER_COLORS.yours },
  keep: { title: "Keep", color: TIER_COLORS.keep },
};

/**
 * The groups a scan will fill, before it has: they are always there, only
 * what is in them changes. A Mint that states the Disk page's groups gets
 * Yours; an older one states only what is safe without a look.
 */
/**
 * A group's chips, as the Disk page's side pane has them over its rows (2026-11-20): Optimizable by where a file is
 * (Codex, Claude Code, Cursor, your files, app data, temporary files), the other groups by Mint's own chip for the
 * row ("Caches", "Developer junk", "Claude Code"…). Largest first.
 */
export type Chip = { title: string; bytes: number; count: number };
export function chipOf(key: BucketKey, entry: Entry, home = homedir()): string {
  if (key === "optimizable") return sourceTitle(sourceOf(entry.path, home));
  return entry.detail?.trim() || "Other";
}
export function chipsOf(key: BucketKey, entries: Entry[], home = homedir()): Chip[] {
  const byTitle = new Map<string, Chip>();
  for (const entry of entries) {
    const title = chipOf(key, entry, home);
    const chip = byTitle.get(title) ?? { title, bytes: 0, count: 0 };
    chip.bytes += entry.bytes;
    chip.count += 1;
    byTitle.set(title, chip);
  }
  return [...byTitle.values()].sort((a, b) => b.bytes - a.bytes || a.title.localeCompare(b.title));
}

export function bucketKeys(grouped: boolean): BucketKey[] {
  return ["optimizable", "safeToClean", grouped ? "yours" : "look"];
}

export function emptyBucket(key: BucketKey): Bucket {
  return { key, ...BUCKETS[key], entries: [], bytes: 0 };
}

/** Whether `path` is `folder` or inside it. */
function isAtOrUnder(path: string, folder: string): boolean {
  const trimmed = folder.replace(/\/+$/, "");
  return path === trimmed || path.startsWith(`${trimmed}/`);
}

/**
 * The scan's rows in the Disk page's groups, every group listed even when
 * empty. Mint 1.0.81 states each row's group; an older Mint states only
 * whether it is safe without a look, so its other rows are "Needs a look"
 * rather than guessed into Yours. Keep is left out: nothing in it can go.
 *
 * A file is counted in one group only, as the Disk page counts it. Mint
 * 1.1.3 says which Optimizable files the page offers against these rows
 * (`present`); until it has, or from an older Mint, a copy at or under a
 * listed row is that row's and leaves Optimizable, so the headline never
 * counts its bytes twice.
 */
export function bucketsOf(
  scan: DiskScan | undefined,
  copies: OptimizeScan | undefined,
  grouped: boolean,
  present?: OptimizePresent,
  /** Free Disk's list (2026-11-23): Keep too, the catch-all for every row of a Mint that states groups that no other
   *  group takes, so the list holds every row Mint answered. */
  withKeep = false,
): Bucket[] {
  const items = scan?.sections.flatMap((section) => section.items) ?? [];
  const stated = items.length ? items.some((item) => item.group !== undefined) : grouped;
  const superseded = new Set(present?.supersededDiskItemIDs ?? []);
  const entries: Record<BucketKey, Entry[]> = { optimizable: [], safeToClean: [], yours: [], look: [], keep: [] };
  for (const section of scan?.sections ?? []) {
    for (const item of section.items) {
      if (superseded.has(item.id)) continue;
      const key: BucketKey | undefined = !stated
        ? item.tier === "recommended"
          ? "safeToClean"
          : "look"
        : item.group === "rebuildable" || item.group === "leftovers"
          ? "safeToClean"
          : item.group === "clutter" || item.group === "compressible"
            ? "yours"
            : // Optimizable is the copies look's; a Disk row there would be acted on with the wrong session.
              withKeep && item.group !== "optimizable"
              ? "keep"
              : undefined;
      if (!key) continue;
      entries[key].push({
        id: item.id,
        ids: [item.id],
        title: item.label,
        detail: item.chip ?? section.title,
        path: item.path,
        bytes: Math.max(0, item.sizeBytes),
        item,
      });
    }
  }
  const claimed = [...entries.safeToClean, ...entries.yours, ...entries.look].map((entry) => entry.path);
  const offered = present
    ? presented(copies, present)
    : (copies?.items ?? []).filter((copy) => !claimed.some((folder) => isAtOrUnder(copy.path, folder)));
  const byKeeper = new Map<string, Entry>();
  for (const copy of offered) {
    if (isCompression(copy)) {
      entries.optimizable.push({
        id: copy.id,
        ids: [copy.id],
        title: baseName(copy.path),
        detail: copy.reason ?? "Idle file",
        path: copy.path,
        bytes: Math.max(0, copy.estimatedSavingBytes),
        kind: "compression",
      });
      continue;
    }
    const keeper = copy.keeper ?? copy.path;
    const entry = byKeeper.get(keeper) ?? {
      id: keeper,
      ids: [],
      title: baseName(keeper),
      path: keeper,
      bytes: 0,
      kind: "copy" as const,
    };
    entry.ids.push(copy.id);
    entry.bytes += Math.max(0, copy.estimatedSavingBytes);
    entry.detail = `${entry.ids.length + 1} copies`;
    byKeeper.set(keeper, entry);
  }
  entries.optimizable.push(...byKeeper.values());
  // Mint 1.2.8: Keep as the Disk page lists it, each row once; a Scan row the page's list does not name stays the
  // catch-all's. An older Mint sends no `keep`: the catch-all alone, read-only.
  if (withKeep && stated && scan?.keep?.rows?.length) {
    const listed = scan.keep.rows.map((item): Entry => ({
      id: item.id,
      ids: [item.id],
      title: item.label,
      detail: item.chip ?? "Keep",
      path: item.path,
      bytes: Math.max(0, item.sizeBytes),
      item,
    }));
    const ids = new Set(listed.map((entry) => entry.id));
    const paths = new Set(listed.map((entry) => entry.path));
    entries.keep = [...listed, ...entries.keep.filter((entry) => !ids.has(entry.id) && !paths.has(entry.path))];
  }
  return [...bucketKeys(stated), ...(withKeep && stated ? (["keep"] as const) : [])].map((key) => {
    const rows = entries[key].sort((a, b) => b.bytes - a.bytes);
    return {
      ...emptyBucket(key),
      entries: rows,
      bytes: rows.reduce((sum, entry) => sum + entry.bytes, 0),
      ...(key === "optimizable" && copies?.includesCompressions ? { bothHalves: true } : {}),
    };
  });
}

/** A row is done when every item it stands for is. */
export function isDone(ids: string[], done: ReadonlySet<string>): boolean {
  return ids.length > 0 && ids.every((id) => done.has(id));
}

/** What is still there: rows not struck yet. */
export function remainingBytes(entries: Entry[], struck: ReadonlySet<string>): number {
  return entries.reduce((sum, entry) => sum + (isDone(entry.ids, struck) ? 0 : entry.bytes), 0);
}

/** How a group reads while Mint works on it and after. */
export type RunState = {
  struck?: ReadonlySet<string>;
  gone?: ReadonlySet<string>;
  /** The run's words while it goes on ("Cleaning · 12 of 70"). */
  running?: string;
  /** The run's share done while it goes on (`runFraction`): its bar. */
  progress?: number;
  /** After the run: what it gave back and how to say it ("freed", "back · nothing deleted"), and which rows it asked
   *  for when it was not all of them (Quit Chosen): only those can have "kept running". */
  receipt?: { bytes: number; text: string; asked?: readonly string[] };
};

const EMPTY_LABELS: Record<BucketKey, string> = {
  optimizable: "No identical copies to share right now",
  safeToClean: "Nothing your apps make again right now",
  yours: "Nothing of yours to choose right now",
  look: "Nothing that needs a look right now",
  keep: "Nothing Mint leaves as it is",
};

export function bucketPicture(
  bucket: Bucket,
  all: Bucket[],
  appearance: Appearance,
  state: RunState = {},
  limit = 10,
): string {
  const struck = state.struck ?? new Set<string>();
  const gone = state.gone ?? new Set<string>();
  const listed = bucket.entries.filter((entry) => !isDone(entry.ids, gone));
  const left = listed.filter((entry) => !isDone(entry.ids, struck));
  const remaining = remainingBytes(bucket.entries, struck);
  const shown = listed.slice(0, limit);
  const rows: ListRow[] = shown.map((entry) => ({
    title: entry.title,
    detail: state.receipt && !isDone(entry.ids, struck) ? "kept" : entry.detail,
    value: formatCompact(entry.bytes),
    struck: isDone(entry.ids, struck),
  }));
  const leftIdle = left.filter((entry) => entry.kind === "compression").length;
  const count =
    bucket.key === "optimizable"
      ? optimizableCount(left.length - leftIdle, leftIdle)
      : bucket.key === "safeToClean"
        ? `${plural(left.length, "item")} your apps make again`
        : `${plural(left.length, "item")} for you to choose`;
  const gonePlural = bucket.key === "optimizable" ? "file" : "item";
  const label = state.running
    ? state.running
    : state.receipt
      ? left.length
        ? `${formatCompact(state.receipt.bytes)} ${state.receipt.text} · ${left.length} kept`
        : `${state.receipt.text} · ${plural(bucket.entries.length, gonePlural)}`
      : bucket.entries.length
        ? count
        : bucket.bothHalves
          ? "Nothing to optimize right now"
          : EMPTY_LABELS[bucket.key];
  const value =
    state.receipt && left.length === 0
      ? formatCompact(state.receipt.bytes)
      : bucket.entries.length || state.receipt
        ? formatCompact(remaining)
        : "None";
  const parts = all.map((other) => ({
    bytes: remainingBytes(other.entries, struck),
    lit: other.key === bucket.key,
  }));
  const picture = listSVG({
    appearance,
    value,
    label,
    color: bucket.color,
    rows,
    more: listed.length > shown.length ? `+${listed.length - shown.length} more · ↵` : undefined,
    // An empty group has no part of the whole to light: no bar.
    whole: all.length > 1 && remaining > 0 ? parts : undefined,
    progress: state.running ? state.progress : undefined,
  });
  return markdownImage(picture.svg, PANE_WIDTH, picture.height);
}

// ---------------------------------------------------------------------------
// Free Memory: the Memory page's piles.
// ---------------------------------------------------------------------------

export type MemoryItem = {
  id: string;
  name: string;
  bytes: number;
  processCount: number;
  bundleIdentifier?: string | null;
  bundlePath?: string | null;
  agentKind?: string | null;
  selectable: boolean;
  advanced: boolean;
  needsReview: boolean;
  defaultSelected: boolean;
  /**
   * The Memory page's own pile for this app (Mint 1.2.1, `MemoryTabView.partition`); absent from Mint 1.2.0, and
   * null for a row the page shows in no pile.
   */
  pile?: "idle" | "inUse" | "keep" | null;
};
export type MemoryScan = {
  sessionID: string;
  detailsUnavailable: boolean;
  usedBytes?: number | null;
  totalBytes?: number | null;
  items: MemoryItem[];
};

export type PileKey = "idle" | "inUse" | "askFirst";
/** An app with the memory it frees, in the same currency as the receipt (attributed, never above used). */
export type MemoryApp = MemoryItem & { size: number };
export type Pile = { key: PileKey; title: string; color: string; apps: MemoryApp[]; bytes: number };

const PILES: Array<{ key: PileKey; title: string; color: string }> = [
  { key: "idle", title: "Idle", color: PILE_COLORS.idle },
  { key: "inUse", title: "In use", color: PILE_COLORS.inUse },
  { key: "askFirst", title: "Ask first", color: PILE_COLORS.keep },
];

/**
 * Which pile an app is in. Mint 1.2.1 names the Memory page's own pile, so
 * Idle is exactly the page's Idle (what the island and the dropdown quit);
 * Mint 1.2.0 does not, and Idle is what it ticks by itself (`defaultSelected`).
 * Ask first needs a forced quit, is on the Ignore list, or is the page's Keep.
 */
export function pileKey(item: MemoryItem): PileKey {
  if (item.pile !== undefined) {
    if (item.pile === "idle") return "idle";
    if (item.pile === "keep") return "askFirst";
    return item.advanced || item.needsReview ? "askFirst" : "inUse";
  }
  return item.defaultSelected ? "idle" : item.advanced || item.needsReview ? "askFirst" : "inUse";
}

/**
 * The apps Mint can quit, in the Memory page's piles (`pileKey`). Sizes are
 * attributed over everything running, so they add up to what quitting gives back.
 */
export function pilesOf(scan: MemoryScan | undefined): Pile[] {
  const items = scan?.items ?? [];
  const scale = memoryScale(
    items.map((item) => item.bytes),
    scan?.usedBytes,
  );
  const apps: Record<PileKey, MemoryApp[]> = { idle: [], inUse: [], askFirst: [] };
  for (const item of items) {
    if (!item.selectable) continue;
    apps[pileKey(item)].push({ ...item, size: attributed(item.bytes, scale) });
  }
  return PILES.map((pile) => {
    const rows = apps[pile.key].sort((a, b) => b.size - a.size);
    return { ...pile, apps: rows, bytes: rows.reduce((sum, app) => sum + app.size, 0) };
  }).filter((pile) => pile.apps.length > 0);
}

/** Every pile, empty ones too, once any holds an app: the piles are always there, only what is in them changes. */
export function everyPile(piles: Pile[]): Pile[] {
  if (piles.length === 0) return [];
  return PILES.map((pile) => piles.find((found) => found.key === pile.key) ?? { ...pile, apps: [], bytes: 0 });
}

const EMPTY_PILES: Record<PileKey, string> = {
  idle: "No app is sitting idle right now",
  inUse: "No other app is in use",
  askFirst: "Nothing that needs care to quit",
};

/** A pile's memory among everything in use, then its apps. */
export function pilePicture(
  pile: Pile,
  piles: Pile[],
  used: number,
  appearance: Appearance,
  state: RunState = {},
): string {
  const struck = state.struck ?? new Set<string>();
  const gone = state.gone ?? new Set<string>();
  const listed = pile.apps.filter((app) => !gone.has(app.id));
  const left = listed.filter((app) => !struck.has(app.id));
  const remaining = left.reduce((sum, app) => sum + app.size, 0);
  const asked = state.receipt?.asked ? new Set(state.receipt.asked) : undefined;
  const kept = state.receipt ? left.filter((app) => !asked || asked.has(app.id)) : [];
  // Counted from the whole pile: by the time the receipt shows, the strike has folded the quit apps out of `listed`.
  const quit = pile.apps.filter((app) => asked?.has(app.id) && struck.has(app.id)).length;
  const shown = listed.slice(0, 10);
  const rows: ListRow[] = shown.map((app) => ({
    title: app.name,
    detail: kept.includes(app) ? "kept running" : app.agentKind ? `running ${app.agentKind}` : undefined,
    value: formatCompact(app.size),
    struck: struck.has(app.id),
  }));
  const listedBytes = piles.reduce((sum, other) => sum + other.bytes, 0);
  const count = `${plural(left.length, "app")} ${pile.key === "idle" ? "nobody is using" : pile.key === "inUse" ? "you are using" : "to quit with care"}`;
  const picture = listSVG({
    appearance,
    value:
      state.receipt && left.length === 0
        ? formatCompact(state.receipt.bytes)
        : pile.apps.length
          ? formatCompact(remaining)
          : "None",
    label:
      state.running ??
      (state.receipt
        ? left.length === 0
          ? `${state.receipt.text} · ${plural(pile.apps.length, "app")} quit`
          : kept.length
            ? `${formatCompact(state.receipt.bytes)} ${state.receipt.text} · ${kept.length} kept running`
            : `${formatCompact(state.receipt.bytes)} ${state.receipt.text} · ${plural(quit, "app")} quit`
        : pile.apps.length
          ? count
          : EMPTY_PILES[pile.key]),
    color: pile.color,
    rows,
    more:
      listed.length > shown.length
        ? `+${listed.length - shown.length} more · ${pile.key === "idle" ? "⌘↵" : "↵"}`
        : undefined,
    whole:
      remaining > 0
        ? [
            ...piles.map((other) => ({
              bytes: other.apps.reduce((sum, app) => sum + (struck.has(app.id) ? 0 : app.size), 0),
              lit: other.key === pile.key,
            })),
            { bytes: Math.max(0, used - listedBytes), lit: false },
          ]
        : undefined,
  });
  return markdownImage(picture.svg, PANE_WIDTH, picture.height);
}

// ---------------------------------------------------------------------------
// Organize a Folder.
// ---------------------------------------------------------------------------

export type Template = "media" | "time" | "source" | "topics";

export const TEMPLATES: Array<{ id: Template; title: string }> = [
  { id: "media", title: "By type" },
  { id: "time", title: "By date" },
  { id: "source", title: "By source" },
  { id: "topics", title: "By topic" },
];

export type Folder = {
  path: string;
  enabled?: boolean;
  organizeTemplate?: Template;
  organizeOnArrival?: boolean;
};

export type SortResult = {
  filesMoved: number;
  filesSkipped?: number;
  alreadyInPlaceCount?: number;
  categoryCounts?: Record<string, number>;
  plannedSamples?: Record<string, string[]>;
  needsReviewPaths?: string[];
  errors?: string[];
  organizeFailures?: Array<{ path?: string; message?: string }>;
  handlingReviewBlockedCount?: number;
  /** Files the week's free allowance kept in place (OrganizerEngine). */
  planLimitBlockedCount?: number;
};

export function templateTitle(template: Template | undefined): string {
  return TEMPLATES.find((entry) => entry.id === template)?.title ?? "By type";
}

/** Where a folder's loose files go: the count to sort, sorted against in place, then each destination. */
export function destinationsPicture(
  folder: Folder,
  care: string,
  result: SortResult | undefined,
  toSort: number | undefined,
  appearance: Appearance,
  state: RunState = {},
): string {
  const struck = state.struck ?? new Set<string>();
  const gone = state.gone ?? new Set<string>();
  const template = templateTitle(folder.organizeTemplate).toLowerCase();
  const inPlace = result?.alreadyInPlaceCount ?? 0;
  const destinations = Object.entries(result?.categoryCounts ?? {})
    .filter(([category, count]) => count > 0 && !gone.has(category))
    .sort((a, b) => b[1] - a[1]);
  const sorted = Object.entries(result?.categoryCounts ?? {})
    .filter(([category]) => struck.has(category))
    .reduce((sum, [, count]) => sum + count, 0);
  const left = toSort === undefined ? undefined : Math.max(0, toSort - sorted);
  const shown = destinations.slice(0, 10);
  const rows: ListRow[] = shown.map(([category, count]) => ({
    title: category,
    detail: result?.plannedSamples?.[category]?.[0],
    value: plural(count, "file"),
    struck: struck.has(category),
  }));
  const picture = listSVG({
    appearance,
    value: left === undefined ? "…" : left === 0 ? "Tidy" : `${left.toLocaleString("en-US")} to sort`,
    label:
      state.running ??
      state.receipt?.text ??
      `${template} · ${care === "Off" ? "organized when you ask" : care.toLowerCase()}`,
    color: accent(appearance),
    rows,
    more: destinations.length > shown.length ? `+${destinations.length - shown.length} more · ⌘↵` : undefined,
    whole:
      result && (left ?? 0) > 0
        ? [
            { bytes: left ?? 0, lit: true },
            { bytes: inPlace, lit: false },
          ]
        : undefined,
  });
  return markdownImage(picture.svg, PANE_WIDTH, picture.height);
}

// ---------------------------------------------------------------------------
// Uninstall App.
// ---------------------------------------------------------------------------

export type Remnant = {
  id: string;
  category: string;
  categoryTitle: string;
  label: string;
  path: string;
  sizeBytes: number;
  sizeHuman?: string;
  boundary: "ordinary" | "needs-review" | "protected";
  requiresAdmin: boolean;
  defaultSelected: boolean;
  selectable: boolean;
};

export type UninstallScan = {
  sessionID: string;
  appName: string;
  appPath: string;
  bundleIdentifier: string;
  itemCount: number;
  totalBytes: number;
  items: Remnant[];
};

/** What ↵ removes: the app and every leftover that is not on the Ignore list. */
export function uninstallPlan(scan: UninstallScan): { items: Remnant[]; bytes: number } {
  const items = scan.items.filter((item) => item.selectable && item.boundary === "ordinary");
  return { items, bytes: items.reduce((sum, item) => sum + Math.max(0, item.sizeBytes), 0) };
}

/** The app first, then what it left, largest first. */
export function orderedRemnants(scan: UninstallScan): Remnant[] {
  return [...scan.items].sort(
    (a, b) => Number(b.category === "app-bundle") - Number(a.category === "app-bundle") || b.sizeBytes - a.sizeBytes,
  );
}

export function appPicture(scan: UninstallScan, appearance: Appearance, state: RunState = {}): string {
  const struck = state.struck ?? new Set<string>();
  const gone = state.gone ?? new Set<string>();
  const plan = uninstallPlan(scan);
  const ordered = orderedRemnants(scan).filter((item) => !gone.has(item.id));
  const shown = ordered.slice(0, 10);
  const rows: ListRow[] = shown.map((item) => ({
    title: item.category === "app-bundle" ? scan.appName : item.label,
    detail:
      item.boundary === "protected" || (state.receipt && !struck.has(item.id))
        ? "kept"
        : item.boundary === "needs-review"
          ? "you choose"
          : item.category === "app-bundle"
            ? "App"
            : item.categoryTitle,
    value: formatCompact(item.sizeBytes),
    struck: struck.has(item.id),
  }));
  const leftovers = plan.items.filter((item) => item.category !== "app-bundle").length;
  const remaining = plan.items.reduce((sum, item) => sum + (struck.has(item.id) ? 0 : Math.max(0, item.sizeBytes)), 0);
  const picture = listSVG({
    appearance,
    value: state.receipt ? formatCompact(state.receipt.bytes) : formatCompact(remaining),
    label:
      state.running ??
      state.receipt?.text ??
      (leftovers
        ? `${scan.appName} and ${plural(leftovers, "leftover")} · to the Trash`
        : `${scan.appName} · to the Trash`),
    color: TIER_COLORS.yours,
    rows,
    more: ordered.length > shown.length ? `+${ordered.length - shown.length} more · ⌘↵` : undefined,
  });
  return markdownImage(picture.svg, PANE_WIDTH, picture.height);
}

// ---------------------------------------------------------------------------
// Undo Mint Action.
// ---------------------------------------------------------------------------

export type UndoBatch = {
  id: string;
  kind: "journal" | "agent-archive";
  timestamp: string;
  trigger: string;
  folderPath: string;
  operationCount: number;
  totalBytes: number;
  fileNames: string[];
  /** Mint 1.0.81: the largest ten and the folder each went to. */
  files?: Array<{ name: string; bytes: number; to?: string | null }>;
};

export type UndoKind = "organize" | "trash" | "uninstall" | "optimize" | "other";

export function undoKind(trigger: string): UndoKind {
  if (trigger === "agent-optimize") return "optimize";
  if (trigger === "uninstall") return "uninstall";
  if (trigger.includes("organize") || trigger === "move") return "organize";
  if (trigger === "declutter" || trigger.includes("cleanup") || trigger.includes("disk") || trigger.includes("trash")) {
    return "trash";
  }
  return "other";
}

export function undoTitle(batch: UndoBatch): string {
  const folder = baseName(batch.folderPath);
  switch (undoKind(batch.trigger)) {
    case "organize":
      return `Organized ${folder}`;
    case "uninstall": {
      const app = batch.fileNames.find((name) => name.endsWith(".app"));
      return app ? `Uninstalled ${app.replace(/\.app$/, "")}` : "Uninstalled an app";
    }
    case "optimize":
      return `Optimized ${batch.fileNames[0] ?? "a conversation"}`;
    case "trash":
      return `Moved ${plural(batch.operationCount, "item")} to the Trash`;
    default:
      return `Changed ${plural(batch.operationCount, "item")} in ${folder}`;
  }
}

/** What Undo puts back: how much, then the largest files and where each went. */
export function undoPicture(batch: UndoBatch, appearance: Appearance): string {
  const kind = undoKind(batch.trigger);
  const files = batch.files ?? batch.fileNames.map((name) => ({ name, bytes: 0, to: undefined }));
  const rows: ListRow[] = files.map((file) => ({
    title: file.name,
    detail: kind === "organize" && file.to ? `→ ${file.to}` : undefined,
    value: file.bytes > 0 ? formatCompact(file.bytes) : "",
  }));
  const value = kind === "organize" ? plural(batch.operationCount, "file") : formatCompact(batch.totalBytes);
  const label =
    kind === "organize"
      ? `go back to ${baseName(batch.folderPath)}`
      : kind === "optimize"
        ? "of screenshots go back into the conversation"
        : `${plural(batch.operationCount, "item")} come back from the Trash`;
  const picture = listSVG({
    appearance,
    value,
    label,
    color: kind === "organize" ? accent(appearance) : kind === "optimize" ? TIER_COLORS.optimizable : TIER_COLORS.yours,
    rows,
    more: batch.operationCount > rows.length && rows.length ? `+${batch.operationCount - rows.length} more` : undefined,
  });
  return markdownImage(picture.svg, PANE_WIDTH, picture.height);
}

/**
 * The rows a removal finished, from what Mint reported. Mint names a failure
 * by the path it failed on, which for a row holding many files is a file
 * inside it, so a row is kept when a named failure is at or under its path.
 * When Mint counts more failures than it names, the rows cannot be told
 * apart and none is struck: a row that may still be on disk never leaves.
 */
export function finishedRows<T extends { id: string; path: string }>(
  rows: T[],
  failedCount: number,
  failures: Array<{ path: string }> | undefined,
): string[] {
  const named = (failures ?? []).map((failure) => failure.path);
  if (failedCount > named.length) return [];
  const inside = (row: T) => {
    const folder = row.path.endsWith("/") ? row.path : `${row.path}/`;
    return named.some((path) => path === row.path || path.startsWith(folder));
  };
  return rows.filter((row) => !inside(row)).map((row) => row.id);
}

/**
 * Whether macOS refused part of a put-back to Raycast's process
 * (`UndoFailureReason.macOSRefused`): Mint's Log can finish it, with Mint's
 * own permissions, so the toast offers Open Mint. Read from `failures[].why`
 * when Mint put some back, and from Mint's English sentence when it put none
 * back and the answer is an error.
 */
export function refusedHere(answer: unknown): boolean {
  if (answer instanceof Error) return /Mint's Log/.test(answer.message);
  const failures = (answer as { failures?: Array<{ why?: string }> } | undefined)?.failures ?? [];
  return failures.some((failure) => failure.why === "macos_refused");
}
