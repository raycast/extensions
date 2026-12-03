import { test } from "node:test";
import assert from "node:assert/strict";
import type { SimplifiedJourney } from "sncf-api-wrapper";
import {
  HOUR_OPTIONS,
  apiDatetime,
  departureClock,
  formatDuration,
  formatRelative,
  formatTime,
  mergeCancelled,
  nextOccurrence,
  requestDate,
  statusLabel,
  trainStatus,
  type Train,
} from "./trains.ts";
import { isInvalidKey, isNoSolution, isOutdatedJourney } from "./errors.ts";
import { routeMarkdown, routeSvg } from "./route.ts";
import type { Section } from "./trains.ts";

type SectionSpec = {
  clock?: string;
  realClock?: string;
  realtime?: boolean;
  number?: string;
  day?: string;
  noService?: boolean;
};

function at(clock: string, day = "2026-12-03"): Date {
  return new Date(`${day}T${clock}:00`);
}

function section({ clock = "17:12", realClock, realtime = true, number = "17637", day, noService }: SectionSpec) {
  const base = at(clock, day);
  const real = realClock ? at(realClock, day) : base;
  return {
    baseDepartureTime: base,
    departureTime: real,
    arrivalTime: new Date(real.getTime() + 3600_000),
    train: { number, code: "K6", color: "BF005F" },
    realtime,
    departureDelayMinutes: Math.round((real.getTime() - base.getTime()) / 60000),
    arrivalDelayMinutes: 0,
    stops: [],
    co2Grams: null,
    disruptions: noService ? [{ severity: { effect: "NO_SERVICE" } }] : null,
  };
}

function journey(spec: SectionSpec & { sections?: SectionSpec[] } = {}): SimplifiedJourney {
  const sections = (spec.sections ?? [spec]).map(section);
  return {
    departureTime: sections[0].departureTime,
    arrivalTime: sections.at(-1)!.arrivalTime,
    durationSeconds: 3600,
    sections,
  } as unknown as SimplifiedJourney;
}

function train(spec: SectionSpec, cancelled = false): Train {
  return { journey: journey(spec), cancelled };
}

test("trainStatus: no realtime is Scheduled even without delay", () =>
  assert.equal(trainStatus(train({ realtime: false })).kind, "scheduled"));

test("trainStatus: no realtime is Scheduled even with a delay", () =>
  assert.equal(trainStatus(train({ realtime: false, realClock: "17:20" })).kind, "scheduled"));

test("trainStatus: realtime +8", () =>
  assert.deepEqual(trainStatus(train({ clock: "17:12", realClock: "17:20" })), { kind: "delayed", delayMinutes: 8 }));

test("trainStatus: realtime early is On time", () =>
  assert.deepEqual(trainStatus(train({ clock: "17:12", realClock: "17:10" })), { kind: "onTime", delayMinutes: 0 }));

test("trainStatus: cancelled wins", () =>
  assert.equal(trainStatus(train({ realClock: "17:20" }, true)).kind, "cancelled"));

test("statusLabel", () =>
  assert.deepEqual(
    [
      { kind: "cancelled", delayMinutes: 0 },
      { kind: "delayed", delayMinutes: 8 },
      { kind: "onTime", delayMinutes: 0 },
      { kind: "scheduled", delayMinutes: 0 },
    ].map((s) => statusLabel(s as ReturnType<typeof trainStatus>)),
    ["Cancelled", "+8 min", "On time", "Scheduled"],
  ));

test("formatDuration", () => assert.deepEqual([4980, 3600, 2280].map(formatDuration), ["1h23", "1h00", "38 min"]));

test("formatRelative", () => {
  const now = at("17:04");
  assert.equal(formatRelative(at("17:12"), now), "in 8 min");
  assert.equal(formatRelative(at("18:09"), now), "in 1h05");
  assert.equal(formatRelative(at("07:42", "2026-12-04"), now), "tomorrow 07:42");
  assert.equal(formatRelative(at("17:00"), now), "departed");
  assert.equal(formatRelative(new Date(now.getTime() + 30_000), now), "now");
  assert.equal(formatRelative(at("07:42", "2026-12-05"), now), "Sat, Dec 5 07:42");
});

