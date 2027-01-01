// Free Disk's buckets and ticks (DZG-912): each bucket's rows, ticked as the Disk page ticks them, what ↵ frees, and
// the Scan row's words. Drawn in two panes since 2026-11-23 (`free-disk-panes.ts`). Pure, so the tests call what the
// command decides.
//
// Yukun, 2026-11-23: "你如果有提前可删除的话，就把这些东西列好，otherwise 可以让我 re-scan 之类的。列好的东西以后直接就是让我可以删除、清理
// … 右面是你列出每个 item，然后可以预勾选 … 如果没什么问题的话就整体处理掉。然后顶部的话可以有个进度条".

import { FREE_DISK_COMMAND, KEEP_REMOVAL_PERSON, formatCompact, plural } from "./mint-cli";
import type { MintSurfaceRequest } from "./mint-cli";
import { bucketsOf, chipsOf, isDone, keepRemovable, startsTicked } from "./mint-panes";
import { REUSE_MS, canActOn, diskSource, lastScanAt, looksAgain, mintScannedSince, scannedAgo } from "./recent-answer";
import { cleanOutcome } from "./disk-run";
import type { DiskClean, DiskRun, RunPhase } from "./disk-run";
import type { Bucket, BucketKey, DiskScan, Entry, OptimizePresent, OptimizeScan } from "./mint-panes";
import type { Recent } from "./recent-answer";
import { sourceNow } from "./free-disk-sources";
import type { Source } from "./free-disk-sources";

export { FREE_DISK_COMMAND, KEEP_REMOVAL_PERSON } from "./mint-cli";

/**
 * A Disk request of Free Disk's, with the person's mark: Mint 1.2.8 answers it with Keep's rows, and moves the ones its
 * Disk page would tick only for it (`RaycastKeepRemoval`). Only Free Disk sends it.
 */
export function freeDiskRequest<T extends Omit<MintSurfaceRequest, "schemaVersion">>(
  request: T,
): T & { keepRemoval: typeof KEEP_REMOVAL_PERSON } {
  return { ...request, keepRemoval: KEEP_REMOVAL_PERSON };
}

/** Which buckets to list: all, or one. */
export type Filter = "all" | BucketKey;

/**
 * The buckets' order: the Disk page's (Optimizable, Safe to clean, Yours, Keep), as the approved two-pane canvas lists
 * them on the left (2026-11-23). Keep, what Mint leaves as it is, is listed so Free Disk holds every row Mint answered.
 */
export const LIST_ORDER: BucketKey[] = ["optimizable", "safeToClean", "yours", "look", "keep"];

/**
 * The person's own ticks and unticks, by bucket and path (`tickKey`); a row not in it keeps the Disk page's starting
 * tick. Not by row id: Mint gives every row a new id at each Scan, so a choice kept by id was lost when a new Scan
 * landed, and a Safe to clean row the person had left out came back ticked for a permanent delete (review 12-03
 * C-F1). Bound: one entry per bucket and path the person chose about. Scans of one Mac name the same paths again, so
 * a new Scan reuses the entries; the map holds at most the rows listed over one opening, never one set per Scan.
 */
export type Ticks = ReadonlyMap<string, boolean>;

/** The buckets of one Disk Scan: a path is in one of them at a time, and may move to another at the next Scan. */
const DISK_SCAN_KEYS: BucketKey[] = ["safeToClean", "yours", "look"];

/** A row's place in `Ticks`: its bucket, its kind (Optimizable's copies and idle files) and its path. */
export function tickKey(key: BucketKey, entry: Pick<Entry, "id" | "path" | "kind">): string {
  return `${key}\n${entry.kind ?? ""}\n${entry.path || entry.id}`;
}

/** Whether a row can be ticked at all: every row but Keep's, and a Keep row Mint says can go (Mint 1.2.8). */
export function canTick(key: BucketKey, entry: Entry): boolean {
  return key !== "keep" || keepRemovable(entry);
}

/** Whether every row that can be ticked is (Choose All's title, and what ⌘⇧T does next). */
export function allTickedOf(key: BucketKey, rows: ReadonlyArray<{ entry: Entry; ticked: boolean }>): boolean {
  const open = rows.filter((row) => canTick(key, row.entry));
  return open.length > 0 && open.every((row) => row.ticked);
}

/** A row's tick: the person's, else the Disk page's (`startsTicked`: Safe to clean and Optimizable on, Yours off). */
export function isTicked(key: BucketKey, entry: Entry, ticks: Ticks): boolean {
  // Keep: only a row Mint says can go (Mint 1.2.8), and only by the person; never at the start. An older Mint's Keep
  // is read-only, as before.
  if (key === "keep") return keepRemovable(entry) && ticks.get(tickKey(key, entry)) === true;
  const own = ticks.get(tickKey(key, entry));
  if (own !== undefined) return own;
  // A row the person chose about in another bucket of the Scan keeps nothing of that choice, and starts unticked: a
  // tick given in Yours, for the Trash, is never carried into Safe to clean, where ↵ deletes permanently.
  if (DISK_SCAN_KEYS.includes(key) && DISK_SCAN_KEYS.some((other) => other !== key && ticks.has(tickKey(other, entry))))
    return false;
  return startsTicked(key, entry);
}

/** Ticks or unticks one row. */
export function toggleTick(key: BucketKey, entry: Entry, ticks: Ticks): Map<string, boolean> {
  const next = new Map(ticks);
  if (!canTick(key, entry)) return next;
  next.set(tickKey(key, entry), !isTicked(key, entry, ticks));
  return next;
}

/** Ticks (`on`) or unticks every row of a bucket. */
export function tickAll(key: BucketKey, entries: Entry[], on: boolean, ticks: Ticks): Map<string, boolean> {
  const next = new Map(ticks);
  for (const entry of entries) if (canTick(key, entry)) next.set(tickKey(key, entry), on);
  return next;
}

