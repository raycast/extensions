// Run with: npx tsx src/search-selection.test.ts
import assert from "node:assert/strict";
import {
  aimFor,
  applyDelay,
  changeQuery,
  dayAfterSearch,
  IDLE_GUARD,
  listSelection,
  pickDay,
  queryOf,
  readSelection,
  rowId,
  type SelectionGuard,
  type ShownList,
} from "./search-selection";

const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * The navigator's list, reduced to what matters here: while searching it shows `results` (null
 * while they load), else every day of the selected day's month and its neighbours. Like the
 * navigator, it remembers the day a search started from, aims a new query (once its results are
 * there) and new data with `aimFor`, and on a clear returns to the start day unless the user moved.
 * `confirm` is what Raycast does on 2.x when the rows change: select the row CalNav sent and report
 * it. `raycastJump` is what it did on 1.104 after a text change: report the top row of the list it has.
 */
class Navigator {
  guard: SelectionGuard = IDLE_GUARD;
  query = "";
  start: string | null = null;
  /** The query last aimed, so new data for it isn't a new query. */
  aimed = "";
  constructor(
    public selected: string,
    private results: string[] | null,
    private accept: "guarded" | "old" = "guarded",
  ) {}
  get searching(): boolean {
    return this.query !== "";
  }
  rows(): string[] {
    if (this.searching) return (this.results ?? []).map((d) => rowId(d, true));
    const [y, m] = this.selected.split("-").map(Number);
    const out: string[] = [];
    for (let d = new Date(y, m - 2, 1); d < new Date(y, m + 1, 1); d.setDate(d.getDate() + 1)) out.push(key(d));
    return out;
  }
  shown(): ShownList {
    const rows = this.rows();
    return this.searching
      ? { firstRow: rows[0] ?? "", selected: rowId(this.selected, true), results: new Set(rows) }
      : { firstRow: rows[0], selected: this.selected };
  }
  /** `results` replaces the matches, for a query that matches other days; null while they load. */
  type(text: string, results?: string[] | null) {
    const next = queryOf(text);
    if (results !== undefined) this.results = results;
    if (this.accept === "old") {
      this.query = next;
      return;
    }
    const before = this.query;
    if (next && !before) this.start = this.selected;
    if (!next && before) {
      this.selected = dayAfterSearch(this.guard, this.start ?? this.selected, this.selected);
      this.start = null;
    }
    this.guard = changeQuery(this.guard, before, next);
    this.query = next;
    if (!next) this.aimed = "";
    else if (this.results && this.aimed !== next) this.aim();
  }
  /** Results arriving: a first load, fresher data, or another calendar scope. */
  load(results: string[]) {
    this.results = results;
    if (this.searching) this.aim();
  }
  /** Another calendar scope: its results load, then arrive. */
  rescope(results: string[]) {
    this.results = null;
    this.load(results);
  }
  private aim() {
    const fresh = this.aimed !== this.query;
    this.aimed = this.query;
    const r = aimFor(this.guard, this.results ?? [], this.selected, this.start ?? this.selected, fresh);
    this.guard = r.guard;
    if (r.day) this.selected = r.day;
  }
  report(id: string | null) {
    if (this.accept === "old") {
      // Before RAY-9: every report moved the selection.
      if (id) this.selected = id.replace(/^result:/, "");
      return;
    }
    const r = readSelection(id, this.guard, this.shown());
    this.guard = r.guard;
    if (r.day) this.selected = r.day;
  }
  confirm() {
    this.report(rowId(this.selected, this.searching));
  }
  /** Today, Go to Date, next week…: the navigator clears the search text itself and selects the day. */
  pick(day: string) {
    this.guard = pickDay(this.guard);
    this.query = "";
    this.start = null;
    this.selected = day;
  }
  raycastJump(times = 1) {
    for (let i = 0; i < times; i++) this.report(this.rows()[0]);
  }
}

// Searches start from 2026-09-15 unless a test says otherwise, so a search for RESULTS opens on UPCOMING.
const START = "2026-09-15";
const EARLIER = "2025-11-03";
const UPCOMING = "2026-10-06";
const LATER = "2027-02-14";
const RESULTS = [EARLIER, UPCOMING, LATER];

