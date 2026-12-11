import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  type Agenda,
  type AgendaEvent,
  formatDuration,
  isStale,
  loadAgenda,
  isJoinable,
  nextAfterToday,
  pageDots,
  paginate,
  primaryJoin,
  relativeLabel,
  remainingToday,
  secondsUntilNextChange,
} from "../src/agenda.ts";

// Local noon today, so +/- a few hours stays on the same day
const noon = (() => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return d.getTime() / 1000;
})();
const H = 3600;

function ev(id: string, start: number, end: number, extra: Partial<AgendaEvent> = {}): AgendaEvent {
  return {
    id,
    title: id,
    start: "",
    end: "",
    startEpoch: noon + start,
    endEpoch: noon + end,
    allDay: false,
    declined: false,
    color: null,
    calendar: null,
    location: null,
    ...extra,
  };
}

function agenda(events: AgendaEvent[], extra: Partial<Agenda> = {}): Agenda {
  return {
    schema: 1,
    app: { version: "0.14.0" },
    generatedAt: "",
    syncedAt: "",
    syncedAtEpoch: noon,
    timeZone: "UTC",
    events,
    ...extra,
  };
}

test("remainingToday: in progress and upcoming, skips past, declined, all-day and tomorrow", () => {
  const a = agenda([
    ev("tomorrow", 13 * H, 14 * H),
    ev("upcoming", 2 * H, 3 * H),
    ev("past", -3 * H, -2 * H),
    ev("declined", 1 * H, 2 * H, { declined: true }),
    ev("allday", -12 * H, 12 * H, { allDay: true }),
    ev("now", -0.5 * H, 0.5 * H),
  ]);
  assert.deepEqual(
    remainingToday(a, noon).map((e) => e.id),
    ["now", "upcoming"],
  );
});

test("remainingToday: an event ending exactly now is over", () => {
  assert.deepEqual(remainingToday(agenda([ev("done", -H, 0)]), noon), []);
});

test("nextAfterToday finds the first countable event after midnight", () => {
  const a = agenda([
    ev("later", 30 * H, 31 * H),
    ev("declined", 13 * H, 14 * H, { declined: true }),
    ev("first", 14 * H, 15 * H),
  ]);
  assert.equal(nextAfterToday(a, noon)?.id, "first");
});

test("relativeLabel", () => {
  assert.equal(relativeLabel(ev("a", 35 * 60, H), noon), "in 35m");
  assert.equal(relativeLabel(ev("b", -H, 12 * 60), noon), "12m left");
  assert.equal(relativeLabel(ev("c", 2 * H, 3 * H), noon), "in 2h");
});

test("formatDuration rounds up and drops 0m", () => {
  assert.equal(formatDuration(1), "1m");
  assert.equal(formatDuration(59 * 60 + 1), "1h");
  assert.equal(formatDuration(80 * 60), "1h 20m");
});

const link = {
  join: { url: "https://meet.google.com/x", provider: "meet" as const, dotttUrl: "dottt://join/x", autoJoin: true },
};

test("isJoinable: needs a link; running or starting within 5 minutes", () => {
  assert.equal(isJoinable(ev("running", -H, H, link), noon), true);
  assert.equal(isJoinable(ev("soon", 4 * 60, H, link), noon), true);
  assert.equal(isJoinable(ev("later", 10 * 60, H, link), noon), false);
  assert.equal(isJoinable(ev("no link", -H, H), noon), false);
  assert.equal(isJoinable(ev("over", -H, 0, link), noon), false);
});

test("primaryJoin: skips running meetings without a link", () => {
  const events = [ev("no link", -H, H), ev("linked", -0.5 * H, H, link)];
  assert.equal(primaryJoin(events, noon)?.id, "linked");
});

test("primaryJoin: a meeting about to start beats the running one", () => {
  const events = [ev("running", -H, 3 * 60, link), ev("next", 3 * 60, H, link)];
  assert.equal(primaryJoin(events, noon)?.id, "next");
});

test("primaryJoin: most recently started running meeting; none when nothing is joinable", () => {
  assert.equal(primaryJoin([ev("old", -2 * H, H, link), ev("new", -0.5 * H, H, link)], noon)?.id, "new");
  assert.equal(primaryJoin([ev("later", H, 2 * H, link)], noon), undefined);
});

test("secondsUntilNextChange picks the nearest start, end or join window", () => {
  assert.equal(secondsUntilNextChange([ev("a", -H, 600), ev("b", 900, H)], noon), 600);
  assert.equal(secondsUntilNextChange([ev("c", 400, H)], noon), 100);
  assert.equal(secondsUntilNextChange([], noon), undefined);
});

test("paginate: pages of 3, full last page, clamps out-of-range pages", () => {
  const items = [1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual(paginate(items, 0, 3), { items: [1, 2, 3], index: 0, count: 3, remaining: 4 });
  assert.deepEqual(paginate(items, 1, 3), { items: [4, 5, 6], index: 1, count: 3, remaining: 1 });
  // Last page shows the final three, not just [7]
  assert.deepEqual(paginate(items, 2, 3), { items: [5, 6, 7], index: 2, count: 3, remaining: 0 });
  // A meeting ended and the list shrank under the current page
  assert.deepEqual(paginate([1, 2], 2, 3), { items: [1, 2], index: 0, count: 1, remaining: 0 });
  assert.deepEqual(paginate([], 0, 3), { items: [], index: 0, count: 1, remaining: 0 });
});

test("pageDots: one dot per page, scrollbar-style past three pages, none for one page", () => {
  const dots = (n: number, page: number) =>
    pageDots(
      paginate(
        Array.from({ length: n }, (_, i) => i),
        page,
        3,
      ),
    );
  assert.equal(dots(3, 0), undefined);
  assert.deepEqual(dots(5, 0), { dots: 2, current: 0 });
  assert.deepEqual(dots(5, 1), { dots: 2, current: 1 });
  assert.deepEqual(dots(9, 2), { dots: 3, current: 2 });
  // 4 pages: first top, last bottom, the two middle pages share the middle dot
  assert.deepEqual(dots(11, 0), { dots: 3, current: 0 });
  assert.deepEqual(dots(11, 1), { dots: 3, current: 1 });
  assert.deepEqual(dots(11, 2), { dots: 3, current: 1 });
  assert.deepEqual(dots(11, 3), { dots: 3, current: 2 });
});

test("isStale", () => {
  assert.equal(isStale(agenda([], { syncedAtEpoch: noon - 60 }), noon), false);
  assert.equal(isStale(agenda([], { syncedAtEpoch: noon - 2 * H }), noon), true);
  assert.equal(isStale(agenda([], { syncedAtEpoch: null }), noon), true);
});

test("loadAgenda: missing, unsupported schema, bad JSON, ok", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dottt-agenda-"));
  const path = join(dir, "agenda.json");

  assert.deepEqual(await loadAgenda(path), { status: "missing" });

  await writeFile(path, JSON.stringify({ schema: 2, events: [] }));
  assert.equal((await loadAgenda(path)).status, "unsupported");

  await writeFile(path, "{not json");
  assert.equal((await loadAgenda(path)).status, "error");

  await writeFile(path, JSON.stringify(agenda([ev("a", 0, H)])));
  const ok = await loadAgenda(path);
  assert.equal(ok.status, "ok");
  assert.equal(ok.status === "ok" && ok.agenda.events.length, 1);
});
