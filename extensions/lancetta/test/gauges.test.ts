import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import { QuotaGauge, quotaEmptyState, quotaGauges } from "../src/lib/gauges";
import { LancettaUnavailable, loadSnapshot, Problem, Snapshot, SNAPSHOT_PATH, STALE_SECONDS } from "../src/lib/snapshot";
import { agent, DAY, HOUR, NOW, runOut, snapshot, win, withAdvice } from "./fixtures";

/** The tooltip without the reset it opens with, which its own test checks. */
const notes = (g: QuotaGauge) => g.tooltip?.replace(/^Resets [^.]+\.\s?/, "") || undefined;
const pick = <K extends keyof QuotaGauge>(s: Snapshot, key: K, showLeft = false) =>
  quotaGauges(s, NOW, showLeft).map((g) => g[key]);

describe("quotaGauges", () => {
  test("Claude and Codex: one gauge per agent and window, 5-hour first, in the snapshot's order", () => {
    const s = snapshot(
      agent("Claude", { fiveHour: win(42, NOW + 9.5 * HOUR), sevenDay: win(63, NOW + 3 * DAY) }),
      agent("Codex", { fiveHour: win(85, NOW + 2 * HOUR), sevenDay: win(10, NOW + 6 * DAY) }),
    );
    const gauges = quotaGauges(s, NOW, false);
    assert.deepEqual(
      gauges.map((g) => g.id),
      ["Claude.fiveHour", "Claude.sevenDay", "Codex.fiveHour", "Codex.sevenDay"],
    );
    assert.deepEqual(
      gauges.map((g) => g.title),
      ["Claude 5h", "Claude 7d", "Codex 5h", "Codex 7d"],
    );
    assert.deepEqual(
      gauges.map((g) => g.value),
      ["42% used", "63% used", "85% used", "10% used"],
    );
    assert.deepEqual(
      gauges.map((g) => g.fraction),
      [0.42, 0.63, 0.85, 0.1],
    );
    assert.deepEqual(
      gauges.map((g) => g.tone),
      ["low", "mid", "high", "low"],
    );
    // the time today, the weekday otherwise
    assert.deepEqual(
      gauges.map((g) => g.subtitle),
      ["5h · 18:30", "7d · Tue", "5h · 11:00", "7d · Fri"],
    );
    assert.deepEqual(
      gauges.map((g) => [g.isStale, notes(g)]),
      [
        [false, undefined],
        [false, undefined],
        [false, undefined],
        [false, undefined],
      ],
    );
  });

  test("Claude Ultra: the absent 5-hour window is left out", () => {
    const s = snapshot(
      agent("Claude", { plan: "ultra", fiveHour: { usedPercent: null, resetsAt: null, absent: true } }),
      agent("Codex", {}),
    );
    assert.deepEqual(pick(s, "id"), ["Claude.sevenDay", "Codex.fiveHour", "Codex.sevenDay"]);
  });

  test("an unknown percentage has no fraction, never 0, and no colour", () => {
    const [unknown] = quotaGauges(snapshot(agent("Codex", { fiveHour: win(null) })), NOW, false);
    assert.equal(unknown.value, "unknown");
    assert.equal(unknown.fraction, undefined);
    assert.equal(unknown.tone, undefined);
    // the same when the gauges show what is left
    const [left] = quotaGauges(snapshot(agent("Codex", { fiveHour: win(null) })), NOW, true);
    assert.equal(left.fraction, undefined);
  });

  test("used or left, as Lancetta shows it: the fraction follows the value, the colour the use", () => {
    const s = snapshot(agent("Claude", { fiveHour: win(42), sevenDay: win(100, NOW + 2 * DAY) }));
    assert.deepEqual(pick(s, "value", false), ["42% used", "100% used"]);
    assert.deepEqual(pick(s, "fraction", false), [0.42, 1]);
    assert.deepEqual(pick(s, "value", true), ["58% left", "0% left"]);
    assert.deepEqual(pick(s, "fraction", true), [0.58, 0]);
    assert.deepEqual(pick(s, "tone", true), ["low", "high"]);
  });

  test("a fraction past 0 or 1 is held at the end", () => {
    const s = snapshot(agent("Codex", { fiveHour: win(104), sevenDay: win(-5, NOW + DAY) }));
    assert.deepEqual(pick(s, "fraction"), [1, 0]);
  });

  test("a refusal turns the agent's gauges red and names the limit in the tooltip", () => {
    const s = snapshot(
      agent("Claude", { fiveHour: win(12) }),
      agent("Codex", { blocked: true, blockedBucket: "premium", fiveHour: win(0), sevenDay: win(null) }),
    );
    const [claude, , codexFive, codexWeek] = quotaGauges(s, NOW, false);
    assert.equal(claude.tone, "low");
    assert.equal(notes(claude), undefined);
    assert.equal(codexFive.tone, "high");
    assert.equal(codexFive.value, "0% used");
    assert.equal(notes(codexFive), "Refused by the account. The premium limit said no.");
    // red even when the percentage is unknown
    assert.equal(codexWeek.tone, "high");
    assert.equal(codexWeek.fraction, undefined);

    const [generic] = quotaGauges(snapshot(agent("Codex", { blocked: true })), NOW, false);
    assert.equal(notes(generic), "Refused by the account. Ordinary usage is not allowed now.");
  });

  test("a reading older than STALE_SECONDS is stale, with its age in the tooltip", () => {
    const s = snapshot(
      agent("Claude", { observedAt: NOW - STALE_SECONDS - 60 }),
      agent("Codex", { observedAt: NOW - STALE_SECONDS }),
    );
    const gauges = quotaGauges(s, NOW, false);
    assert.deepEqual(
      gauges.map((g) => [g.id, g.isStale, notes(g)]),
      [
        ["Claude.fiveHour", true, "Read 16m ago."],
        ["Claude.sevenDay", true, "Read 16m ago."],
        // exactly a quarter of an hour is not stale yet, as in show-quota
        ["Codex.fiveHour", false, undefined],
        ["Codex.sevenDay", false, undefined],
      ],
    );
    const [both] = quotaGauges(
      snapshot(agent("Codex", { observedAt: NOW - 2 * HOUR - 5 * 60, blocked: true, blockedBucket: "premium" })),
      NOW,
      false,
    );
    assert.equal(notes(both), "Refused by the account. The premium limit said no. Read 2h05m ago.");
  });

  test("Lancetta's forecast joins the tooltip, only between now and the reset and while the reading is current", () => {
    const claude = agent("Claude", { fiveHour: win(40, NOW + 4 * HOUR), sevenDay: win(60, NOW + 3 * DAY) });
    assert.deepEqual(
      quotaGauges(withAdvice(snapshot(claude), runOut("Claude", "sevenDay", NOW + 2 * DAY + 3 * HOUR)), NOW, false).map((g) => notes(g)),
      [undefined, "At this pace runs out Mon 12:00, 21h00m before the reset."],
    );
    assert.deepEqual(
      quotaGauges(withAdvice(snapshot(claude), runOut("Claude", "fiveHour", NOW + 2 * HOUR)), NOW, false).map((g) => notes(g)),
      ["At this pace runs out 11:00, 2h00m before the reset.", undefined],
    );
    // after the reset, already past, or not a run-out advice: no forecast
    for (const item of [
      runOut("Claude", "sevenDay", NOW + 4 * DAY),
      runOut("Claude", "sevenDay", NOW - 60),
      runOut("Claude", "sevenDay", NOW + DAY, "room"),
      runOut("Claude", "sevenDay", null),
    ]) {
      assert.deepEqual(
        quotaGauges(withAdvice(snapshot(claude), item), NOW, false).map((g) => notes(g)),
        [undefined, undefined],
      );
    }
    // a reading hours old: its advice is not about now, only the age remains
    const old = agent("Claude", { observedAt: NOW - 2 * HOUR, sevenDay: win(60, NOW + 3 * DAY) });
    assert.deepEqual(
      quotaGauges(withAdvice(snapshot(old), runOut("Claude", "sevenDay", NOW + DAY)), NOW, false).map((g) => notes(g)),
      ["Read 2h00m ago.", "Read 2h00m ago."],
    );
  });

  test("a 5-hour window past midnight keeps its time; the week gives its weekday from tomorrow", () => {
    const evening = Date.UTC(2026, 11, 5, 22, 0) / 1000; // Sat 22:00
    const s = snapshot(
      agent("Codex", {
        observedAt: evening - 30,
        fiveHour: win(30, evening + 3 * HOUR),
        sevenDay: win(5, evening + 3 * HOUR),
      }),
    );
    assert.deepEqual(
      quotaGauges(s, evening, false).map((g) => g.subtitle),
      ["5h · 01:00", "7d · Sun"],
    );
  });

  test("the tooltip opens with the full reset, which the short subtitle leaves out", () => {
    const s = snapshot(agent("Codex", { fiveHour: win(30, NOW + 3 * HOUR), sevenDay: win(5, NOW + 3 * DAY) }));
    assert.deepEqual(pick(s, "tooltip"), ["Resets 12:00.", "Resets Tue 09:00."]);
  });

  test("a reset already past reads as due; no reset time, the window alone", () => {
    const s = snapshot(agent("Codex", { fiveHour: win(30, NOW - 60), sevenDay: win(5, null) }));
    assert.deepEqual(pick(s, "subtitle"), ["5h · reset due", "7d"]);
  });

  test("an agent with no reading keeps an empty ring that says why", () => {
    const fault: Problem = { code: "L201", title: "Signed out of Claude", message: "", detail: null, state: false };
    const state: Problem = { ...fault, title: "Waiting for approval", state: true };
    const gauges = quotaGauges(
      snapshot(agent("Claude", null, fault), agent("Codex", null, state), agent("Other", null)),
      NOW,
      false,
    );
    assert.deepEqual(
      gauges.map(({ id, value, fraction, tone, tooltip }) => ({ id, value, fraction, tone, tooltip })),
      [
        { id: "Claude", value: "no reading", fraction: undefined, tone: "high", tooltip: "Signed out of Claude" },
        { id: "Codex", value: "no reading", fraction: undefined, tone: undefined, tooltip: "Waiting for approval" },
        {
          id: "Other",
          value: "no reading",
          fraction: undefined,
          tone: undefined,
          tooltip: "Waiting for Lancetta's first reading.",
        },
      ],
    );
  });

  test("no agent watched: no gauges, so the card shows its empty state", () => {
    assert.deepEqual(quotaGauges(snapshot(), NOW, false), []);
    assert.deepEqual(quotaEmptyState(undefined), {
      title: "No Agents Watched",
      subtitle: "Choose Claude or Codex in Lancetta's Settings.",
      fix: null,
    });
  });
});

