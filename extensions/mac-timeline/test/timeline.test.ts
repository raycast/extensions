import assert from "node:assert/strict";
import { mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { build } from "plist";
import { isBookmarked, toggle } from "../src/lib/bookmarks";
import {
  buildTimeline,
  eventId,
  eventLabel,
  eventNote,
  filterEvents,
  historiesInRange,
  keywords,
  rangeStart,
  summary,
  versionText,
} from "../src/lib/events";
import { parseInstallHistory } from "../src/lib/installHistory";
import { addVersions, createInstallLogParser } from "../src/lib/installLog";
import { MONTHS } from "../src/lib/localDate";
import { parseBootTime, parseReboots } from "../src/lib/reboots";
import { loadTimeline, readInstallLog, readRestarts } from "../src/lib/sources";

const record = (date: string, displayName: string, extra: Record<string, unknown> = {}) => ({
  date: new Date(date),
  displayName,
  processName: "installer",
  ...extra,
});

const history = (...entries: ReturnType<typeof record>[]) => parseInstallHistory(build(entries as never));

test("links versions of the same package and keeps same-named packages apart", () => {
  const { events } = history(
    record("2026-12-01T10:00:00Z", "Sample", { displayVersion: "4.1", packageIdentifiers: ["com.example.a"] }),
    record("2026-12-02T10:00:00Z", "Sample", { displayVersion: "9.0", packageIdentifiers: ["com.example.b"] }),
    record("2026-12-03T10:00:00Z", "Sample", { displayVersion: "4.2", packageIdentifiers: ["com.example.a"] }),
  );
  const [latest, other, first] = buildTimeline(events);
  assert.equal(versionText(latest), "4.1 → 4.2");
  assert.equal(eventLabel(latest), "Updated");
  assert.equal(other.previous, undefined);
  assert.equal(eventLabel(first), "Installation Recorded");
});

test("handles missing versions, missing names and several package IDs", () => {
  const ids = ["com.example.two", "com.example.one"];
  const { events } = history(
    record("2026-12-01T10:00:00Z", "Suite", { packageIdentifiers: ids }),
    record("2026-12-02T10:00:00Z", "Suite", { packageIdentifiers: [...ids].reverse() }),
    record("2026-12-03T10:00:00Z", "", { packageIdentifiers: ["com.example.unnamed"] }),
  );
  const [unnamed, again] = buildTimeline(events);
  assert.equal(unnamed.title, "com.example.unnamed");
  assert.equal(again.historyKey, undefined);
  assert.deepEqual(again.previous, { date: new Date("2026-12-01T10:00:00Z"), version: undefined });
  assert.equal(eventLabel(again), "Install or Update");
  assert.equal(versionText(again), undefined);
  assert.deepEqual(again.packageIds, ["com.example.one", "com.example.two"]);
  assert.ok(keywords(again).includes("two"));
});

test("recognises macOS updates and security data without matching them by name", () => {
  const { events } = history(
    record("2026-12-01T10:00:00Z", "macOS 27.3", { displayVersion: "27.3" }),
    record("2026-12-02T10:00:00Z", "XProtectPlistConfigData", {
      displayVersion: "1",
      contentType: "config-data",
      packageIdentifiers: ["com.apple.pkg.X.build1"],
    }),
    record("2026-12-03T10:00:00Z", "XProtectPlistConfigData", {
      displayVersion: "2",
      contentType: "config-data",
      packageIdentifiers: ["com.apple.pkg.X.build2"],
    }),
    record("2026-12-04T10:00:00Z", "macOS 27.4", { displayVersion: "27.4" }),
  );
  const [macos, security] = buildTimeline(events);
  assert.equal(macos.category, "system");
  assert.equal(macos.historyKey, undefined);
  assert.equal(versionText(macos), "27.4");
  assert.match(summary(macos), /macOS update: macOS 27\.4 · Source: Install History \(installer\)$/);
  assert.equal(security.category, "security");
  assert.equal(security.previous, undefined);
  assert.equal(eventLabel(security), "Security data installed");
});

test("treats config data as security only when its name says so", () => {
  const config = (name: string) => record("2026-12-01T10:00:00Z", name, { contentType: "config-data" });
  const { events } = history(config("Chinese Word List"), config("XProtectPayloads"), config("MRTConfigData"));
  assert.deepEqual(
    events.map((event) => [event.kind, event.category]),
    [
      ["package", "software"],
      ["security-data", "security"],
      ["security-data", "security"],
    ],
  );
});

test("keeps records with one, several or no package IDs apart", () => {
  const at = (day: number, ids: unknown[] | undefined, version: string) =>
    record(`2026-12-0${day}T10:00:00Z`, "Sample", { displayVersion: version, packageIdentifiers: ids });
  const { events } = history(
    at(1, ["com.example.a"], "1"),
    at(2, ["com.example.a", "com.example.b"], "2"),
    at(3, ["com.example.a", "com.example.b"], "3"),
    at(4, undefined, "4"),
    at(5, ["", "  "], "5"),
    at(6, ["com.example.a", "com.example.a", ""], "6"),
  );
  const built = buildTimeline(events);
  assert.equal(versionText(built[0]), "1 → 6");
  assert.deepEqual(built[0].packageIds, ["com.example.a"]);
  assert.deepEqual(
    built.slice(1, 5).map((event) => event.previous?.version),
    [undefined, undefined, "2", undefined],
  );
  assert.deepEqual(
    built.map((event) => event.historyKey),
    ["com.example.a", undefined, undefined, undefined, undefined, "com.example.a"],
  );
});

const pair = ["com.example.one", "com.example.two"];
const labels = (...entries: ReturnType<typeof record>[]) =>
  buildTimeline(history(...entries).events)
    .map(eventLabel)
    .reverse();
const versioned = (day: number, version: string | undefined, packageIdentifiers = pair, name = "Suite") =>
  record(`2026-12-0${day}T10:00:00Z`, name, {
    packageIdentifiers,
    ...(version && { displayVersion: version }),
  });

test("compares several package IDs only for the same set and name", () => {
  const matched = buildTimeline(
    history(versioned(1, "15.84.8"), versioned(2, "15.85.3", [...pair].reverse().concat(pair[0]))).events,
  );
  assert.equal(eventLabel(matched[0]), "Updated");
  assert.equal(versionText(matched[0]), "15.84.8 → 15.85.3");
  assert.equal(matched[0].historyKey, undefined);
  assert.equal(historiesInRange(matched, "month", new Date("2026-12-03T10:00:00Z")).size, 0);

  const unmatched = [
    versioned(2, "2", [pair[0], "com.example.three"]),
    versioned(2, "2", [...pair, "com.example.three"]),
    versioned(2, "2", [pair[0]]),
    versioned(2, "2", [pair.join(","), "com.example.three"]),
    versioned(2, "2", pair, "Other"),
    versioned(2, "2", pair, "suite"),
    versioned(2, "2", pair, "Suite 3"),
  ];
  for (const entry of unmatched) {
    assert.deepEqual(labels(versioned(1, "1"), entry), ["Installation Recorded", "Installation Recorded"]);
  }
  // A missing name is shown as the first ID, which must not count as a name.
  for (const second of [versioned(2, "2", pair, ""), versioned(2, "2", pair, pair[0])]) {
    assert.deepEqual(labels(versioned(1, "1", pair, ""), second), ["Installation Recorded", "Installation Recorded"]);
  }
});

test("ignores only the exact trailing version of a software name", () => {
  const tool = (day: number, version: string) => versioned(day, version, pair, `Tools for Xcode ${version}`);
  const [latest] = buildTimeline(history(tool(1, "27.2"), tool(2, "27.3")).events);
  assert.equal(latest.title, "Tools for Xcode");
  assert.ok(keywords(latest).includes("27.3"));
  assert.match(summary(latest), /Updated: Tools for Xcode 27\.2 → 27\.3 · Source/);
  // The bookmark ID still comes from the recorded name.
  const recorded = ["2026-12-02T10:00:00.000Z", "Tools for Xcode 27.3", "27.3", pair.join(","), "installer"];
  assert.equal(latest.id, eventId(...recorded));
  for (const name of ["Tool2", "Tool 2 Beta", "Tool 1.2"]) {
    assert.equal(history(versioned(1, "2", pair, name)).events[0].title, name);
  }
});

test("labels software by what the recorded versions prove", () => {
  const cases: [string | undefined, string | undefined, string][] = [
    ["1.9", "1.10", "Updated"],
    ["1.10", "1.9", "Downgraded"],
    ["1.2", "1.2.1", "Updated"],
    ["2", "1.9.9", "Downgraded"],
    ["1.2", "1.2.0", "Version Changed"],
    ["1.0b1", "1.0", "Version Changed"],
    ["1.55.2", "1.55.2", "Same Version"],
    [undefined, "2", "Install or Update"],
    ["1", undefined, "Install or Update"],
    [undefined, undefined, "Install or Update"],
  ];
  for (const ids of [pair, [pair[0]]]) {
    for (const [first, second, label] of cases) {
      const [latest] = buildTimeline(history(versioned(1, first, ids), versioned(2, second, ids)).events);
      assert.equal(eventLabel(latest), label, `${first} → ${second}`);
      const what = second ? `Suite ${versionText(latest)}` : "Suite";
      assert.equal(summary(latest).split(" · ")[1], `${label}: ${what}`);
      for (const word of label.split(" ")) assert.ok(keywords(latest).includes(word));
    }
  }
});

test("tells a missing version from a missing earlier record", () => {
  const note = (...entries: ReturnType<typeof record>[]) => eventNote(buildTimeline(history(...entries).events)[0]);
  assert.match(note(versioned(1, "1")), /^No earlier record to compare with(?!.*has no version)/);
  assert.match(note(versioned(1, undefined)), /^No earlier record.*This record has no version\./);
  assert.match(note(versioned(1, "1"), versioned(2, undefined)), /this one has no version/);
  assert.match(note(versioned(1, undefined), versioned(2, "2")), /no single version for that time/);
  assert.match(note(versioned(1, undefined), versioned(2, undefined)), /neither time has a version/);
  assert.match(note(versioned(1, "a"), versioned(2, "b")), /newer is unclear/);
});

test("never takes a record of the same moment as predecessor", () => {
  const at = (date: string, version: string) =>
    record(date, "Sample", { displayVersion: version, packageIdentifiers: ["com.example.a"] });
  const together = [at("2026-12-02T10:00:00Z", "2"), at("2026-12-02T10:00:00Z", "3")];
  for (const event of buildTimeline(history(...together).events)) {
    assert.equal(event.previous, undefined);
  }
  const built = buildTimeline(history(at("2026-12-01T10:00:00Z", "1"), ...together).events);
  assert.deepEqual(
    built.slice(0, 2).map((event) => event.previous?.version),
    ["1", "1"],
  );
});

test("compares with an earlier moment only if its records agree on the version", () => {
  const at = (day: number, version: string | undefined, processName = "installer") =>
    record(`2026-12-0${day}T10:00:00Z`, "Sample", {
      processName,
      packageIdentifiers: ["com.example.a"],
      ...(version && { displayVersion: version }),
    });
  const cases = [
    { first: "2", second: "3", text: "4" },
    { first: undefined, second: "3", text: "4" },
    { first: "3", second: "3", text: "3 → 4" },
    { first: undefined, second: undefined, text: "4" },
  ];
  for (const { first, second, text } of cases) {
    const entries = [at(1, "1"), at(2, first), at(2, second, "softwareupdated"), at(3, "4")];
    for (const input of [entries, [...entries].reverse()]) {
      const [later, ...together] = buildTimeline(history(...input).events).slice(0, 3);
      assert.deepEqual(later.previous, { date: entries[1].date, version: first === second ? first : undefined });
      assert.equal(versionText(later), text);
      // Both records of that moment still compare with the one before them.
      assert.deepEqual(
        together.map((event) => event.previous?.version),
        ["1", "1"],
      );
    }
  }
});

test("history holds only the records of the package within the range", () => {
  const at = (day: number, id: string) =>
    record(new Date(2026, 11, day, 12).toISOString(), "Sample", {
      displayVersion: String(day),
      packageIdentifiers: [id],
    });
  const { events } = history(at(1, "com.example.a"), at(22, "com.example.a"), at(27, "com.example.a"), at(27, "b"));
  const built = buildTimeline(events);
  const now = new Date(2026, 11, 27, 16, 0);
  const days = (range: "today" | "week" | "month") =>
    historiesInRange(built, range, now)
      .get("com.example.a")
      ?.map((event) => event.date.getDate());
  assert.deepEqual(days("today"), [27]);
  assert.deepEqual(days("week"), [27, 22]);
  assert.deepEqual(days("month"), [27, 22, 1]);
  // The comparison may still reach back further than the range.
  assert.equal(versionText(historiesInRange(built, "week", now).get("com.example.a")![1]), "1 → 22");
});

test("counts invalid entries, merges identical ones and keeps IDs stable", () => {
  const entry = record("2026-12-01T10:00:00Z", "Sample");
  const parsed = history(entry, entry, { displayName: "No date" } as never);
  assert.equal(parsed.skipped, 1);
  assert.equal(buildTimeline(parsed.events).length, 1);
  assert.equal(parsed.events[0].id, history(entry).events[0].id);
  assert.throws(() => parseInstallHistory(build({ not: "a list" })));
});

test("reads restarts with year and skips what it cannot date", () => {
  const { events, skipped } = parseReboots(
    [
      "reboot time                                Fri Jan  1 2027 00:05",
      "shutdown time                              Thu Dec 31 2026 23:59",
      "reboot time                                Thu Dec 31 2026 08:12",
      "reboot time                                Wed Dec 23 19:19",
      "",
      "wtmp begins Wed Dec  9 21:12:54 CET 2026",
    ].join("\n"),
  );
  assert.equal(skipped, 1);
  assert.deepEqual(
    buildTimeline(events).map((event) => [event.date.getFullYear(), event.date.getDate(), event.date.getHours()]),
    [
      [2027, 1, 0],
      [2026, 31, 8],
    ],
  );
});

test("skips restart times that do not exist or occur twice, and keeps the others", (t) => {
  const zone = process.env.TZ;
  process.env.TZ = "Europe/Berlin";
  t.after(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });
  const parse = (...times: string[]) => parseReboots(times.map((time) => `reboot time  ${time}`).join("\n"));

  const invalid = parse(
    "Tue Feb 31 2026 10:00", // no such day
    "Sun Feb 29 2026 10:00", // not a leap year
    "Sun Mar 29 2026 02:15", // clock jumps from 02:00 to 03:00
    "Sun Oct 25 2026 02:15", // 02:15 happens twice
    "Sun Oct 25 2026 24:00",
    "Sun Oct 25 2026 12:60",
  );
  assert.deepEqual([invalid.events.length, invalid.skipped], [0, 6]);

  const valid = parse(
    "Sun Mar 29 2026 01:59",
    "Sun Mar 29 2026 03:00",
    "Sun Oct 25 2026 01:59",
    "Sun Oct 25 2026 03:00",
    "Tue Feb 29 2028 10:00",
    "Thu Dec 31 2026 23:59",
    "Fri Jan  1 2027 00:00",
  );
  assert.equal(valid.skipped, 0);
  assert.deepEqual(
    valid.events.map((event) => event.date.toISOString()),
    [
      "2026-03-29T00:59:00.000Z",
      "2026-03-29T01:00:00.000Z",
      "2026-10-24T23:59:00.000Z",
      "2026-10-25T02:00:00.000Z",
      "2028-02-29T09:00:00.000Z",
      "2026-12-31T22:59:00.000Z",
      "2026-12-31T23:00:00.000Z",
    ],
  );
});