test("formatTime shows the date only when not today", () => {
  const now = at("09:00");
  assert.equal(formatTime(at("17:12"), now), "17:12");
  assert.equal(formatTime(at("17:12", "2026-12-04"), now), "Fri, Dec 4 17:12");
});

test("requestDate: a past hour means tomorrow", () => {
  const now = new Date("2026-12-03T18:00:00");
  assert.equal(requestDate("07:00", now).toString(), new Date("2026-12-04T07:00:00").toString());
  assert.equal(requestDate("19:00", now).toString(), new Date("2026-12-03T19:00:00").toString());
  assert.equal(requestDate("now", now), now);
});

test("requestDate: the current hour means from now, today", () => {
  const now = new Date("2026-12-03T17:05:00");
  assert.equal(requestDate("17:00", now).toString(), now.toString());
});

test("apiDatetime", () => assert.equal(apiDatetime(new Date("2026-12-03T17:12:00")), "20261203T171200"));

test("HOUR_OPTIONS", () => {
  assert.equal(HOUR_OPTIONS.length, 19);
  assert.equal(HOUR_OPTIONS[0], "05:00");
  assert.equal(HOUR_OPTIONS.at(-1), "23:00");
});

test("departureClock uses the first section of a journey with a transfer", () =>
  assert.equal(
    departureClock(journey({ sections: [{ clock: "17:12" }, { clock: "17:55", number: "5316" }] })),
    "17:12",
  ));

test("departureClock uses the scheduled time of a delayed train", () =>
  assert.equal(departureClock(journey({ clock: "17:12", realClock: "17:20" })), "17:12"));

test("mergeCancelled marks base-only trains reported as NO_SERVICE", () => {
  const realtime = [journey({ clock: "17:12", number: "1" }), journey({ clock: "18:12", number: "3" })];
  const base = [
    journey({ clock: "17:12", number: "1", realtime: false }),
    journey({ clock: "17:42", number: "2", realtime: false, noService: true }),
    journey({ clock: "18:12", number: "3", realtime: false }),
    journey({ clock: "18:42", number: "4", realtime: false }),
  ];
  const merged = mergeCancelled(realtime, base);
  assert.deepEqual(
    merged.map((t) => [departureClock(t.journey), t.cancelled]),
    [
      ["17:12", false],
      ["17:42", true],
      ["18:12", false],
    ],
  );
  assert.equal(merged[0].journey, realtime[0]);
});

test("mergeCancelled does not cancel a train delayed out of the realtime window", () => {
  // realtime is cut by real departure: the 17:12 left at 18:47, after the last train returned
  const realtime = [
    journey({ clock: "17:42", number: "2" }),
    journey({ clock: "18:12", number: "3" }),
    journey({ clock: "18:42", number: "4" }),
  ];
  const base = [
    journey({ clock: "17:12", number: "1", realtime: false }),
    journey({ clock: "17:42", number: "2", realtime: false }),
    journey({ clock: "18:12", number: "3", realtime: false }),
  ];
  assert.ok(mergeCancelled(realtime, base).every((t) => !t.cancelled));
});

test("mergeCancelled: tomorrow's run of a train does not hide today's cancellation", () => {
  const realtime = [journey({ clock: "17:12", number: "1", day: "2026-12-04" })];
  const base = [
    journey({ clock: "17:12", number: "1", realtime: false, noService: true }),
    journey({ clock: "17:12", number: "1", realtime: false, day: "2026-12-04" }),
  ];
  assert.deepEqual(
    mergeCancelled(realtime, base).map((t) => t.cancelled),
    [true, false],
  );
});

