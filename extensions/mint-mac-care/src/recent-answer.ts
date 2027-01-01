// What a command shows when it opens: Mint's last answer to a slow look, or a
// new look. Pure, so the tests call what the commands decide.
//
// Yukun, 2026-11-10: "我们如果默认其实一个小时扫一次的话，你这儿应该直接给他显示
// 就是最近的这次结果". Free Disk and Optimize Storage scanned the whole Mac on
// every opening (5 to 7 minutes for Free Disk that night), where the app shows
// its last Scan at once.

/** Mint keeps a review 15 minutes (`MCPPlanStore.lifetime`); a minute short, so ↵ never lands on an expired one. */
export const ACTIONABLE_MS = 14 * 60_000;
/** Mint looks once an hour by itself; within the hour its last answer is shown and nothing is scanned. */
export const REUSE_MS = 60 * 60_000;

/** An answer as a command kept it, and when Mint gave it. */
export type Recent<T> = { at: number; data: T };

function age(at: number, now: number): number {
  return now - at;
}

/** Whether opening the command starts a new look: nothing kept, or what is kept is an hour old (or from the future). */
export function looksAgain(recent: { at: number } | undefined, now = Date.now()): boolean {
  if (!recent) return true;
  const elapsed = age(recent.at, now);
  return !(elapsed >= 0 && elapsed < REUSE_MS);
}

/** Whether Mint still holds the answer's review, so ↵ acts on it without a new look. */
export function canActOn(recent: { at: number } | undefined, now = Date.now()): boolean {
  if (!recent) return false;
  const elapsed = age(recent.at, now);
  return elapsed >= 0 && elapsed < ACTIONABLE_MS;
}

