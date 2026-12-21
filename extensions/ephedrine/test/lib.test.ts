import { test } from "node:test";
import assert from "node:assert/strict";
import {
  agentsText,
  clock,
  formatMinutes,
  hasReset,
  headlineText,
  isStay,
  leavingResult,
  leavingText,
  links,
  parseDuration,
  parseStatus,
  plistVersion,
  rowActions,
  since,
  stayResult,
  timeLeft,
  usagePace,
  versionAtLeast,
  waitingFor,
} from "../src/lib.ts";

test("durations people type", () => {
  assert.equal(parseDuration("45"), 45);
  assert.equal(parseDuration("45m"), 45);
  assert.equal(parseDuration("90 min"), 90);
  assert.equal(parseDuration("2 hours"), 120);
  assert.equal(parseDuration("1h30"), 90);
  assert.equal(parseDuration("1h 30m"), 90);
  assert.equal(parseDuration("2d"), 2880);
  assert.equal(parseDuration("30d"), 43200);
  assert.equal(parseDuration("31d"), null);
  assert.equal(parseDuration("0"), null);
  assert.equal(parseDuration(""), null);
  assert.equal(parseDuration("soon"), null);
  assert.equal(parseDuration("1h banana"), null);
  assert.equal(parseDuration("-5"), null);
  assert.equal(parseDuration("1.5h"), null);
});

test("durations read back", () => {
  assert.equal(formatMinutes(45), "45 minutes");
  assert.equal(formatMinutes(60), "1 hour");
  assert.equal(formatMinutes(90), "1 hour 30 minutes");
  assert.equal(formatMinutes(1500), "1 day 1 hour");
});

test("time left", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  assert.equal(timeLeft("2026-12-21T10:42:00Z", now), "42 min left");
  assert.equal(timeLeft("2026-12-21T11:05:00Z", now), "1 hr 5 min left");
  assert.equal(timeLeft("2026-12-21T12:00:00Z", now), "2 hr left");
  assert.equal(timeLeft("2026-12-24T10:00:00Z", now), "3 days left");
  assert.equal(timeLeft("2026-12-21T10:00:30Z", now), "30 s left");
  assert.equal(timeLeft("2026-12-21T09:00:00Z", now), "0 s left");
});

test("links match what Ephedrine accepts", () => {
  assert.equal(links.stayAwake(0), "ephedrine://stay-awake");
  assert.equal(links.stayAwake(30), "ephedrine://stay-awake?minutes=30");
  assert.equal(links.add(60), "ephedrine://stay-awake/add?minutes=60");
  assert.equal(links.away("toggle"), "ephedrine://away/toggle");
  assert.equal(links.keepAwake("off"), "ephedrine://keep-awake/off");
});

const sample = JSON.stringify({
  format: 1, version: "1.3.5", pid: 42, enabled: true, keepingAwake: true, headline: "Awake, Codex is working",
  detail: null, stayAwake: null, away: false, workingSessions: 1, workingAgents: ["Codex"],
  updatedAt: "2026-12-21T10:00:00Z",
});

test("status file", () => {
  assert.equal(parseStatus(sample, () => true)?.headline, "Awake, Codex is working");
  assert.equal(parseStatus(sample, () => false), null); // Ephedrine isn't running any more
  // A list Ephedrine left out reads as empty, so the view needn't ask.
  const bare = parseStatus('{"format":1,"pid":42,"headline":"Idle"}', () => true);
  assert.deepEqual([bare?.workingAgents, bare?.waiting, bare?.usage], [[], [], []]);
  assert.deepEqual(parseStatus(sample, () => true)?.workingAgents, ["Codex"]);
  assert.equal(parseStatus(null, () => true), null);
  assert.equal(parseStatus("{", () => true), null);
  assert.equal(parseStatus(sample.replace('"format":1', '"format":2'), () => true), null);
});

test("versions", () => {
  assert.equal(versionAtLeast("1.3.5", "1.3.5"), true);
  assert.equal(versionAtLeast("1.3.10", "1.3.5"), true);
  assert.equal(versionAtLeast("1.4", "1.3.5"), true);
  assert.equal(versionAtLeast("1.3.4", "1.3.5"), false);
  assert.equal(plistVersion("<key>CFBundleShortVersionString</key>\n\t<string>1.3.5</string>"), "1.3.5");
  assert.equal(plistVersion("<plist/>"), null);
});