describe("quotaEmptyState", () => {
  const cases: [LancettaUnavailable["reason"], string, "download" | "troubleshoot"][] = [
    ["missing", "Lancetta Has Not Run on This Mac", "download"],
    ["outdated", "Update Lancetta", "download"],
    ["unreadable", "Could Not Read Lancetta's Usage", "troubleshoot"],
    ["schema", "Update the Extension", "troubleshoot"],
  ];
  for (const [reason, title, fix] of cases) {
    test(`${reason}: "${title}", ${fix} first`, () => {
      const empty = quotaEmptyState(new LancettaUnavailable(reason, "message"));
      assert.equal(empty.title, title);
      assert.equal(empty.fix, fix);
      assert.ok(empty.subtitle.length > 0 && empty.subtitle.length <= 70, empty.subtitle);
    });
  }

  test("any other error reads as unreadable", () => {
    assert.equal(quotaEmptyState(new Error("boom")).title, "Could Not Read Lancetta's Usage");
  });
});

// The real reader on a scratch HOME: `npm test` points HOME at a new temporary folder, so
// SNAPSHOT_PATH is never the live usage.json the running app owns.
describe("loadSnapshot into the card", () => {
  const scratch = homedir() !== userInfo().homedir;
  const write = (text: string) => {
    mkdirSync(dirname(SNAPSHOT_PATH), { recursive: true });
    writeFileSync(SNAPSHOT_PATH, text);
  };
  const failure = async () => {
    try {
      await loadSnapshot();
    } catch (error) {
      return error as Error;
    }
    assert.fail("loadSnapshot read a snapshot");
  };
  after(() => {
    if (scratch) rmSync(join(homedir(), "Library"), { recursive: true, force: true });
  });

  test("runs only on a scratch HOME", () => {
    assert.ok(scratch, `HOME is the real home: run through npm test (${SNAPSHOT_PATH})`);
  });

  test("no usage.json: the missing empty state", { skip: !scratch }, async () => {
    rmSync(SNAPSHOT_PATH, { force: true });
    assert.equal(quotaEmptyState(await failure()).title, "Lancetta Has Not Run on This Mac");
  });

  test("a usage.json that is not JSON: the unreadable empty state", { skip: !scratch }, async () => {
    write("{ not json");
    assert.equal(quotaEmptyState(await failure()).title, "Could Not Read Lancetta's Usage");
  });

  test("another schema: the update-the-extension empty state", { skip: !scratch }, async () => {
    write(JSON.stringify({ schema: 2, app: "9.0", writtenAt: NOW, agents: [] }));
    assert.equal(quotaEmptyState(await failure()).title, "Update the Extension");
  });

  test("the app's own document, Claude on Ultra: three gauges", { skip: !scratch }, async () => {
    // the shape Lancetta 0.72 writes, usageCredits and models included
    write(
      JSON.stringify({
        advice: [],
        agents: [
          {
            agent: "Claude",
            problem: null,
            route: "account",
            reading: {
              blocked: false,
              blockedBucket: null,
              fiveHour: { absent: true, resetsAt: null, usedPercent: null },
              models: [
                { group: "weekly", id: "weekly_scoped|Fable", label: "Fable", resetsAt: NOW + 6 * DAY, usedPercent: 5 },
              ],
              observedAt: NOW - 45,
              plan: "ultra",
              resetCreditsAvailable: null,
              sevenDay: { absent: false, resetsAt: NOW + 6 * DAY, usedPercent: 10 },
              usageCredits: {
                available: false,
                capReached: true,
                currency: "USD",
                limit: 10,
                paying: false,
                used: 10.2,
              },
            },
          },
          {
            agent: "Codex",
            problem: null,
            route: "appServer",
            reading: {
              blocked: false,
              blockedBucket: null,
              fiveHour: { absent: false, resetsAt: NOW + 4.5 * HOUR, usedPercent: 11 },
              models: [],
              observedAt: NOW,
              plan: "plus",
              resetCreditsAvailable: 0,
              sevenDay: { absent: false, resetsAt: NOW + 7 * DAY, usedPercent: 2 },
              usageCredits: null,
            },
          },
        ],
        app: "0.72.0",
        schema: 1,
        writtenAt: NOW,
      }),
    );
    const gauges = quotaGauges(await loadSnapshot(), NOW, false);
    assert.deepEqual(
      gauges.map((g) => [g.title, g.value, g.fraction, g.tone, g.subtitle, g.isStale]),
      [
        ["Claude 7d", "10% used", 0.1, "low", "7d · Fri", false],
        ["Codex 5h", "11% used", 0.11, "low", "5h · 13:30", false],
        ["Codex 7d", "2% used", 0.02, "low", "7d · Sat", false],
      ],
    );
  });
});