/**
 * What a section holds: its rows, or one row that says why it has none.
 * - `reading`: Mint's last Scan is on its way and Raycast keeps none of it. Nothing is offered meanwhile: on
 *   2026-11-23 ↵ here started a new Scan and dropped the 45 rows Mint already had.
 * - `scanning`: the group's look runs and nothing is listed for it yet.
 * - `offer`: nothing known; ↵ looks. Nothing looks by itself.
 * - `nothing`: the last look found nothing here; ↵ looks again.
 * - `freed`: a run took every row; its receipt.
 */
export type SectionState = "rows" | "reading" | "scanning" | "offer" | "nothing" | "freed";

export type GroupInput = {
  bucket: Bucket;
  /** Rows a run has taken (folded away). */
  gone: ReadonlySet<string>;
  /** Mint's last Scan is being asked and none of it is kept. */
  reading: boolean;
  /** This group's look runs. */
  scanning: boolean;
  /** Rows were listed for this group (by a look or Mint's last Scan), even none. */
  answered: boolean;
  /** A run here has answered. */
  receipt: boolean;
  /** Its rows in hand are not all of them and the rest is on its way: no figure until then. */
  partial?: boolean;
};

export type Row = { entry: Entry; ticked: boolean };

export type Section = {
  key: BucketKey;
  title: string;
  color: string;
  state: SectionState;
  rows: Row[];
  /** What the listed rows hold. */
  bytes: number;
  ticked: number;
  tickedBytes: number;
  /** One source of the bucket, its other rows left out (`sourceSections`); none for the bucket itself. */
  source?: Source;
};

/** The sections the list draws, in `LIST_ORDER`, narrowed by `filter`. */
export function sectionsOf(groups: GroupInput[], filter: Filter, ticks: Ticks): Section[] {
  return LIST_ORDER.flatMap((key) => {
    const group = groups.find((candidate) => candidate.bucket.key === key);
    if (!group || (filter !== "all" && filter !== key)) return [];
    // Keep offers nothing: drawn only with rows in it.
    if (key === "keep" && !group.bucket.entries.some((entry) => !isDone(entry.ids, group.gone))) return [];
    const { bucket } = group;
    const rows = (group.partial ? [] : bucket.entries)
      .filter((entry) => !isDone(entry.ids, group.gone))
      .map((entry) => ({ entry, ticked: isTicked(key, entry, ticks) }));
    const state: SectionState = rows.length
      ? "rows"
      : group.receipt && bucket.entries.length
        ? "freed"
        : group.scanning
          ? "scanning"
          : group.reading || group.partial
            ? "reading"
            : group.answered
              ? "nothing"
              : "offer";
    const chosen = rows.filter((row) => row.ticked);
    return [
      {
        key,
        title: bucket.title,
        color: bucket.color,
        state,
        rows,
        bytes: rows.reduce((sum, row) => sum + row.entry.bytes, 0),
        ticked: chosen.length,
        tickedBytes: chosen.reduce((sum, row) => sum + row.entry.bytes, 0),
      },
    ];
  });
}

/**
 * What Free Disk lists now, for Choose Items… (⌘T). Raycast keeps a pushed view's props as they were when it was
 * pushed, so Choose Items listed the rows and ticks of that moment: a Scan that landed meanwhile was not seen there,
 * and its ticks were written over the parent's (review 12-03 C-F1). Free Disk writes its sections here after each
 * render and Choose Items reads them; its ticks go to Free Disk's own. Holds one value, the latest, and one listener
 * per open Choose Items.
 */
export type Feed<T> = { get: () => T; set: (value: T) => void; subscribe: (listener: () => void) => () => void };

export function createFeed<T>(initial: T): Feed<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Choose Items' bucket, or its source, as Free Disk lists it now, its rows with the current ticks; none once it lists none. */
export function chooseSection(sections: Section[], pushed: Section): Section {
  const bucket = sections.find((section) => section.key === pushed.key);
  const now = bucket && pushed.source ? sourceNow(bucket, pushed.source) : bucket;
  return now ?? { ...pushed, rows: [], bytes: 0, ticked: 0, tickedBytes: 0 };
}

// ---------------------------------------------------------------------------
// Which Disk answer is listed, and the session ↵ sends for it (review 12-03 C-F2, C-F9, C-F10).
// ---------------------------------------------------------------------------

/** Where a listed Disk answer came from: this opening's Scan, Mint's last Scan (`disk.saved`), or Raycast's kept one. */
export type DiskSource = "scan" | "saved" | "kept";

/**
 * The session `disk.clean` takes for each Disk answer this opening holds, as Mint left it. Mint's sessions are
 * single-use: a clean spends the one it names, and answers with the next for the rows it did not name
 * (`nextSessionID`). `null`: spent, so ↵ needs a fresh answer (a new Scan, or Mint's last Scan asked again);
 * `undefined`: none yet. Before, one session served whatever was listed: a Scan starting threw Mint's last Scan's away
 * though its rows stayed listed, and a Scan that then stopped left "Clean N Items" with nothing to send (C-F10).
 */
export type DiskSessions = {
  scan?: string | null;
  saved?: string | null;
  kept?: string | null;
  /** When this opening last received a Scan's answer. */
  scanSeenAt: number;
  /** When the `disk.saved` answer in hand was asked. */
  savedAskedAt: number;
};
export const NO_SESSIONS: DiskSessions = { scanSeenAt: 0, savedAskedAt: 0 };