const cases: [string, () => void][] = [
  [
    "empty and whitespace-only queries are not searches; case and spacing don't make a new query",
    () => {
      assert.equal(queryOf(""), "");
      assert.equal(queryOf("   "), "");
      assert.equal(queryOf("\t \n"), "");
      assert.equal(queryOf(" dentist "), "dentist");
      assert.equal(queryOf("  Board   Meeting "), "board meeting");
    },
  ],
  [
    "a result row and the same day's month row never share an id",
    () => {
      assert.notEqual(rowId("2026-10-06", true), rowId("2026-10-06", false));
      assert.equal(rowId("2026-10-06", false), "2026-10-06");
    },
  ],
  [
    "a search opens on the first match on or after the day it started from (RAY-14)",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      assert.equal(nav.selected, UPCOMING);
      nav.confirm();
      assert.equal(nav.selected, UPCOMING);
      assert.equal(nav.guard.moved, false);
    },
  ],
  [
    "a search opens on the start day itself when it matches",
    () => {
      const nav = new Navigator(UPCOMING, RESULTS);
      nav.type("dentist");
      assert.equal(nav.selected, UPCOMING);
    },
  ],
  [
    "a search from after every match opens on the most recent one",
    () => {
      const nav = new Navigator("2027-06-01", RESULTS);
      nav.type("dentist");
      assert.equal(nav.selected, LATER);
    },
  ],
  [
    "each new query aims from the start day again, even after a move",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.report(rowId(LATER, true)); // the user moves
      assert.equal(nav.selected, LATER);
      nav.type("dentist appt", ["2026-09-20", "2026-11-01"]);
      assert.equal(nav.selected, "2026-09-20");
      assert.equal(nav.guard.moved, false);
    },
  ],
  [
    "the same query with other case or spacing keeps the user's result",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.report(rowId(LATER, true));
      nav.type("Dentist ");
      assert.equal(nav.selected, LATER);
      assert.equal(nav.guard.moved, true);
    },
  ],
  [
    "clearing a search you didn't move in returns to the day it started from (RAY-11)",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.confirm();
      nav.type("");
      assert.equal(nav.selected, START);
      nav.confirm();
      nav.raycastJump(3);
      assert.equal(nav.selected, START);
      assert.equal(nav.searching, false);
    },
  ],
  [
    "narrowing and widening a query without moving, then clearing, returns to the start day",
    () => {
      const nav = new Navigator(START, RESULTS);
      for (const [text, results] of [
        ["d", RESULTS],
        ["de", [EARLIER, LATER]],
        ["den", [LATER]],
        ["de", [EARLIER, LATER]],
        ["d", RESULTS],
      ] as const) {
        nav.type(text, [...results]);
        nav.confirm();
      }
      assert.equal(nav.selected, UPCOMING);
      nav.type("");
      assert.equal(nav.selected, START);
    },
  ],
  [
    "clearing after moving to a result lands on it, however often Raycast jumps to the top (RAY-9)",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.report(rowId(LATER, true));
      nav.type("");
      assert.equal(nav.selected, LATER);
      nav.raycastJump(10);
      assert.equal(nav.selected, LATER);
    },
  ],
  [
    "before the RAY-9 fix, Raycast's jumps to the top after a clear walk the calendar backwards",
    () => {
      // Guards the simulation itself: if this stops walking, the RAY-9 tests prove nothing.
      const nav = new Navigator(UPCOMING, RESULTS, "old");
      nav.type("dentist");
      nav.report(rowId(UPCOMING, true));
      nav.type("");
      nav.raycastJump(4);
      assert.equal(nav.selected, "2026-06-01"); // a month further back per jump
    },
  ],
  [
    "the old results' top row, reported after the clear, is ignored",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.report(rowId(LATER, true));
      nav.type("");
      nav.report(rowId(EARLIER, true));
      nav.raycastJump(3);
      assert.equal(nav.selected, LATER);
    },
  ],
  [
    "a row Raycast reports before the clear counts as a move, then stays put",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.report(rowId(EARLIER, true));
      nav.type("");
      nav.raycastJump(10);
      assert.equal(nav.selected, EARLIER);
    },
  ],
  [
    "whitespace left in the field counts as cleared",
    () => {
      const moved = new Navigator(START, RESULTS);
      moved.type("dentist");
      moved.report(rowId(LATER, true));
      moved.type("   ");
      moved.raycastJump(5);
      assert.equal(moved.selected, LATER);
      assert.equal(moved.searching, false);

      const still = new Navigator(START, RESULTS);
      still.type("dentist");
      still.type("   ");
      assert.equal(still.selected, START);
    },
  ],
  [
    "Raycast confirming the selected day after a clear doesn't end the guard",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.report(rowId(LATER, true));
      nav.type("");
      nav.confirm();
      nav.raycastJump(3);
      assert.equal(nav.selected, LATER);
    },
  ],
  [
    "the user's first move after a clear is followed, and the first row is ordinary again",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.type("");
      nav.raycastJump();
      nav.report("2026-09-16");
      assert.equal(nav.selected, "2026-09-16");
      assert.deepEqual(nav.guard, IDLE_GUARD);
      nav.report(nav.rows()[0]);
      assert.equal(nav.selected, "2026-08-01");
    },
  ],
  [
    "a month row reported during a search is ignored",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.report("2026-08-01");
      assert.equal(nav.selected, UPCOMING);
    },
  ],
  [
    "a result the new query no longer matches, reported late, is ignored",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.type("dentist feb", [LATER]);
      assert.equal(nav.selected, LATER);
      nav.report(rowId(UPCOMING, true)); // from the list before the text changed
      assert.equal(nav.selected, LATER);
      assert.equal(nav.guard.moved, false);
    },
  ],
  [
    "while the first results load nothing is selected, then the search opens on its upcoming match",
    () => {
      const nav = new Navigator(START, null);
      nav.type("dentist");
      assert.equal(nav.selected, START);
      nav.report(null);
      assert.equal(nav.selected, START);
      nav.load(RESULTS);
      assert.equal(nav.selected, UPCOMING);
      assert.equal(nav.guard.moved, false);
    },
  ],
  [
    "clearing while the first results load returns to the start day",
    () => {
      const nav = new Navigator(START, null);
      nav.type("dentist");
      nav.type("");
      assert.equal(nav.selected, START);
    },
  ],
  [
    "a typo with no matches keeps the selection, and fixing it aims again",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.type("dentistt", []);
      assert.equal(nav.selected, UPCOMING);
      nav.type("dentist", RESULTS);
      assert.equal(nav.selected, UPCOMING);
      nav.confirm();
      assert.equal(nav.guard.moved, false);
    },
  ],
  [
    "a search with no rows sends no selection, so rows that come back carry a changed one",
    () => {
      assert.equal(listSelection(UPCOMING, true, 0), undefined);
      assert.equal(listSelection(UPCOMING, true, 3), rowId(UPCOMING, true));
      assert.equal(listSelection(START, false, 0), START);
    },
  ],
  [
    "switching calendars mid-search keeps the result the user moved to while it still matches",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.report(rowId(LATER, true));
      nav.rescope([UPCOMING, LATER]);
      assert.equal(nav.selected, LATER);
      nav.type("");
      assert.equal(nav.selected, LATER);
    },
  ],
  [
    "switching calendars mid-search without moving opens on the new scope's upcoming match",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.rescope([EARLIER, "2026-11-01"]);
      assert.equal(nav.selected, "2026-11-01");
      nav.type("");
      assert.equal(nav.selected, START);
    },
  ],
  [
    "fresh data the user hasn't moved in aims from the start day again",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.load([EARLIER, "2026-09-20", LATER]);
      assert.equal(nav.selected, "2026-09-20");
    },
  ],
  [
    "fresh data keeps the user's result while it matches, else takes the next match after it",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.report(rowId(LATER, true));
      nav.load(["2026-09-20", LATER]);
      assert.equal(nav.selected, LATER);
      nav.load(["2026-09-20", "2027-03-01"]);
      assert.equal(nav.selected, "2027-03-01");
      nav.type("");
      assert.equal(nav.selected, "2027-03-01");
    },
  ],
  [
    "a query with no matches keeps the selection until one matches",
    () => {
      assert.deepEqual(aimFor(IDLE_GUARD, [], START, START, true), { day: undefined, guard: IDLE_GUARD });
    },
  ],
  [
    "picking a date during a search leaves the search and lands on that date (RAY-10)",
    () => {
      const nav = new Navigator(START, RESULTS);
      nav.type("dentist");
      nav.pick("2026-12-25"); // not one of the results
      assert.equal(nav.searching, false);
      nav.report(rowId(EARLIER, true)); // left over from the results
      nav.type(""); // Raycast echoing the cleared text back
      nav.raycastJump(10);
      assert.equal(nav.selected, "2026-12-25");
      nav.report("2026-12-26"); // the user's next move is followed
      assert.equal(nav.selected, "2026-12-26");
      assert.deepEqual(nav.guard, IDLE_GUARD);
    },
  ],
  [
    "picking a date outside a search ends the settling after a clear",
    () => {
      assert.deepEqual(pickDay(IDLE_GUARD), IDLE_GUARD);
      assert.deepEqual(pickDay({ searching: false, settling: true, moved: false }), IDLE_GUARD);
      assert.deepEqual(pickDay({ searching: true, settling: false, moved: true }), {
        searching: false,
        settling: true,
        moved: false,
      });
    },
  ],
  [
    "results change at most once per interval: at once after a pause, else when the interval is up",
    () => {
      assert.equal(applyDelay(10_000, 0, 250), 0);
      assert.equal(applyDelay(10_000, 9_750, 250), 0);
      assert.equal(applyDelay(10_000, 9_930, 250), 180);
      assert.equal(applyDelay(10_000, 10_000, 250), 250);
    },
  ],
  [
    "the same query again, or clearing an empty field again, changes nothing",
    () => {
      const searching = changeQuery(IDLE_GUARD, "", "dentist");
      const moved = { ...searching, moved: true };
      assert.deepEqual(changeQuery(moved, "dentist", "dentist"), moved);
      assert.deepEqual(changeQuery(IDLE_GUARD, "", ""), IDLE_GUARD);
    },
  ],
];

let failed = 0;
for (const [name, check] of cases) {
  try {
    check();
    console.log("ok  ", name);
  } catch (e) {
    failed++;
    console.log("FAIL", name, "\n     ", (e as Error).message);
  }
}
process.exit(failed ? 1 : 0);