test("mergeCancelled keeps a delayed realtime train matched by its scheduled time", () => {
  const merged = mergeCancelled(
    [journey({ clock: "17:12", realClock: "17:20", number: "1" })],
    [journey({ clock: "17:12", number: "1", realtime: false })],
  );
  assert.deepEqual(
    merged.map((t) => t.cancelled),
    [false],
  );
});

test("mergeCancelled: empty realtime means every base train is cancelled", () => {
  const merged = mergeCancelled(
    [],
    [journey({ clock: "17:12", number: "1" }), journey({ clock: "17:42", number: "2" })],
  );
  assert.equal(merged.length, 2);
  assert.ok(merged.every((t) => t.cancelled));
});

test("error predicates", () => {
  assert.ok(isInvalidKey({ status: 401 }));
  assert.ok(isOutdatedJourney({ status: 404, id: "unknown_object" }));
  assert.ok(!isOutdatedJourney({ status: 404 }));
  assert.ok(isNoSolution({ status: 200, id: "no_solution" }));
  assert.ok(!isInvalidKey(new Error("x")));
  assert.ok(!isInvalidKey(undefined));
});

type StopSpec = [name: string, clock: string, realClock?: string];

function sectionWith(stops: StopSpec[], color = "BF005F"): Section {
  return {
    train: { color, number: "17637", code: "K6" },
    stops: stops.map(([name, clock, realClock]) => ({
      name,
      baseDepartureTime: at(clock),
      departureTime: at(realClock ?? clock),
      baseArrivalTime: at(clock),
      arrivalTime: at(realClock ?? clock),
    })),
  } as unknown as Section;
}

const routeNow = at("17:30");

test("routeSvg lists every stop of every section and marks the change", () => {
  const svg = routeSvg(
    [
      sectionWith([
        ["Lyon Part Dieu", "17:12"],
        ["Bourgoin", "17:40"],
      ]),
      sectionWith(
        [
          ["Bourgoin", "17:55"],
          ["Grenoble", "18:35"],
        ],
        "0088CE",
      ),
    ],
    routeNow,
    "dark",
  );
  for (const name of ["Lyon Part Dieu", "Bourgoin", "Grenoble"]) assert.ok(svg.includes(name), name);
  assert.ok(svg.includes("Change"));
  assert.ok(svg.includes("#0088CE"));
});

test("routeSvg uses the line color", () =>
  assert.match(
    routeSvg(
      [
        sectionWith([
          ["A", "17:12"],
          ["B", "17:40"],
        ]),
      ],
      routeNow,
      "dark",
    ),
    /#BF005F/,
  ));