const bootOutput = (date: Date) =>
  `{ sec = ${Math.floor(date.getTime() / 1000)}, usec = 903594 } Wed Dec 23 19:19:03 2026\n`;
/** As `last` writes it, in the current zone. */
const lastLine = (date: Date) =>
  `reboot time  Tue ${MONTHS[date.getMonth()]} ${String(date.getDate()).padStart(2)} ${date.getFullYear()} ${date.toTimeString().slice(0, 5)}`;
const STARTED = new Date(2026, 11, 1, 9, 5, 43);

test("reads the boot time as a restart with the ID of the restart log", () => {
  const boot = parseBootTime(bootOutput(STARTED))!;
  assert.deepEqual(
    [boot.date, boot.kind, boot.category, boot.title, boot.source],
    [new Date(2026, 11, 1, 9, 5), "restart", "system", "Restart", "Boot Time"],
  );
  const [logged] = parseReboots(lastLine(STARTED)).events;
  assert.equal(boot.id, logged.id);
  // Stored bookmarks depend on this form.
  assert.equal(logged.id, eventId("restart", "2026-12-1 09:05"));
  assert.match(eventNote(boot), /^macOS reports when the Mac last started/);
  for (const text of ["", "unknown oid 'kern.boottime'", "{ usec = 903594 }"]) {
    assert.equal(parseBootTime(text), undefined);
  }
});

