import path from "node:path";
import {
  Follow,
  FollowItem,
  ItemEnd,
  Listing,
  PAGE,
  arrivedText,
  checkDone,
  checkFailed,
  checkWindow,
  firstRange,
  isOver,
  nextListing,
  nextNewRange,
  retryDue,
  settleItem,
  splitNew,
  takeIn,
} from "./follow.js";
import { readFollow, readFollows, updateFollow } from "./follow-store.js";
import { withFileLock } from "./file-lock.js";
import { plural } from "./format.js";
import { AbortError } from "./run.js";

// One look at the followed channels: what became of the queued downloads, what is new on the site, and what goes to
// the queue next. Raycast may end a background command at any moment, so every step is written down as it is made and
// the next look goes on from there. What it needs of Raycast, yt-dlp and the queue is passed in.

/** Where a queued download stands: undefined while it waits or runs. */
export type JobEnd = ItemEnd | undefined;

export type CheckDeps = {
  list: (source: string, range: { from: number; to: number }) => Promise<Listing>;
  /** How the download with this job ended. */
  jobEnd: (runId: string) => JobEnd;
  /**
   * Queue the items in order, as far as it goes. `hold`: why it stopped before the end. An item that is neither queued
   * nor refused is told with its `failure`.
   */
  queue: (
    follow: Follow,
    items: FollowItem[],
  ) => Promise<{
    queued: { id: string; runId: string }[];
    failures: { id: string; message: string }[];
    hold?: Follow["hold"];
  }>;
  /** Take downloads that haven't started out of the queue. */
  dropWaiting: (runIds: string[]) => Promise<void>;
  /** Let downloads that were paused because the site refused them go on, once it can be asked again. */
  resumeBlocked: (runIds: string[]) => Promise<void>;
  /** Free space where the files go, in bytes; undefined when it can't be told. */
  freeBytes: (folder: string) => Promise<number | undefined>;
  notify: (title: string, message: string) => Promise<void>;
  now: () => number;
  /** Most downloads of one channel in the queue at once. */
  room: number;
  signal?: AbortSignal;
};

/** With less free space than this nothing more of a channel is queued. */
export const MIN_FREE_BYTES = 5_000_000_000;
/** After this long a look starts no further part of a long list: the next one goes on. */
const LISTING_BUDGET_MS = 45_000;

/** All that is read of one list to find what is new. `whole`: that is the whole list, or it is in no certain order. */
async function readForNew(
  source: string,
  seen: ReadonlySet<string>,
  list: CheckDeps["list"],
): Promise<{ source: string; items: FollowItem[]; whole: boolean }> {
  const items: FollowItem[] = [];
  const size = checkWindow(source);
  let whole = size >= PAGE;
  let range: { from: number; to: number } | undefined = { from: 1, to: size };
  while (range) {
    const listing: Listing = await list(source, range);
    items.push(...listing.items);
    whole ||= listing.count < range.to - range.from + 1;
    range = nextNewRange(source, range, listing, seen);
  }
  return { source, items, whole };
}

/**
 * Look at one channel. `force`: read its list now, whatever its interval says. The view may pause, change or remove the
 * channel at any moment, so what is done next always goes by what the channel's file says then.
 */