// The same cases as Ephedrine's own tests, so the two can't drift apart.
test("usage pacing", () => {
  const now = new Date(1_000_000_000);
  const limit = (percent: number, minutesLeft: number, windowSeconds: number | null = 5 * 3600) => ({
    label: "",
    percent,
    resetsAt: new Date(now.getTime() + minutesLeft * 60_000).toISOString(),
    windowSeconds,
  });
  const week = 7 * 86400;
  const p = usagePace(limit(99, 39), now);
  assert.equal(p?.nowText, "4 hr 21 min into 5 hr");
  assert.ok(Math.abs((p?.elapsed ?? 0) - 261 / 300) < 0.0001);
  assert.equal(usagePace(limit(20, 150), now)?.runsOutAt, null); // on pace
  assert.equal(usagePace(limit(60, 225), now)?.runsOutAt?.getTime(), now.getTime() + 50 * 60_000);
  assert.equal(usagePace(limit(0, 290), now)?.nowText, "10 min into 5 hr");
  assert.equal(usagePace(limit(5, 10, 1800), now)?.nowText, "20 min into 30 min");
  assert.equal(usagePace(limit(50, 299), now)?.runsOutAt, null); // too early to judge a rate
  assert.equal(usagePace(limit(20, 6.5 * 1440, week), now)?.nowText, "Day 1 of 7");
  assert.equal(usagePace(limit(0, 60, week), now)?.nowText, "Day 7 of 7");
  assert.equal(usagePace(limit(5, -1), now), null);
  assert.equal(usagePace(limit(5, 9 * 60), now), null);
  assert.equal(usagePace(limit(5, 60, null), now), null);
  assert.equal(usagePace({ ...limit(5, 60), resetsAt: null }, now), null);
});

test("clock", () => {
  const now = new Date(2026, 11, 21, 13, 0);
  assert.equal(clock(new Date(2026, 11, 21, 15, 35), now).replace(/\u202f/g, " "), "3:35 PM");
  assert.equal(clock(new Date(2026, 11, 27, 12, 32), now).replace(/\u202f/g, " "), "Sun 12:32 PM");
  assert.equal(clock(new Date(2026, 11, 28, 12, 0), now).replace(/\u202f/g, " "), "Dec 28, 12:00 PM"); // not "Mon": that's today
});

test("agents that need you", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  assert.equal(since("2026-12-21T09:59:30Z", now), "just now");
  assert.equal(since("2026-12-21T10:00:30Z", now), "just now"); // clocks a little apart
  assert.equal(since("2026-12-21T09:55:00Z", now), "5 min");
  assert.equal(since("2026-12-21T07:55:00Z", now), "2 hr 5 min");
  assert.equal(since("2026-12-21T09:00:00Z", now), "1 hr");
  assert.equal(waitingFor("question"), "Asked you something");
  assert.equal(waitingFor("permission"), "Wants your permission");
  assert.match(waitingFor("limit"), /press Enter/);
  assert.equal(waitingFor("something new"), "Needs you");
});

const timer = { until: "2026-12-21T11:00:00Z", indefinite: false };
const forever = { until: null, indefinite: true };

test("Return and a double click only do what the row says", () => {
  const first = { none: "stay60", timer: "add30", forever: "endStay" };
  for (const [name, stayAwake] of Object.entries({ none: null, timer, forever })) {
    // Needs You, the headline, Coding agents and Usage only tell you something.
    assert.equal(rowActions("info", stayAwake)[0], "settings");
    assert.equal(rowActions("stay", stayAwake)[0], first[name as keyof typeof first]);
    assert.equal(rowActions("leaving", stayAwake)[0], "away");
    for (const row of ["info", "stay", "leaving"] as const) {
      const all = rowActions(row, stayAwake);
      // Command-Return runs the second one: never one that pauses apps or stops keeping awake.
      assert.ok(!["away", "keepAwake", "endStay"].includes(all[1]), `${name} ${row}`);
      // Everything can still be reached from every row, once.
      assert.deepEqual([...all].sort(), [...new Set(rowActions("stay", stayAwake))].sort());
      assert.ok(all.includes("away"));
      // Ephedrine ignores Add unless a timer is running, and End when nothing is on.
      assert.equal(all.includes("add30") || all.includes("add60"), name === "timer", `${name} ${row}`);
      assert.equal(all.includes("endStay"), name !== "none", `${name} ${row}`);
    }
  }
});

