/**
 * Which day is selected around searches, and which selection reports from Raycast move it.
 *
 * A search lists the matching days in date order and opens on the first match on or after the day
 * the search started from (the most recent match when all are past), so ↑ goes back in time and ↓
 * forward (RAY-14). Each new query aims from that day again. Clearing the search returns to that
 * day, unless the user moved to a result: then it stays on that result (RAY-11).
 *
 * This relies on Raycast selecting the `selectedItemId` sent with new rows and reporting the row it
 * selected, which it does on @raycast/api 2.x (traced 2026-09-25, RAY-18). On 1.104 it picked the
 * last row itself and ignored the prop. So a report of the row CalNav selected is Raycast
 * confirming it, and only a report of another row is the user moving.
 *
 * Raycast used to jump to the top of the month list when a search was cleared, and since the
 * selected day decides which months are loaded, each jump moved the calendar back a month (RAY-9).
 * After a clear or a picked day, a report of the first row is still ignored until the user moves.
 */

/** Result rows carry this prefix, so a result and the same day's row in the month list never share an id. */
const RESULT = "result:";

/** The search words, lowercased and joined by single spaces: "" when the text is no search. */
export function queryOf(text: string): string {
  return text.trim().toLowerCase().split(/\s+/).filter(Boolean).join(" ");
}

export function rowId(day: string, isResult: boolean): string {
  return isResult ? `${RESULT}${day}` : day;
}

/**
 * The `selectedItemId` to send. A search with no rows (its first results loading, a typo) sends
 * none, so the selection that comes back with rows is always a change, which Raycast applies.
 */
export function listSelection(day: string, searching: boolean, resultCount: number): string | undefined {
  return searching && resultCount === 0 ? undefined : rowId(day, searching);
}

/** Least time between two changes of the search results, see `applyDelay`. */
export const RESULTS_INTERVAL_MS = 250;

/**
 * How long to wait before showing results for new search text: none when the results last changed
 * at least `interval` ago, else the rest of it. Raycast loses the selection when new rows arrive
 * while it's still scrolling to the row selected with the previous ones: two updates about 70 ms
 * apart left it on the last row, or on no row with none reported; 117 ms apart was fine (traced
 * 2026-09-25). So typing updates the results at most once per `interval`, with the text as it is then.
 */
export function applyDelay(now: number, lastChange: number, interval = RESULTS_INTERVAL_MS): number {
  return Math.max(0, lastChange + interval - now);
}

export interface SelectionGuard {
  /** Whether the list shows search results, updated as soon as the text changes. */
  searching: boolean;
  /** A search was just cleared or a day picked, and the user hasn't moved since: jumps to the top are ignored. */
  settling: boolean;
  /** The user moved to a result since the query last changed. */
  moved: boolean;
}

/** The list as last rendered: its first row's id, the selected row's id and, in a search, every result row's id. */
export interface ShownList {
  firstRow: string;
  selected: string;
  results?: ReadonlySet<string>;
}

export const IDLE_GUARD: SelectionGuard = { searching: false, settling: false, moved: false };

/**
 * New guard for a change of query, given as `queryOf` the text ("" is no search). The same query
 * again (a trailing space, Raycast echoing the text back) changes nothing.
 */
export function changeQuery(guard: SelectionGuard, before: string, after: string): SelectionGuard {
  if (before === after) return guard;
  return after
    ? { searching: true, settling: false, moved: false }
    : { searching: false, settling: true, moved: false };
}

/** The day to select when a search is cleared: the result the user moved to, else the day it started from. */
export function dayAfterSearch(guard: SelectionGuard, startDay: string, selected: string): string {
  return guard.moved ? selected : startDay;
}

/** The first of `days` (ascending day keys) on or after `from`, else the last; undefined when there are none. */
function firstFrom(days: readonly string[], from: string): string | undefined {
  return days.find((d) => d >= from) ?? days[days.length - 1];
}

/**
 * The result to select when the results change (`day`, undefined to keep the selection) and the
 * guard after it. A new query (`fresh`), or results the user hasn't moved in, open on the first
 * match on or after `startDay`. A result the user moved to stays selected while it still matches;
 * when it's gone, the next match after it is taken.
 */
export function aimFor(
  guard: SelectionGuard,
  days: readonly string[],
  selected: string,
  startDay: string,
  fresh: boolean,
): { day?: string; guard: SelectionGuard } {
  const moved = guard.moved && !fresh;
  const next = { ...guard, moved };
  if (moved && days.includes(selected)) return { guard: next };
  return { day: firstFrom(days, moved ? selected : startDay), guard: next };
}

/**
 * New guard for a day the user picked (Today, Go to Date, next week…). The day is rarely one of
 * the results, so a pick during a search ends it, and jumps to the top of the month list that
 * follow are ignored as after a clear. Outside a search it ends any settling.
 */
export function pickDay(guard: SelectionGuard): SelectionGuard {
  return guard.searching ? { searching: false, settling: true, moved: false } : IDLE_GUARD;
}

/** `day` is the day to select, or undefined to keep the current one. */
export function readSelection(
  id: string | null,
  guard: SelectionGuard,
  shown: ShownList,
): { day?: string; guard: SelectionGuard } {
  if (!id) return { guard };
  const isResult = id.startsWith(RESULT);
  // Left over from the list shown before the text changed.
  if (isResult !== guard.searching) return { guard };
  // A result of an earlier query that this one no longer matches.
  if (isResult && shown.results && !shown.results.has(id)) return { guard };
  // Raycast confirming the row CalNav selected, and after a clear its jumps to the top (RAY-9),
  // change nothing. Any other row is the user moving.
  if (id === shown.selected || (guard.settling && id === shown.firstRow)) return { guard };
  return {
    day: isResult ? id.slice(RESULT.length) : id,
    guard: { searching: guard.searching, settling: false, moved: guard.searching },
  };
}