export type DiskSessionEvent =
  /** Raycast's kept answer, opened while Mint still holds its session. */
  | { kind: "kept"; sessionID: string }
  /** `disk.saved` answered (asked at `askedAt`); no session when Mint has no last Scan. */
  | { kind: "saved"; sessionID?: string; askedAt: number }
  /** A Scan starts: every session stays, since the rows stay listed until its answer lands. */
  | { kind: "scanStarted" }
  | { kind: "scanAnswered"; sessionID: string; seenAt: number }
  /** A clean was sent with the listed answer's session: Mint claims it at once. */
  | { kind: "sent"; source: DiskSource }
  /** The clean answered: Mint's next session, unless a chosen row is still listed that it does not hold (`fresh`). */
  | { kind: "cleaned"; source: DiskSource; next?: string | null; fresh: boolean }
  /** A clean an earlier opening ran ended: every answer here listed rows from before it. */
  | { kind: "pruned" };

export function nextSessions(state: DiskSessions, event: DiskSessionEvent): DiskSessions {
  switch (event.kind) {
    case "kept":
      return { ...state, kept: event.sessionID };
    case "saved":
      return { ...state, saved: event.sessionID, savedAskedAt: event.askedAt };
    case "scanStarted":
      return state;
    case "scanAnswered":
      return { ...state, scan: event.sessionID, scanSeenAt: event.seenAt };
    case "sent":
      return { ...state, [event.source]: null };
    case "cleaned":
      return { ...state, [event.source]: event.fresh ? null : (event.next ?? null) };
    case "pruned":
      return { ...state, scan: null, saved: null, kept: null };
  }
}

/**
 * Which Disk answer Free Disk lists. With a Scan of this opening: Mint's last Scan when it was asked after that Scan's
 * answer (after a clean, Mint's last Scan holds what is left), else that Scan. Without one: Raycast's kept answer when
 * `keptUse` lists it (`kept`: acted on, or newer than Mint's last Scan), else Mint's last Scan (its answer, or the copy
 * kept from the same `last-scan.json`). Before, any answer of Mint's last Scan was listed over the kept one, an older
 * Scan too (Codex review 12-03 R4-3: Mint's 5 GB from hours before over the Raycast Scan's 18.5 GB). `savedLive`:
 * Mint's last Scan is its answer in this opening, not the kept copy.
 */
export function listedSource(input: {
  scan: boolean;
  saved: boolean;
  savedLive: boolean;
  kept: boolean;
  sessions: DiskSessions;
}): DiskSource | undefined {
  if (input.scan)
    return input.saved && input.savedLive && input.sessions.savedAskedAt > input.sessions.scanSeenAt ? "saved" : "scan";
  return input.kept ? "kept" : input.saved ? "saved" : undefined;
}

/**
 * The session ↵ sends for the listed answer: a string, `null` when spent, `undefined` when none is in hand yet.
 * `keptActs`: Raycast's kept answer is acted on (`keptUse`); past Mint's 14 minutes it is only shown, and nothing is
 * sent with it.
 */
export function sessionFor(
  source: DiskSource | undefined,
  sessions: DiskSessions,
  keptActs = true,
): string | null | undefined {
  if (source === "kept" && !keptActs) return null;
  return source ? sessions[source] : undefined;
}

// ---------------------------------------------------------------------------
// Raycast's kept Disk answer through a clean (VM walk 3 12-03 W3-DA).
//
// Free Disk ↵ Scan found 34.8 GB in a guest whose Mint window had never scanned, one Yours item went to the Trash,
// and the next openings read "Nothing to free right now" (Mac Status) and "Last Scan 8 min ago" beside "no Scan yet"
// (Free Disk). The clean had forgotten the answer it acted on, and Mint's `disk.saved` had nothing: a `disk.scan`
// through the surface hands `last-scan.json` to a write queue its process does not wait for (Mint's item, in the
// fix4 report). Now the answer stays, less what went, for the hour the 11-12 decision keeps it, acted on for its 14
// minutes with the session Mint left for the rest.
// ---------------------------------------------------------------------------

/** What Free Disk keeps: Raycast's Scan with its copies, as `answerToKeep` gives it. */
export type FreeDiskAnswer = { disk: DiskScan; copies?: OptimizeScan; present?: OptimizePresent };

/**
 * A kept answer. `at` is when Mint gave it (its Scan: the hour and the 14 minutes count from then, as Mint's session
 * does); `prunedAt` is when a clean last took what went out of it, so a clean that ended before then no longer hides it.
 * `askedBy`: the command whose Scan it is, when not Free Disk's (Get Back Space, round 14); Mint listed its Keep for no
 * person, so Free Disk asks Mint's last Scan as itself beside it (`keptGivesWay`).
 */
export type KeptAnswer<T = FreeDiskAnswer> = Recent<T> & { prunedAt?: number; askedBy?: string };

/** Whether a kept answer is another command's Scan (`askedBy`), whose Keep Mint listed for no person. */
export function otherCommandsScan(kept: { askedBy?: string } | undefined): boolean {
  return Boolean(kept?.askedBy) && kept?.askedBy !== FREE_DISK_COMMAND;
}

/** A kept answer, when no clean has ended since it was given or since a clean last took its rows out of it. */
export function keptSince<K extends { at: number; prunedAt?: number }>(
  kept: K | undefined,
  runEnded: number | undefined,
): K | undefined {
  return kept && (runEnded === undefined || (kept.prunedAt ?? kept.at) >= runEnded) ? kept : undefined;
}

/** Whether what the cache gave is a whole Disk answer: a broken or older entry is let go, never read into a throw. */
function wholeAnswer(kept: { data?: { disk?: Partial<DiskScan> } } | undefined): boolean {
  return Array.isArray(kept?.data?.disk?.sections) && typeof kept?.data?.disk?.sessionID === "string";
}