test("messages say what happened, not what was asked", () => {
  const on = { stayAwake: timer, keepingAwake: true, headline: "Awake for 59:59 more" };
  assert.equal(stayResult(on, "Staying awake for 1 hour"), "Staying awake for 1 hour");
  const low = { ...on, keepingAwake: false, headline: "Battery at 18%, letting the Mac sleep" };
  assert.equal(stayResult(low, "Staying awake for 1 hour"), low.headline);
  assert.equal(stayResult({ ...low, stayAwake: null }, "Staying awake for 1 hour"), low.headline);
  assert.match(stayResult({ ...on, stayAwake: null }, "x"), /didn't answer/);
  assert.match(stayResult(null, "x"), /didn't answer/);
  assert.match(leavingResult({ away: true, stayAwake: null }), /sleeps when agents are done/);
  assert.doesNotMatch(leavingResult({ away: true, stayAwake: timer }), /sleeps/);
  assert.match(leavingResult({ away: false, stayAwake: null }), /didn't start/);
  assert.match(leavingResult(null), /didn't start/);
  assert.match(leavingText(null), /sleeps when agents are done/);
  assert.doesNotMatch(leavingText(timer), /sleeps/);
});

test("rows don't contradict the headline", () => {
  const idle = { workingSessions: 0, waiting: [], keepingAwake: false, stayAwake: null };
  const asked = { agent: "Codex", kind: "question" as const, folder: null, since: "2026-12-21T10:00:00Z" };
  assert.equal(agentsText({ ...idle, workingSessions: 2, keepingAwake: true }), "2 working");
  assert.equal(agentsText({ ...idle, workingSessions: 2, keepingAwake: true, waiting: [asked] }), "2 active");
  assert.equal(agentsText(idle), "Idle");
  assert.equal(agentsText({ ...idle, keepingAwake: true, stayAwake: timer }), "Idle");
  assert.equal(agentsText({ ...idle, keepingAwake: true }), null); // seen working in a terminal
  const now = new Date("2026-12-21T10:00:00Z");
  const u = { label: "Session (5h)", percent: 80, resetsAt: "2026-12-21T10:00:00Z", windowSeconds: 18000 };
  assert.equal(hasReset(u, now), true);
  assert.equal(hasReset({ ...u, resetsAt: "2026-12-21T10:00:01Z" }, now), false);
  assert.equal(hasReset({ ...u, resetsAt: null }, now), false);
});

test("a Stay Awake is the one just asked for", () => {
  const asked = new Date("2026-12-21T10:00:00.700Z");
  assert.ok(isStay(timer, 60, asked)); // until 11:00:00, written without the fraction
  assert.ok(!isStay(timer, 30, asked)); // an older, longer one
  assert.ok(!isStay(timer, 90, asked));
  assert.ok(!isStay(timer, 0, asked));
  assert.ok(!isStay(forever, 60, asked));
  assert.ok(isStay(forever, 0, asked));
  assert.ok(!isStay(null, 60, asked) && !isStay(null, 0, asked));
});

test("the headline counts down from the end time", () => {
  const s = { headline: "Awake for 59:59 more", stayAwake: timer };
  assert.equal(headlineText(s, new Date("2026-12-21T10:00:30Z")), "Awake for 59:30 more");
  assert.equal(headlineText(s, new Date("2026-12-21T09:30:00Z")), "Awake for 90:00 more");
  assert.equal(headlineText(s, new Date("2026-12-21T10:59:15Z")), "Awake for 45s more");
  assert.equal(headlineText(s, new Date("2026-12-21T11:00:05Z")), "Awake for 0s more");
  const other = { headline: "Battery at 18%, letting the Mac sleep", stayAwake: timer };
  assert.equal(headlineText(other, new Date("2026-12-21T10:00:30Z")), other.headline);
  assert.equal(headlineText({ ...s, stayAwake: null }, new Date()), s.headline);
});