test("a bookmark on a restart carries over between boot time and restart log", () => {
  const boot = parseBootTime(bootOutput(STARTED))!;
  const logged = (minutes: number) => parseReboots(lastLine(new Date(STARTED.getTime() + minutes * 60_000))).events[0];
  for (const minutes of [-1, 0, 1]) {
    for (const [set, other] of [
      [boot, logged(minutes)],
      [logged(minutes), boot],
    ]) {
      const groups = toggle([], set);
      assert.ok(isBookmarked(other, groups));
      assert.deepEqual(toggle(groups, other), []);
    }
  }
  assert.ok(!isBookmarked(logged(2), toggle([], boot)));
});

test("shows the last start with a note if the restart log lists nothing", async () => {
  let reads = 0;
  const load = (last: string, bootTime: () => Promise<string>) =>
    loadTimeline({
      "Install History": async () => history(record("2026-12-01T10:00:00Z", "Sample", { displayVersion: "1" })),
      "Restart Log": () =>
        readRestarts(
          async () => last,
          () => {
            reads++;
            return bootTime();
          },
        ),
    });
  const restarts = ({ events }: Awaited<ReturnType<typeof load>>) =>
    events.filter((event) => event.kind === "restart").map((event) => event.source);
  const empty = "\nwtmp begins Wed Dec 23 19:19:03 CET 2026\n";

  const booted = await load(empty, async () => bootOutput(STARTED));
  assert.deepEqual(restarts(booted), ["Boot Time"]);
  assert.deepEqual(
    booted.problems.map((problem) => [problem.source, problem.note]),
    [["Restart Log", "system"]],
  );
  assert.doesNotMatch(booted.problems[0].message, /\//);

  const failing = async (): Promise<string> => {
    throw new Error("sysctl failed");
  };
  for (const bootTime of [failing, async () => "not a time"]) {
    const { problems, events } = await load(empty, bootTime);
    assert.equal(events.length, 1);
    assert.deepEqual(
      problems.map((problem) => [problem.message, problem.note]),
      [["The source was read but contains no entries.", undefined]],
    );
  }

  reads = 0;
  const listed = await load(lastLine(STARTED), async () => bootOutput(STARTED));
  assert.deepEqual([restarts(listed), listed.problems], [["Restart Log"], []]);
  // Unreadable lines mean the log can be read.
  assert.deepEqual(restarts(await load("reboot time  unclear", async () => bootOutput(STARTED))), []);
  assert.equal(reads, 0);
});

test("ranges are calendar days and apply to bookmarks too", () => {
  const now = new Date(2026, 11, 27, 16, 0);
  assert.deepEqual(rangeStart("yesterday", now), new Date(2026, 11, 26));
  const { events } = parseReboots(
    [
      "reboot time                                Sat Dec 26 2026 00:00",
      "reboot time                                Fri Dec 25 2026 23:59",
    ].join("\n"),
  );
  const options = { now, bookmarks: [[events[1].id]] };
  assert.deepEqual(filterEvents(events, { ...options, range: "yesterday", filter: "all" }), [events[0]]);
  assert.deepEqual(filterEvents(events, { ...options, range: "yesterday", filter: "bookmarked" }), []);
  assert.deepEqual(filterEvents(events, { ...options, range: "week", filter: "bookmarked" }), [events[1]]);
  assert.deepEqual(filterEvents(events, { ...options, range: "month", filter: "software" }), []);
});

test("a failing or empty source is reported without hiding the other", async () => {
  const { events, problems } = await loadTimeline({
    "Install History": async () => {
      throw new Error("permission denied");
    },
    "Restart Log": async () => parseReboots("reboot time  Sat Dec 26 2026 00:00"),
  });
  assert.equal(events.length, 1);
  assert.match(problems[0].message, /Could not be read: permission denied/);

  const empty = await loadTimeline({
    "Install History": async () => history(),
    "Restart Log": async () => parseReboots(""),
  });
  assert.equal(empty.problems.length, 2);
  assert.match(empty.problems[0].message, /contains no entries/);
});

const logLine = (time: string, message: string, service = "installd[10]") => `${time} HOST ${service}: ${message}`;
const logPackage = (id: string, version: string, file = "a.pkg") =>
  `\t"PKLeopardPackage <id=${id}, version=${version}, url=file:///tmp/${file}#${id}.pkg>"`;
const logBlock = (time: string, packages: string[], service = "installd[10]") => [
  logLine(time, "PackageKit: ----- Begin install -----", service),
  logLine(time, "PackageKit: packages=(", service),
  ...packages,
  "\t)",
  logLine(time, 'Installed "Sample" ()', service),
];
const blocksOf = (lines: string[]) => {
  const parser = createInstallLogParser();
  lines.forEach(parser.addLine);
  return parser.blocks;
};
const LOGGED = "2026-12-01 11:00:00+01";
const blockOf = (...packages: [version: string, file?: string][]) =>
  blocksOf(
    logBlock(
      LOGGED,
      packages.map(([version, file], index) => logPackage(`com.example.p${index}`, version, file)),
    ),
  )[0];
const unversioned = (ids = ["com.example.a"], date = "2026-12-01T10:00:00Z") =>
  history(record(date, "Sample", { packageIdentifiers: ids })).events;

test("takes the version from the packages, or from the file name when they have none", () => {
  const version = (...packages: [string, string?][]) => {
    const block = blockOf(...packages);
    return [block.version, block.versionSource];
  };
  assert.deepEqual(version(["1.2"]), ["1.2", "package"]);
  assert.deepEqual(version(["1.2"], ["1.2"]), ["1.2", "package"]);
  assert.deepEqual(version(["0", "Parallels+Desktop+26+26.5.0_Install.pkg"]), ["26.5.0", "file"]);
  assert.deepEqual(version(["", "Example%20Tool%20(v3.1).pkg"], ["0.0", "Example-3.1.pkg"]), ["3.1", "file"]);
  const none = [undefined, undefined];
  assert.deepEqual(version(["0", "Excel_16.1.2_to_16.1.3_BinaryDelta.pkg"]), none);
  assert.deepEqual(version(["0.0", "Example 26.pkg"]), none);
  assert.deepEqual(version(["1"], ["2"]), none);
  assert.deepEqual(version(["1", "Example_2.0.pkg"], ["0", "Example_2.0.pkg"]), none);
});

test("keeps the blocks of two services apart and reads any offset", () => {
  const first = logBlock(LOGGED, [logPackage("com.example.a", "1")]);
  const second = logBlock("2026-12-01 02:00:00-08", [logPackage("com.example.b", "2")], "system_installd[11]");
  const blocks = blocksOf([...first.slice(0, 3), ...second, "noise", ...first.slice(3)]);
  assert.deepEqual(
    blocks.map((block) => [block.packageIds, block.version, block.date.toISOString()]),
    [
      [["com.example.b"], "2", "2026-12-01T10:00:00.000Z"],
      [["com.example.a"], "1", "2026-12-01T10:00:00.000Z"],
    ],
  );
  for (const time of ["2026-12-01 15:30:00+0530", "2026-12-01 15:30:00+05:30"]) {
    const [block] = blocksOf(logBlock(time, [logPackage("com.example.a", "1")]));
    assert.equal(block.date.toISOString(), "2026-12-01T10:00:00.000Z");
  }
});

test("fills a version only from an installation of the same packages at the same time", () => {
  const ids = ["com.example.a", "com.example.b"];
  const block = (time: string, version: string, packages = ids) =>
    blocksOf(
      logBlock(
        time,
        packages.map((id) => logPackage(id, version)),
      ),
    );
  const events = unversioned(ids);
  const [filled] = addVersions(events, block("2026-12-01 11:00:02+01", "3"));
  assert.deepEqual([filled.version, filled.versionSource], ["3", "package"]);
  for (const key of ["id", "title", "historyKey", "compareKey"] as const) assert.equal(filled[key], events[0][key]);
  assert.match(eventNote(filled), /the app itself may show a different one/);

  const unfilled = [
    block("2026-12-01 11:00:03+01", "3"),
    block(LOGGED, "3", [ids[0]]),
    block(LOGGED, "3", [...ids, "com.example.c"]),
    [...block(LOGGED, "3"), ...block("2026-12-01 11:00:01+01", "4")],
    [...block(LOGGED, "3"), ...block(LOGGED, "0")],
  ];
  for (const blocks of unfilled) assert.equal(addVersions(events, blocks)[0].version, undefined);

  const recorded = history(record("2026-12-01T10:00:00Z", "Sample", { displayVersion: "1", packageIdentifiers: ids }));
  const [kept] = addVersions(recorded.events, block(LOGGED, "3"));
  assert.deepEqual([kept.version, kept.versionSource], ["1", "history"]);
  assert.doesNotMatch(eventNote(kept), /different one/);
});

test("reads recent logs oldest first and reports a broken one without dropping anything", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "timeline-"));
  t.after(() => rm(directory, { recursive: true }));
  const now = Date.parse("2026-12-27T12:00:00Z");
  const write = async (name: string, content: string | Buffer, age: number) => {
    const path = join(directory, name);
    await writeFile(path, content);
    const modified = new Date(now - age * 24 * 60 * 60 * 1000);
    await utimes(path, modified, modified);
  };
  const lines = logBlock(LOGGED, [logPackage("com.example.a", "5")]);
  await write("install.log", lines.slice(3).join("\n"), 0);
  await write("install.log.2026-12-02.gz", gzipSync(lines.slice(0, 3).join("\n") + "\n"), 25);
  await write("install.log.2026-12-03.gz", "not compressed", 20);
  await write("install.log.2026-09-01.gz", "too old to be opened", 90);

  const { events, problems } = await loadTimeline(
    {
      "Install History": async () => ({ events: unversioned(), skipped: 0 }),
      "Restart Log": async () => parseReboots("reboot time  Sat Dec 26 2026 00:00"),
    },
    (onLine) => readInstallLog(onLine, directory, now),
  );
  assert.equal(events.length, 2);
  assert.equal(events.find((event) => event.kind === "package")?.version, "5");
  assert.deepEqual(
    problems.map((problem) => problem.source),
    ["Install Log"],
  );
  assert.match(problems[0].message, /2026-12-03\.gz/);
  assert.doesNotMatch(problems[0].message, /2026-09-01/);
});