/**
 * The kept answer once a clean is over, less what Mint removed (`endedAt`: when that was seen):
 * - ended: the rows Mint names as gone leave it, by id and by path (a clean sent with Mint's last Scan names its own
 *   ids for the same files), Keep's rows too, and so does every row inside a folder that went. The session is Mint's next one when the clean was sent with this answer's, none when a
 *   chosen row is still there that the next one does not hold (`fresh`, review 12-03 C-F9) or the run does not say
 *   which it sent; another answer's clean leaves it as it was.
 * - refused, or held back whole by the week: nothing went; the rows stay, the session as above.
 * - held back in part (Mint does not say which went), or lost (no answer): what is left is not known, so nothing is
 *   kept, as before this fix.
 * - running: a request that never started; nothing went.
 */
export function keptAfterRun<T extends { disk: DiskScan }>(
  kept: KeptAnswer<T> | undefined,
  run: DiskRun,
  phase: RunPhase<DiskClean>,
  endedAt: number,
): KeptAnswer<T> | undefined {
  if (!kept || !wholeAnswer(kept)) return undefined;
  if (phase.phase === "lost") return undefined;
  const answer = phase.phase === "ended" ? phase.answer : undefined;
  const outcome = answer ? cleanOutcome(run.rows, answer, run.permanent) : undefined;
  if (outcome?.held && (answer?.cleanedCount ?? 0) > 0) return undefined;
  const done = new Set(outcome?.done ?? []);
  const paths = new Set(run.rows.filter((row) => done.has(row.id)).map((row) => row.path));
  const own = kept.data.disk.sessionID;
  const sessionID =
    run.sessionID === undefined
      ? ""
      : run.sessionID !== own
        ? own
        : outcome && !outcome.fresh
          ? (answer?.nextSessionID ?? "")
          : "";
  // What went, and what was inside a folder that went (a Scan row inside a worktree moved from Keep).
  const folders = [...paths].map((path) => (path.endsWith("/") ? path : `${path}/`));
  const stays = (item: { id: string; path: string }) =>
    !done.has(item.id) && !paths.has(item.path) && !folders.some((folder) => item.path.startsWith(folder));
  const sections = kept.data.disk.sections.map((section) => ({ ...section, items: section.items.filter(stays) }));
  const keep = kept.data.disk.keep;
  return {
    ...kept,
    prunedAt: Math.max(endedAt, kept.prunedAt ?? 0),
    data: {
      ...kept.data,
      disk: {
        ...kept.data.disk,
        sessionID,
        sections,
        ...(keep && Array.isArray(keep.rows) ? { keep: { ...keep, rows: keep.rows.filter(stays) } } : {}),
      },
    },
  };
}

/**
 * The kept answer as an opening of Free Disk or Mac Status reads it: none past the hour (2026-11-12, "Open on the last
 * answer"), nor from before a clean that did not take its rows out of it. A clean an earlier opening started and no
 * view has shown yet (`restored`): while it runs, none of it, as before this fix, since the rows going are not known
 * yet; once it is over, less what it removed.
 */
export function keptOnOpen<T extends { disk: DiskScan }>(
  kept: KeptAnswer<T> | undefined,
  runEnded: number | undefined,
  restored: { run: DiskRun; phase: RunPhase<DiskClean> } | undefined,
  now: number,
): KeptAnswer<T> | undefined {
  const since = keptSince(kept, runEnded);
  if (!since || !wholeAnswer(since) || looksAgain(since, now)) return undefined;
  if (!restored) return since;
  if (restored.phase.phase === "running") return undefined;
  return keptAfterRun(since, restored.run, restored.phase, now);
}

/**
 * How Free Disk lists Raycast's kept answer: acted on (`act`) while Mint holds its session (14 minutes from its Scan,
 * `canActOn`); for the rest of the hour shown (`show`) and ↵ scans again, unless Mint's last Scan is the same look or a
 * newer one (`diskSource`), which Mint can act on. `saved`: Mint's last Scan was not asked, or has none (`none`), is
 * on its way (`asking`: nothing is listed meanwhile, as before), or answered rows from a Scan at `at`. `session`: the
 * one Mint holds for it now, none once a clean spent it. The one rule for which of the two Free Disk lists and Mac
 * Status counts (`statusSavedLook`).
 */
export function keptUse(input: {
  now: number;
  at?: number;
  session?: string;
  saved: "none" | "asking" | { at?: number };
  /**
   * Round 14: it gives way to Mint's last Scan of the same look or a newer one while Mint still holds its session too:
   * another command's Scan, whose Keep Mint listed for no person (`keptGivesWay`, `otherCommandsScan`).
   */
  givesWay?: boolean;
}): "act" | "show" | undefined {
  if (input.at === undefined || looksAgain({ at: input.at }, input.now)) return undefined;
  // Mint's last Scan has answered, from the same look or a newer one.
  const savedAsNew =
    typeof input.saved === "object" &&
    diskSource({ kept: input.at, saved: input.saved.at, savedPending: false }) !== "kept";
  if (input.session && canActOn({ at: input.at }, input.now)) return input.givesWay && savedAsNew ? undefined : "act";
  if (input.saved === "none") return "show";
  if (input.saved === "asking") return undefined;
  return savedAsNew ? undefined : "show";
}

/**
 * Whether Free Disk's opening lists Mint's last Scan, once it answers for the same look or a newer one, in place of a
 * kept answer Mint still holds the session of (round 14, 2026-12-04). Get Back Space's Scan named its own command, so
 * Mint 1.2.8 listed no Keep row a person may remove with it (`RaycastKeepRemoval.scope`); Mint's last Scan, asked by
 * Free Disk with the person's mark, does. Only while nothing was sent with the kept session from this opening
 * (`session` is still the one it opened with), and only for an answer asked after the last clean ended (`savedAskedAt`
 * at or after `runEnded`): Mint's rows carry ids of their own, so a row a clean took would come back (R4-1).
 */
