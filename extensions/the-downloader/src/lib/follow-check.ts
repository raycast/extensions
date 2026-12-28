import path from "node:path";
import {
  Follow,
  FollowItem,
  ItemEnd,
  Listing,
  arrivedText,
  checkDone,
  checkFailed,
  checkWindow,
  firstRange,
  isOver,
  nextListing,
  retryDue,
  settleItem,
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

/** Look at one channel. `force`: read its list now, whatever its interval says. */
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
      const listing: Listing = await deps.list(follow.sources[follow.listing!.source], range);
      const read = range;
      follow = await updateFollow(root, id, (f) => {
        takeIn(f, listing.items, { want: f.mode !== "new", fresh: false });
        f.listing = nextListing(f, read, listing.count);
        if (!f.listing) checkDone(f, deps.now());
      });
      if (!follow) return;
    }

    // 3. What is new.
    if (!follow.listing && follow.mode !== "once" && (o.force || deps.now() >= follow.nextCheckAt)) {
      const items: FollowItem[] = [];
      for (const source of follow.sources) {
        const size = checkWindow(source);
        for (let from = 1; ; from += size) {
          const listing = await deps.list(source, { from, to: from + size - 1 });
          items.push(...listing.items);
          // A list with everything new (a channel that posts a lot, a computer that was off for weeks) goes on.
          const known = new Set(follow.seen);
          const allNew = listing.items.length > 0 && listing.items.every((item) => !known.has(item.id));
          const whole = size >= 1_000;
          if (listing.count < size || (!whole && !allNew) || from > 10 * size) break;
        }
      }
      follow = await updateFollow(root, id, (f) => {
        takeIn(f, items, { want: true, fresh: true });
        checkDone(f, deps.now());
      });
      if (!follow) return;
    }
  } catch (error) {
    if (deps.signal?.aborted || error instanceof AbortError) return;
    const message = error instanceof Error ? error.message : String(error);
    follow = await updateFollow(root, id, (f) => checkFailed(f, message, deps.now()));
    if (!follow) return;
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
      if (!follow || hold) return;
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