/** When a kept answer was given, as the placeholder says it: "just now", "12 min ago", "2 h ago", "3 days ago". */
export function scannedAgo(at: number, now = Date.now()): string {
  const minutes = Math.floor(Math.max(0, age(at, now)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** Two times this close are one look written twice (a Scan, then its save). */
const SAME_LOOK_MS = 2 * 60_000;
/** Mint's time for a Scan is a whole second, and Raycast's is when its answer came. */
const OWN_COPY_MS = 5_000;

/**
 * When the Scan behind Mint's saved rows ran. `disk.saved` says when its file was written, and Mint writes it again
 * whenever a clean prunes it (`LastScanStore.save`), so after Yukun's clean on 2026-11-23 the 11-hour-old Scan read
 * "last Scan just now". The menu bar's snapshot keeps the Scan's own time through a clean (`OneClickEngine.
 * updateOpportunitySnapshotAfterCleanup`): when it is no newer than the save, it is the Scan's time.
 */
export function scanTimeOf(savedAt: number, menuBarAt: number | undefined): number {
  if (menuBarAt === undefined || !Number.isFinite(menuBarAt)) return savedAt;
  return menuBarAt <= savedAt + SAME_LOOK_MS ? Math.min(menuBarAt, savedAt) : savedAt;
}

/**
 * The one "Last Scan" Free Disk and Mac Status show (round 15, VM walk 6: one Scan read "10 min ago" in Free Disk's
 * Optimizable pane, "32 min ago" in its footer and "41 min ago" in Mac Status): the newest of the Scan times a surface
 * holds, said on the clock of the moment it draws (`scannedAgo`). `shown` is when the figures or rows shown were found,
 * `mint` Mint's last Scan as its menu bar counts it, `raycast` when a Scan Raycast asked for last finished
 * (`raycastScanAt`): in the walk, Mint's menu bar still named 12:32 after Raycast's Scan at 12:53. A copies look alone
 * is not a Scan.
 */
export function lastScanAt(times: { shown?: number; mint?: number; raycast?: number }): number | undefined {
  const known = [times.shown, times.mint, times.raycast].filter(
    (at): at is number => at !== undefined && Number.isFinite(at) && at > 0,
  );
  return known.length ? Math.max(...known) : undefined;
}

/**
 * Whether Mint has scanned since an answer Raycast kept (`keptAt`), by its menu bar's time (`mintAt`), which only a Scan
 * moves, never a clean. Then Raycast's own answer is no longer the last Scan, though Mint still holds its review: a Scan
 * in Mint ten minutes after one in Raycast was not shown for up to 14 minutes (2026-12-22). Mint notes a Scan Raycast
 * asked for before it answers (3 s before, VM walk 9), so its own time is never later than the answer's.
 */
export function mintScannedSince(keptAt: number, mintAt: number | undefined): boolean {
  return mintAt !== undefined && Number.isFinite(mintAt) && mintAt > keptAt + OWN_COPY_MS;
}

/** Which of Free Disk's sources its figures come from: Raycast's kept answer, Mint's saved rows, its Disk page. */
export type DiskSource = "kept" | "saved" | "page" | "waiting" | "none";

/**
 * The newest look Free Disk has, for its groups and its header (Yukun, 2026-11-23: at 2:09 of her recording Free Disk
 * opened on "74.5 GB can be freed · last Scan 2 days ago", the Disk page's figures from 11-20, while `disk.saved`
 * still read Mint's 11-hour-old Scan; she pressed ↵ before it answered). Each time is when that look ran: `kept`
 * Raycast's own answer, `saved` Mint's saved rows once `disk.saved` has answered, `page` the Disk page's groups,
 * `menuBar` Mint's last Scan as the menu bar counts it (a total, no groups). While `disk.saved` is on its way and
 * nothing in hand is as new as Mint's last Scan, the groups wait for it rather than show older figures.
 */
export function diskSource(input: {
  kept?: number;
  saved?: number;
  savedPending: boolean;
  page?: number;
  menuBar?: number;
}): DiskSource {
  const known = (
    [
      ["kept", input.kept],
      ["saved", input.saved],
      ["page", input.page],
    ] as Array<[DiskSource, number | undefined]>
  ).filter((entry): entry is [DiskSource, number] => entry[1] !== undefined && Number.isFinite(entry[1]));
  // Mint's saved rows can be acted on; Raycast's kept answer wins only when it is clearly the newer look.
  const order = (source: DiskSource) => (source === "saved" ? 2 : source === "kept" ? 1 : 0);
  known.sort((a, b) => (Math.abs(b[1] - a[1]) < SAME_LOOK_MS ? order(b[0]) - order(a[0]) : b[1] - a[1]));
  const newest = known[0];
  if (input.savedPending) {
    const behind = !newest || (input.menuBar !== undefined && newest[1] + SAME_LOOK_MS < input.menuBar);
    if (behind) return "waiting";
  }
  return newest ? newest[0] : "none";
}

/**
 * The Disk page's Optimizable figure, when it still says what Mint knows: not when Mint has looked at copies since
 * the page drew it (`clone-dedupe-scan.json`). On 2026-11-23 the page's 0 B from 11-20 read "None" in Free Disk and
 * "0 B" in Mac Status, while Mint's copies look of 11-22 had found 1,379 sets of copies.
 */
export function pageOptimizable(bytes: number | undefined, pageAt: number | undefined, copiesAt: number | undefined) {
  if (bytes === undefined || pageAt === undefined) return undefined;
  return copiesAt !== undefined && copiesAt > pageAt + SAME_LOOK_MS ? undefined : bytes;
}

/**
 * Optimizable's figure while no copies look is held: the Disk page's (`page`), or, when it is newer, what the last
 * Optimize from Raycast left there (`left`, `noteOptimizableLeft`). An Optimize spends the look it ran on, so after the
 * free week stopped one at 1.2 GB of 14.8 GB every page read "—" (the Store pictures' walk, 2027-01-01). Either stands
 * until Mint looks at copies again (`pageOptimizable`).
 */
export function optimizableFigure(
  page: { bytes?: number; at?: number } | undefined,
  left: { bytes: number; at: number } | undefined,
): { bytes?: number; at?: number; left?: boolean } {
  if (left && left.at > (page?.at ?? 0)) return { bytes: left.bytes, at: left.at, left: true };
  return { bytes: page?.bytes, at: page?.at };
}

/**
 * What Free Disk keeps for its next opening, or nothing (review 12-03 C-F2). Never a Disk answer whose session a clean
 * spent (`diskSession`, the session Mint holds for it now, is no longer its own), nor one older than the last clean's
 * end (`runEnded`): it lists rows that clean removed, and Mint has dropped its session. Before, a change of the copies
 * after a clean wrote the pre-clean Scan back, and the next opening listed deleted rows that ↵ could not clean. Its
 * copies go with it once partitioned, and only while an Optimize has not spent them.
 */
export function answerToKeep<D extends { sessionID: string }, C extends { sessionID: string }, P>(input: {
  at: number;
  disk?: D;
  copies?: C;
  present?: P;
  partitioned: boolean;
  diskSession: string | null | undefined;
  copiesSpent: boolean;
  runEnded?: number;
}): Recent<{ disk: D; copies?: C; present?: P }> | undefined {
  if (!input.disk || input.diskSession !== input.disk.sessionID) return undefined;
  if (input.runEnded !== undefined && input.at < input.runEnded) return undefined;
  const both = Boolean(input.copies) && input.partitioned && !input.copiesSpent;
  return {
    at: input.at,
    data: { disk: input.disk, copies: both ? input.copies : undefined, present: both ? input.present : undefined },
  };
}

/**
 * Optimizable's look, kept for the next opening and Mac Status when this opening has no Scan of its own to keep it
 * with (`scanned`: `answerToKeep` keeps the copies with that Scan). VM walk 4 12-03 F1: Mint's last Scan was listed, ↵
 * looked only at copies (4.4 GB), and both later screens read "—", since `answerToKeep` keeps nothing without a Scan.
 * Once partitioned, and never copies an Optimize spent. `at` is when the look answered: its hour and Mint's 14 minutes
 * count from then.
 */
export function copiesToKeep<C extends { sessionID: string }, P>(input: {
  at: number;
  scanned: boolean;
  copies?: C;
  present?: P;
  partitioned: boolean;
  copiesSpent: boolean;
}): Recent<{ copies: C; present?: P }> | undefined {
  if (input.scanned || !input.copies || !input.partitioned || input.copiesSpent) return undefined;
  return { at: input.at, data: { copies: input.copies, present: input.present } };
}

/** A kept answer, when no clean has ended since it was given (`runEnded`); else nothing, and the opening asks again. */
export function stillSays<T extends { at: number }>(
  recent: T | undefined,
  runEnded: number | undefined,
): T | undefined {
  return recent && (runEnded === undefined || recent.at >= runEnded) ? recent : undefined;
}

/**
 * Whether Mint still holds Optimizable's copies session, so ↵ optimizes without looking again (review 12-03 C-F19):
 * this opening's copies answer by when it answered, else the kept one by when it was kept. Before, an answer in this
 * opening never aged, and ↵ after 15 minutes was refused by Mint.
 */
export function copiesActionable(input: { answeredAt?: number; keptAt?: number }, now = Date.now()): boolean {
  if (input.answeredAt !== undefined) return canActOn({ at: input.answeredAt }, now);
  return input.keptAt !== undefined && canActOn({ at: input.keptAt }, now);
}