export function keptGivesWay(input: {
  kept?: { askedBy?: string; data: { disk: { sessionID: string } } };
  session?: string | null;
  savedAskedAt?: number;
  runEnded?: number;
}): boolean {
  const { kept, savedAskedAt } = input;
  if (!kept || !otherCommandsScan(kept)) return false;
  return (
    input.session === kept.data.disk.sessionID && savedAskedAt !== undefined && savedAskedAt >= (input.runEnded ?? 0)
  );
}

/**
 * When the listed rows were found, for every place that says "Last Scan" (the title, the search bar, the facts). Mint's
 * menu bar time stands in only beside rows of a Scan (it has no rows of its own): with nothing listed, there is no
 * Scan to show, said once (W3-DA: "Last Scan 8 min ago" beside "— no Scan yet"). While a newer Scan is being read
 * (`catchingUp`), the rows still listed keep their own time (VM walk 9 12-22: 30 s of the old "7.7 GB can come back"
 * beside "last Scan just now").
 */
export function shownScanAt(
  listed: boolean,
  listedAt: number | undefined,
  menuBarAt: number | undefined,
  raycastAt?: number,
  asking = false,
) {
  if (listed && catchingUp(asking, listedAt, menuBarAt)) return listedAt;
  return listed ? lastScanAt({ shown: listedAt, mint: menuBarAt, raycast: raycastAt }) : undefined;
}

/** Whether what is listed is older than the Scan Mint is being asked for (`asking`). */
export function catchingUp(asking: boolean, listedAt: number | undefined, menuBarAt: number | undefined): boolean {
  return asking && listedAt !== undefined && mintScannedSince(listedAt, menuBarAt);
}

/** One part of a figure a Mac Status pane lists under it: a chip of the rows behind it, or a place of the Disk page. */
export type FigurePart = { title: string; bytes: number };

/** A bucket's rows by the chips Free Disk's pane gives them (`chipsOf`), largest first: the parts of its figure. */
function chipParts(bucket: Bucket | undefined): FigurePart[] {
  return bucket ? chipsOf(bucket.key, bucket.entries).map((chip) => ({ title: chip.title, bytes: chip.bytes })) : [];
}

/**
 * Free Disk's kept answer as Mac Status's Safe to clean, with the session Mint holds for it (Free Disk acts on it while
 * it holds one) and the chips its rows add up to (`parts`). Which of it and Mint's last Scan Mac Status shows is
 * Free Disk's own rule (`statusSavedLook`, `keptUse`), whatever the Disk page's time: Free Disk never lists the page's
 * groups (round 11, VM walk 5 F1). Optimizable comes from `keptCopies`, the same in both commands.
 */
export function freeDiskFigures(
  kept: KeptAnswer | undefined,
  grouped: boolean,
  /** Mint has scanned since (`mintScannedSince`): Free Disk shows this answer and no longer acts on it. */
  newerInMint = false,
): { at: number; safeToCleanBytes: number; session?: string; parts: FigurePart[]; otherScan: boolean } | undefined {
  if (!kept?.data.disk) return undefined;
  const buckets = bucketsOf(kept.data.disk, kept.data.copies, grouped, kept.data.present);
  const safe = buckets.find((bucket) => bucket.key === "safeToClean");
  return {
    at: kept.at,
    safeToCleanBytes: safe?.bytes ?? 0,
    session: newerInMint ? undefined : kept.data.disk.sessionID || undefined,
    parts: chipParts(safe),
    // Another command's Scan: it gives way to Mint's last Scan of the same look, as Free Disk lists it (round 14).
    otherScan: otherCommandsScan(kept),
  };
}

// ---------------------------------------------------------------------------
// Optimizable's look kept alone (round 9, VM walk 4 12-03 F1).
//
// Mint's own Scan was listed in Free Disk, ↵ looked only at Optimizable (4.4 GB, "23.4 GB can come back"), and Mac
// Status and Free Disk reopened read "19.0 GB", Optimizable "—": `answerToKeep` keeps nothing without a Scan of the
// opening's own, and the look's new `clone-dedupe-scan.json` set the Disk page's figure aside. Now such a look is kept
// in one record of its own beside the kept answer, and both commands read Optimizable from the same place.
// ---------------------------------------------------------------------------

/** Optimizable's look as kept alone (`copiesToKeep`); none after an Optimize spent it or a newer Scan was kept. */
export type CopiesLook = { copies?: OptimizeScan; present?: OptimizePresent };

/** Where Free Disk keeps Optimizable's look alone: one record next to the kept answer (`keptKey`), replaced. */
export function copiesLookKey(keptKey: string): string {
  return `${keptKey}:copies`;
}

/** Optimizable's kept copies, when they were found, and, from the kept answer, the rows they were presented with. */
export type KeptCopies = { at: number; copies: OptimizeScan; present?: OptimizePresent; disk?: DiskScan };

/** Whether a kept entry holds whole copies: a broken or half-written one is let go, never read into a throw. */
function wholeCopies(data: CopiesLook | undefined): data is CopiesLook & { copies: OptimizeScan } {
  const copies = data?.copies as Partial<OptimizeScan> | undefined;
  return typeof copies?.sessionID === "string" && Array.isArray(copies.items);
}

/**
 * Optimizable's copies as Free Disk's opening lists them and Mac Status counts them, one rule for both (round 9): the
 * kept answer's (`kept`, as `keptOnOpen` read it) or the look kept alone (`alone`), the newer one, for its hour from
 * when it was found. A Scan kept after a look alone is the newer answer: its copies stand, or none (a Disk Scan alone
 * keeps none, as its opening listed none). None after an Optimize (it leaves `alone` holding none). A missing, broken
 * or half-written entry counts as none.
 */