test("leaves the events when the log cannot be read at all, and reads it only if needed", async () => {
  const load = (events: ReturnType<typeof unversioned>) =>
    loadTimeline(
      {
        "Install History": async () => ({ events, skipped: 0 }),
        "Restart Log": async () => parseReboots("reboot time  Sat Dec 26 2026 00:00"),
      },
      async () => {
        throw new Error("permission denied");
      },
    );
  const failed = await load(unversioned());
  assert.equal(failed.events.length, 2);
  assert.match(failed.problems[0].message, /permission denied/);
  const complete = history(record("2026-12-01T10:00:00Z", "Sample", { displayVersion: "1" }));
  assert.deepEqual((await load(complete.events)).problems, []);
});

test("orders builds of the same version by their numeric suffix", () => {
  const label = (first: string, second: string) =>
    eventLabel(buildTimeline(history(versioned(1, first), versioned(2, second)).events)[0]);
  assert.equal(label("6.3.3-1016", "6.3.3-1199"), "Updated");
  assert.equal(label("6.3.3-1199", "6.3.3-1016"), "Downgraded");
  assert.equal(label("6.3.3-1016", "6.3.4-1199"), "Version Changed");
  assert.equal(label("6.3.3-1016", "6.3.3-rc1"), "Version Changed");
  assert.equal(label("6.3.3", "6.3.3-1199"), "Version Changed");
});