test("routeSvg falls back to grey without a line color", () => {
  const section = { ...sectionWith([["A", "17:12"]]), train: null } as unknown as Section;
  assert.match(routeSvg([section], routeNow, "dark"), /#8E8E93/);
});

test("routeSvg strikes the scheduled time when delayed", () => {
  const svg = routeSvg([sectionWith([["A", "17:12", "17:20"]])], routeNow, "dark");
  assert.ok(svg.includes("17:12"));
  assert.ok(svg.includes("17:20"));
  assert.match(svg, /<line /);
  assert.ok(!svg.includes("text-decoration"));
});

test("routeSvg does not strike an on-time stop", () =>
  assert.doesNotMatch(routeSvg([sectionWith([["A", "17:12"]])], routeNow, "dark"), /<line /));

test("routeSvg puts the train on the last stop already departed", () => {
  const svg = routeSvg(
    [
      sectionWith([
        ["A", "17:12"],
        ["B", "17:25"],
        ["C", "17:40"],
      ]),
    ],
    routeNow,
    "dark",
  );
  const rowOf = (text: string) => svg.slice(0, svg.indexOf(text)).split("<g ").length;
  assert.equal(rowOf("🚆"), rowOf(">B<"));
});

test("routeSvg puts the train on the first stop before departure", () => {
  const svg = routeSvg(
    [
      sectionWith([
        ["A", "17:42"],
        ["B", "17:55"],
      ]),
    ],
    routeNow,
    "dark",
  );
  const rowOf = (text: string) => svg.slice(0, svg.indexOf(text)).split("<g ").length;
  assert.equal(rowOf("🚆"), rowOf(">A<"));
});

test("routeSvg escapes station names", () =>
  assert.match(
    routeSvg([sectionWith([["Gare A & B <Sud> l'Isle", "17:12"]])], routeNow, "dark"),
    /Gare A &amp; B &lt;Sud&gt; l&apos;Isle/,
  ));

test("routeSvg text color follows the appearance", () => {
  const section = sectionWith([["A", "17:12"]]);
  assert.notEqual(routeSvg([section], routeNow, "dark"), routeSvg([section], routeNow, "light"));
});

test("routeMarkdown wraps a base64 svg image", () => {
  const md = routeMarkdown([sectionWith([["A", "17:12"]])], routeNow, "dark");
  assert.match(md, /^!\[Route\]\(data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+\)$/);
  const svg = Buffer.from(md.slice(md.indexOf(",") + 1, -1), "base64").toString();
  assert.ok(svg.startsWith("<svg"));
});

const followed = {
  departure: { name: "Lyon Part Dieu", code: "a" },
  arrival: { name: "Grenoble", code: "b" },
  departureTime: "17:12",
};

// Fake search: returns the given trains whose scheduled departure is at or after `from`
function searchOver(trains: Train[]) {
  const asked: string[] = [];
  const search = async (from: Date) => {
    asked.push(from.toString());
    return trains.filter((t) => t.journey.sections[0].baseDepartureTime >= from);
  };
  return { search, asked };
}

test("nextOccurrence: a delayed train still to leave is today's", async () => {
  const { search } = searchOver([train({ clock: "17:12", realClock: "18:47" })]);
  const o = await nextOccurrence(followed, at("17:30"), search);
  assert.equal(o.day.getDate(), 3);
  assert.equal(trainStatus(o.train!).kind, "delayed");
});

test("nextOccurrence: a train already gone rolls over to tomorrow", async () => {
  const { search } = searchOver([train({ clock: "17:12" }), train({ clock: "17:12", day: "2026-12-04" })]);
  const o = await nextOccurrence(followed, at("17:30"), search);
  assert.equal(o.day.getDate(), 4);
  assert.equal(o.train!.journey.sections[0].baseDepartureTime.getDate(), 4);
});

test("nextOccurrence: today's run missing does not pick tomorrow's run for today", async () => {
  const { search } = searchOver([train({ clock: "17:12", day: "2026-12-04" })]);
  const o = await nextOccurrence(followed, at("17:30"), search);
  assert.equal(o.day.getDate(), 4);
  assert.equal(o.train!.journey.sections[0].baseDepartureTime.getDate(), 4);
});

test("nextOccurrence: a cancelled train today is reported today", async () => {
  const { search } = searchOver([train({ clock: "17:12" }, true)]);
  const o = await nextOccurrence(followed, at("17:30"), search);
  assert.equal(o.day.getDate(), 3);
  assert.equal(o.train!.cancelled, true);
});

test("nextOccurrence: no train at that time today means not running today", async () => {
  const { search } = searchOver([train({ clock: "17:42" })]);
  const o = await nextOccurrence(followed, at("10:00"), search);
  assert.equal(o.day.getDate(), 3);
  assert.equal(o.train, undefined);
});

test("nextOccurrence: more than 2h past its time, today is not looked up", async () => {
  const { search, asked } = searchOver([train({ clock: "17:12", day: "2026-12-04" })]);
  const o = await nextOccurrence(followed, at("23:50"), search);
  assert.deepEqual(asked, [at("17:12", "2026-12-04").toString()]);
  assert.equal(o.day.getDate(), 4);
});