export function keptCopies(input: {
  kept?: KeptAnswer;
  alone?: Recent<CopiesLook>;
  now: number;
}): KeptCopies | undefined {
  const { kept, alone, now } = input;
  if (alone && Number.isFinite(alone.at) && (!kept || alone.at > kept.at)) {
    if (looksAgain(alone, now) || !wholeCopies(alone.data)) return undefined;
    const present = Array.isArray(alone.data.present?.offeredItemIDs) ? alone.data.present : undefined;
    return { at: alone.at, copies: alone.data.copies, present };
  }
  if (!kept || looksAgain(kept, now) || !wholeCopies(kept.data)) return undefined;
  return { at: kept.at, copies: kept.data.copies, present: kept.data.present, disk: kept.data.disk };
}

/** The Optimizable figure of kept copies, as Free Disk lists them (`bucketsOf`); undefined when none are kept. */
export function keptOptimizable(kept: KeptCopies | undefined, grouped: boolean): number | undefined {
  if (!kept) return undefined;
  const buckets = bucketsOf(kept.disk, kept.copies, grouped, kept.present);
  return buckets.find((bucket) => bucket.key === "optimizable")?.bytes;
}

/** What kept copies add up to, by where each file is (Free Disk's chips for Optimizable); none when none are kept. */
export function keptOptimizableParts(kept: KeptCopies | undefined, grouped: boolean): FigurePart[] {
  if (!kept) return [];
  return chipParts(
    bucketsOf(kept.disk, kept.copies, grouped, kept.present).find((bucket) => bucket.key === "optimizable"),
  );
}

/**
 * Mint's last Scan, when Mac Status counts it rather than Free Disk's kept answer (Codex review 12-03 R4-3: Mac Status
 * took Mint's last Scan from hours before, 5 GB, over the Raycast Scan Free Disk listed, 18.5 GB). With a kept answer
 * (`kept`, from `freeDiskFigures`), by the rule Free Disk lists by (`keptUse`): the kept one while Mint holds its
 * session, else the newer Scan, Mint's when both are one look. While `disk.saved` is on its way the kept one stands.
 * Another command's Scan (`otherScan`, round 14) gives way to Mint's last Scan of the same look as soon as it answers,
 * as Free Disk lists it. Without one: Mint's last Scan as `disk.saved` answered now (`asked`), else as Free Disk listed it last (`cached`, kept
 * for the `last-scan.json` there now). The Disk page's time no longer decides: Free Disk lists Mint's last Scan whatever
 * it is, so before, Mac Status took the page's grouping of the same Scan (49.7 GB) over the rows Free Disk listed (17.4
 * GB; round 11, VM walk 5 F1).
 */
export function statusSavedLook<S extends { at: number }>(input: {
  now: number;
  kept?: { at: number; session?: string; otherScan?: boolean };
  asked?: S;
  cached?: S;
}): S | undefined {
  const { kept, asked, cached } = input;
  const saved = asked ?? cached;
  if (!kept) return saved;
  const how = keptUse({
    now: input.now,
    at: kept.at,
    session: kept.session,
    saved: saved ? { at: saved.at } : "none",
    givesWay: kept.otherScan,
  });
  return how ? undefined : saved;
}

/** Where Mac Status's Safe to clean comes from (`statusSafeToClean`). */
export type SafeToCleanFrom = "saved" | "kept" | "asking" | "none" | "page";

/**
 * Mac Status's Safe to clean: the figure Free Disk lists, never another (round 11, VM walk 5 F1: Free Disk 21.5 GB, Mac
 * Status 53.7 GB, its Safe to clean the Disk page's 49.7 GB while Free Disk listed Mint's last Scan, 17.4 GB).
 * - `saved`: Mint's last Scan, when Free Disk lists it over its kept answer (`look`, from `statusSavedLook`);
 * - `kept`: Free Disk's kept answer (`kept`, `freeDiskFigures`), while Free Disk acts on it (`keptActs`) or nothing
 *   of Mint's last Scan is on its way;
 * - `asking`: Mint's last Scan is on its way and Free Disk lists nothing meanwhile ("Reading Mint's last Scan…"): no
 *   figure, and no total, until it answers;
 * - `none`: on a Mint that answers `disk.saved` (`savedRows`), it has no last Scan to list or did not answer: no
 *   figure ("—"), as Free Disk lists none;
 * - `page`: a Mint without `disk.saved`, where Free Disk lists only Raycast's own Scan: the Disk page's figure, as
 *   before.
 * `parts`: what the figure adds up to, from the same rows (Free Disk's chips); the page's places stand in for `page`.
 */
export function statusSafeToClean(input: {
  savedRows: boolean;
  look?: { safeToCleanBytes: number; parts?: FigurePart[] };
  kept?: { safeToCleanBytes: number; parts?: FigurePart[] };
  keptActs: boolean;
  asking: boolean;
  page?: number;
}): { bytes?: number; parts: FigurePart[]; from: SafeToCleanFrom } {
  const { look, kept } = input;
  if (look) return { bytes: look.safeToCleanBytes, parts: look.parts ?? [], from: "saved" };
  if (kept && (input.keptActs || !input.asking))
    return { bytes: kept.safeToCleanBytes, parts: kept.parts ?? [], from: "kept" };
  if (input.asking) return { parts: [], from: "asking" };
  if (input.savedRows || input.page === undefined) return { parts: [], from: "none" };
  return { bytes: input.page, parts: [], from: "page" };
}

/** How Mint frees a group's rows: Safe to clean is deleted, Yours goes to the Trash, Optimizable keeps every file. */
export type How = "clean" | "trash" | "optimize";
export type Part = { key: BucketKey; how: How; entries: Entry[]; bytes: number };