export async function checkFollow(
  root: string,
  id: string,
  deps: CheckDeps,
  o: { force?: boolean } = {},
): Promise<void> {
  const startedAt = deps.now();
  let follow = readFollow(root, id);
  if (!follow) return;

  // 1. What became of the queued downloads: also of a paused channel's, which go on.
  const ends = follow.queued.flatMap(({ runId }) => {
    const end = deps.jobEnd(runId);
    return end ? [{ runId, end }] : [];
  });
  const arrived = follow.queued
    .filter((item) => item.fresh && ends.some((e) => e.runId === item.runId && e.end.status === "done"))
    .map((item) => item.title);
  if (ends.length > 0) {
    follow = await updateFollow(root, id, (f) => {
      for (const { runId, end } of ends) settleItem(f, runId, end, deps.now());
    });
    if (!follow) return;
    if (arrived.length > 0) await deps.notify(`New from ${follow.title}`, arrivedText(arrived));
  }
  if (follow.paused || follow.finishedAt) return;
  if (follow.queued.length > 0) await deps.resumeBlocked(follow.queued.map(({ runId }) => runId));

  // 2. The first reading of its list, part by part. After a failure it waits for its turn, as any check does.
  const mayRead = o.force || follow.errors === 0 || startedAt >= follow.nextCheckAt;
  try {
    for (let range = firstRange(follow); mayRead && range; range = firstRange(follow)) {
      if (deps.signal?.aborted || deps.now() - startedAt > LISTING_BUDGET_MS) return;
      const source = follow.sources[follow.listing!.source];
      const listing: Listing = await deps.list(source, range);
      const read = range;
      follow = await updateFollow(root, id, (f) => {
        // Something else is wanted of it since: that part of the list isn't the next one any more.
        if (!f.listing || f.sources[f.listing.source] !== source || f.listing.next !== read.from) return;
        takeIn(f, listing.items, { want: f.mode !== "new", fresh: false });
        f.listing = nextListing(f, read, listing.count);
        if (!f.listing) checkDone(f, deps.now());
      });
      if (!follow || follow.paused) return;
    }

    // 3. What is new.
    if (!follow.listing && follow.mode !== "once" && (o.force || deps.now() >= follow.nextCheckAt)) {
      const seen = new Set(follow.seen);
      const lists: Awaited<ReturnType<typeof readForNew>>[] = [];
      for (const source of follow.sources) lists.push(await readForNew(source, seen, deps.list));
      follow = await updateFollow(root, id, (f) => {
        // All of it is to be read again since: nothing tells the new ones from the rest now.
        if (f.listing) return;
        for (const { source, items, whole } of lists) {
          if (!f.sources.includes(source)) continue;
          const { fresh, older } = splitNew(items, seen, whole);
          takeIn(f, fresh, { want: true, fresh: true });
          takeIn(f, older, { want: f.mode !== "new", fresh: false });
        }
        checkDone(f, deps.now());
      });
      if (!follow || follow.paused) return;
    }
  } catch (error) {
    if (deps.signal?.aborted || error instanceof AbortError) return;
    const message = error instanceof Error ? error.message : String(error);
    follow = await updateFollow(root, id, (f) => checkFailed(f, message, deps.now()));
    if (!follow || follow.paused) return;
  }

  // 4. What goes to the queue next.
  follow = await updateFollow(root, id, (f) => retryDue(f, deps.now()));
  if (!follow) return;
  const items = follow.pending.slice(0, Math.max(0, deps.room - follow.queued.length));
  if (items.length > 0) {
    const free = await deps.freeBytes(follow.folder);
    if (free !== undefined && free < MIN_FREE_BYTES) {
      await updateFollow(root, id, (f) => void (f.hold = "disk"));
      return;
    }
    // One at a time: a look that is ended half way leaves no download in the queue that nobody wrote down.
    for (const item of items) {
      if (deps.signal?.aborted) return;
      follow = readFollow(root, id);
      if (!follow || follow.paused) return;
      if (!follow.pending.some((p) => p.id === item.id)) continue;
      let answer: Awaited<ReturnType<CheckDeps["queue"]>>;
      try {
        answer = await deps.queue(follow, [item]);
      } catch (error) {
        // A missing tool or folder: nothing of it can be queued until that is put right.
        const message = error instanceof Error ? error.message : String(error);
        await updateFollow(root, id, (f) => void (f.lastError = { at: deps.now(), message }));
        return;
      }
      const { queued, failures, hold } = answer;
      follow = await updateFollow(root, id, (f) => {
        if (hold) f.hold = hold;
        else delete f.hold;
        if (f.errors === 0) delete f.lastError;
        if (hold || (queued.length === 0 && failures.length === 0)) return;
        f.pending = f.pending.filter((p) => p.id !== item.id);
        for (const { runId } of queued) f.queued.push({ ...item, runId });
        for (const { message } of failures) {
          f.queued.push({ ...item, runId: "none" });
          settleItem(f, "none", { status: "failed", message }, deps.now());
        }
      });
      // Removed while this one was queued: whoever removed it couldn't know of it.
      if (!follow) return deps.dropWaiting(queued.map(({ runId }) => runId));
      if (follow.paused || hold) return;
    }
  }

  // 5. A whole channel that has everything.
  if (isOver(follow)) {
    await updateFollow(root, id, (f) => void (f.finishedAt = deps.now()));
    const missing =
      follow.skipped > 0
        ? ` ${plural(follow.skipped, "item")} couldn't be saved or ${follow.skipped === 1 ? "was" : "were"} stopped.`
        : "";
    await deps.notify(follow.title, `The whole list is downloaded: ${plural(follow.saved, "file")}.${missing}`);
  }
}

/** Look at every followed channel, one after another. False when another command is doing it right now. */
export async function checkFollows(
  root: string,
  deps: CheckDeps,
  o: { force?: boolean; waitMs?: number } = {},
): Promise<boolean> {
  const follows = readFollows(root);
  if (follows.length === 0) return true;
  const done = await withFileLock(
    path.join(root, "check.lock"),
    { waitMs: o.waitMs ?? 0, signal: deps.signal },
    async () => {
      // The ones looked at longest ago first: a look that is ended early still gets round to all of them.
      for (const { id } of follows.sort((a, b) => a.nextCheckAt - b.nextCheckAt)) {
        if (deps.signal?.aborted) return true;
        try {
          await checkFollow(root, id, deps, o);
        } catch {
          /* one channel that can't be looked at keeps nobody else from it */
        }
      }
      return true;
    },
  );
  return done ?? false;
}

/** The same for one channel (just followed, or asked for by hand). */
export async function checkOne(
  root: string,
  id: string,
  deps: CheckDeps,
  o: { force?: boolean; waitMs?: number } = {},
): Promise<boolean> {
  const done = await withFileLock(
    path.join(root, "check.lock"),
    { waitMs: o.waitMs ?? 60_000, signal: deps.signal },
    async () => {
      await checkFollow(root, id, deps, o);
      return true;
    },
  );
  return done ?? false;
}