/** Keep's rows a person ticked go to the Trash only, as on the Disk page (Mint 1.2.8). */
const HOW: Record<BucketKey, How> = {
  safeToClean: "clean",
  yours: "trash",
  look: "trash",
  optimizable: "optimize",
  keep: "trash",
};
/** One request each, one after the other: Mint takes one way of removing per request. */
const PART_ORDER: BucketKey[] = ["safeToClean", "yours", "look", "keep", "optimizable"];

/**
 * What ↵ frees: every ticked row of the shown sections, one part per group, in `PART_ORDER`. A group whose look runs
 * or that Mint cannot act on yet (`held`) waits; so does a row a run is removing (`running`).
 */
export function cleanPlan(
  sections: Section[],
  held: (key: BucketKey) => boolean = () => false,
  running: (entry: Entry) => boolean = () => false,
): Part[] {
  return PART_ORDER.flatMap((key) => {
    const section = sections.find((candidate) => candidate.key === key);
    if (!section || section.state !== "rows" || held(key)) return [];
    const entries = section.rows.filter((row) => row.ticked && !running(row.entry)).map((row) => row.entry);
    if (!entries.length) return [];
    return [{ key, how: HOW[key], entries, bytes: entries.reduce((sum, entry) => sum + entry.bytes, 0) }];
  });
}

/** The action's title for a plan. One group keeps its 11-20 words; several say what comes back (drafts for Yukun). */
export function planTitle(parts: Part[]): string {
  if (parts.length === 1) {
    const [part] = parts;
    const count = part.entries.length;
    if (part.how === "optimize") return `Optimize ${plural(count, "File")}`;
    if (part.how === "clean") return `Clean ${plural(count, "Item")}`;
    return `Move ${plural(count, "Item")} to Trash`;
  }
  const bytes = parts.reduce((sum, part) => sum + part.bytes, 0);
  const count = parts.reduce((sum, part) => sum + part.entries.length, 0);
  return `Free ${formatCompact(bytes)} · ${plural(count, "Item")}`;
}

/**
 * The question before a plan that deletes (the 11-20 words for Safe to clean), with what else the same ↵ does. A
 * plan that only moves to the Trash or optimizes asks nothing, as before.
 */
/**
 * The question ↵ asks first, or none. Anything deleted asks before it goes (11-20), with Delete Permanently. Keep's
 * chosen rows ask the Disk page's own question (Mint 1.2.8, `KeepRemovalConfirmation`): the whole size of what goes,
 * then each line Mint gave for what goes with the chosen rows, once each, in the page's order; Move to Trash, not
 * destructive. Mint writes those lines in the request's language; the words around them are drafts for Yukun.
 */
export type PlanQuestion = { title: string; message: string; confirm: string; destructive: boolean };

export function planQuestion(parts: Part[]): PlanQuestion | undefined {
  const deletes = parts.find((part) => part.how === "clean");
  const kept = parts.find((part) => part.key === "keep");
  const goes = kept ? keepConsequences(kept.entries) : [];
  if (!deletes) {
    if (!kept) return undefined;
    const count = kept.entries.length;
    const whole = kept.entries.reduce((sum, entry) => sum + (entry.item?.keepRemoval?.bytes ?? entry.bytes), 0);
    return {
      title:
        count === 1
          ? `Move 1 kept item to the Trash (${formatCompact(whole)})?`
          : `Move ${count} kept items to the Trash (${formatCompact(whole)})?`,
      message: [KEEP_TRASH_LINE, ...goes].join(" "),
      confirm: "Move to Trash",
      destructive: false,
    };
  }
  const also = parts
    .filter((part) => part !== deletes)
    .map((part) =>
      part.how === "trash"
        ? `moves ${plural(part.entries.length, part.key === "keep" ? "kept item" : "item")} to the Trash`
        : `optimizes ${plural(part.entries.length, "file")}, deleting none`,
    );
  return {
    title: `Delete ${formatCompact(deletes.bytes)} permanently?`,
    message: [
      `${plural(deletes.entries.length, "item")}, not moved to the Trash. Mint checks each one again before it acts.` +
        (also.length ? ` The same step also ${also.join(" and ")}.` : ""),
      ...goes,
    ].join(" "),
    confirm: "Delete Permanently",
    destructive: true,
  };
}

/** The Disk page's sentence for kept items going to the Trash (`KeepRemovalConfirmation`, not permanent). */
const KEEP_TRASH_LINE =
  "The space comes back when you empty the Trash, and until then you can put them back. " +
  "Mint usually keeps these because your apps use them.";

/** What goes with the chosen Keep rows: Mint's line for each kind, once, in the page's order. */
function keepConsequences(entries: Entry[]): string[] {
  const lines = new Map<string, number>();
  for (const entry of entries) {
    const removal = entry.item?.keepRemoval;
    const line = removal?.consequence?.trim();
    if (!line || lines.has(line)) continue;
    lines.set(line, typeof removal?.consequenceOrder === "number" ? removal.consequenceOrder : Number.MAX_SAFE_INTEGER);
  }
  return [...lines].sort((a, b) => a[1] - b[1]).map(([line]) => line);
}

/**
 * What `disk.saved` listed last, kept with the `last-scan.json` it came from (`stamp`): listed at once only while that
 * file is still the one there (2026-11-23: Mint took 2 to 7 s to answer, and ↵ in that wait started a new Scan).
 */
export type KeptSaved<T> = { stamp: string; data: T };

export function keptForStamp<T>(kept: KeptSaved<T> | null | undefined, stamp: string | undefined): T | undefined {
  return stamp && kept && kept.stamp === stamp && kept.data ? kept.data : undefined;
}

/**
 * The first row, the title and the search bar's line: what the list shows and what Mint is doing, at any moment
 * (Yukun, 2026-11-23: "明确的列出来所有的内容, 是不是重新扫描, 有明确的反馈"). In order: a clean or an optimize under way,
 * a Scan under way (the last Scan's rows stay listed), Mint's last Scan on its way, what a run gave back, a Scan that
 * just finished, the Scan listed (within the hour, or older), none. ↵ on the first row scans every group again whenever
 * nothing runs. Words are drafts for Yukun.
 */
export type StatusKind = "cleaning" | "scanning" | "reading" | "cleaned" | "finished" | "fresh" | "older" | "none";
export type StatusInput = {
  now: number;
  /** A run: its verb, rows done of its rows, its share done. */
  /** A run under way; `bytes` left out when the run cannot say what it will take (Get Back Space, round 15). */
  run?: { verb: string; done: number; total: number; bytes?: number; share: number };
  /** A look: its line ("Scanning · 34%") and share. */
  scanning?: { line: string; share: number };
  /** Mint's last Scan is on its way and none of it is kept. */
  reading: boolean;
  /** What this opening's runs gave back. */
  receipts: Array<{ bytes: number; text: string }>;
  /** When this opening's look answered. */
  finishedAt?: number;
  /** When the listed rows were found; else when Mint last looked (its menu bar figure), for the age alone. */
  listedAt?: number;
  /** Whether any group lists rows of a Scan, and what they can free: the Disk total (`freeableBytes`), none when it
   *  cannot be said (a part not looked at, the rest 0). */
  listed: boolean;
  freeable?: number;
};
export type Status = {
  kind: StatusKind;
  title: string;
  subtitle: string;
  navigationTitle: string;
  placeholder: string;
  /** ↵ on the first row: a Scan of every group, or nothing while one runs. */
  action?: "Scan" | "Scan Again";
  /**
   * The Scan row's own title beside its "Scan Again" tag: when, under the "Scan" section ("15 min ago", "Just now").
   * "Last Scan 15 min ago" with the tag was cut to "Last Scan 1 …" (VM walk 8 12-19, Store picture 1).
   */
  when?: string;
  /** A run's or a look's share, for the row's ring. */
  share?: number;
};
/** How long "just finished" stays after a look answers. */
export const FINISHED_MS = 60_000;

export function freeDiskStatus(input: StatusInput): Status {
  const { now, run, scanning, listedAt } = input;
  const ago = listedAt === undefined ? undefined : scannedAgo(listedAt, now);
  const { freeable } = input;
  // "Nothing to free" only when both parts of the total were looked at and hold 0; else no claim (the lead's 12-03 check).
  const canFree =
    freeable === undefined
      ? undefined
      : freeable > 0
        ? `${formatCompact(freeable)} can come back`
        : "Nothing to free at this Scan";
  const listedLine = !input.listed
    ? undefined
    : canFree
      ? `${canFree}${ago ? ` · last Scan ${ago}` : ""}`
      : ago
        ? `Last Scan ${ago}`
        : undefined;
  if (run) {
    const percent = Math.floor(run.share * 100);
    return {
      kind: "cleaning",
      title: `${run.verb} · ${run.done} of ${run.total}`,
      subtitle: run.bytes === undefined ? `${percent}%` : `${formatCompact(run.bytes)} · ${percent}%`,
      navigationTitle: `Free Disk · ${run.verb} ${percent}%`,
      placeholder:
        run.bytes === undefined
          ? `${run.verb} · ${run.done} of ${run.total}`
          : `${run.verb} ${formatCompact(run.bytes)} · ${run.done} of ${run.total}`,
      share: run.share,
    };
  }
  if (scanning) {
    return {
      kind: "scanning",
      title: scanning.line,
      subtitle: input.listed ? `The last Scan stays listed until this one finishes` : "",
      navigationTitle: `Free Disk · ${scanning.line}`,
      placeholder: scanning.line,
      share: scanning.share,
    };
  }
  if (input.reading) {
    const title = "Reading Mint's last Scan…";
    return { kind: "reading", title, subtitle: "", navigationTitle: "Free Disk", placeholder: title };
  }
  if (input.receipts.length) {
    const title = input.receipts.map((receipt) => `${formatCompact(receipt.bytes)} ${receipt.text}`).join(" · ");
    return {
      kind: "cleaned",
      title,
      subtitle: input.listed && freeable ? `${formatCompact(freeable)} more can come back` : "",
      navigationTitle: `Free Disk · ${title}`,
      placeholder: listedLine ?? title,
      action: "Scan Again",
    };
  }
  if (input.finishedAt !== undefined && now - input.finishedAt >= 0 && now - input.finishedAt < FINISHED_MS) {
    return {
      kind: "finished",
      title: "Scan finished just now",
      subtitle: canFree ?? "",
      navigationTitle: "Free Disk · Scan finished just now",
      placeholder: listedLine ?? canFree ?? "Scan finished just now",
      action: "Scan Again",
      when: "Just now",
    };
  }
  if (input.listed) {
    const fresh = listedAt === undefined || (now - listedAt >= 0 && now - listedAt < REUSE_MS);
    return {
      kind: fresh ? "fresh" : "older",
      title: ago ? `Last Scan ${ago}` : "Last Scan",
      subtitle: fresh ? (canFree ?? "") : "Scan again for what's there now",
      navigationTitle: ago ? `Free Disk · last Scan ${ago}` : "Free Disk",
      placeholder: listedLine ?? canFree ?? "Last Scan",
      action: "Scan Again",
      ...(ago ? { when: ago === "just now" ? "Just now" : ago } : {}),
    };
  }
  // Nothing listed: no Scan to show, said once, whatever time Mint's menu bar remembers (VM walk 3 12-03 W3-DA: "Last
  // Scan 8 min ago" in the search bar beside "— no Scan yet" in the pane).
  return {
    kind: "none",
    title: "Scan to see what can come back",
    subtitle: "",
    navigationTitle: "Free Disk",
    placeholder: "Scan to see what can come back",
    action: "Scan",
  };
}
