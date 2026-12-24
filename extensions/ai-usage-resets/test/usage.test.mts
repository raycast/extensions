import test from "node:test";
import assert from "node:assert/strict";
import { parseCodex } from "../src/codex.mts";
import { parseClaude, parseReset } from "../src/claude.mts";
import {
  active,
  creditFor,
  day,
  hour,
  makeZone,
  parseDeadline,
  reconcile,
  remaining,
  shouldRefresh,
  type Options,
  type Snapshot,
  type State,
} from "../src/model.mts";
import { refreshSources } from "../src/reader.mts";
import { layout, type Block } from "../src/layout.mts";

// Synthetic provider responses. No live accounts or CLI calls during npm test.
const now = Date.UTC(2032, 4, 3, 1);
const after = (hours: number) => now + hours * hour;
const w = (minutes: number, used: number, hours: number) => ({
  windowDurationMins: minutes,
  usedPercent: used,
  resetsAt: after(hours) / 1000,
});
const five = w(300, 42, 3),
  week = w(10080, 8, 102);
const date = (hours: number) => new Date(after(hours)).toISOString();
const reset = (hours: number) => ({
  resetType: "codexRateLimits",
  status: "available",
  expiresAt: after(hours) / 1000,
});
const available = { availableCount: 1, credits: [reset(12)] };
const makeCodex = (credit: unknown = available, plus = true) =>
  parseCodex(
    {
      rateLimitsByLimitId: {
        codex: {
          planType: plus ? "plus" : "pro",
          primary: plus ? five : week,
          secondary: plus ? week : null,
        },
      },
      rateLimitResetCredits: credit as typeof available,
    },
    now,
  )!;
const claude: Snapshot = {
  at: now,
  readings: {
    short: { used: 10, end: after(2), at: now },
    weekly: { used: 20, end: after(84), at: now },
    fable: { used: 0, end: after(84), at: now },
  },
};
const state = (credits: unknown = available, plus = true): State => ({
  claude: reconcile(undefined, claude, now),
  codex: reconcile(undefined, makeCodex(credits, plus), now),
});
const keys = (rows: Block[]) =>
  rows.flatMap((b) => (b.type === "meter" ? [b.item.key, ...(b.pair ? [b.pair.key] : [])] : []));
const oneDay = { claudeExpiry: date(24) };
test("5-hour Plus and weekly are selected by duration in either order", () => {
  for (const [primary, secondary] of [
    [five, week],
    [week, five],
  ]) {
    const snap = parseCodex({ rateLimits: { primary, secondary } }, now)!;
    assert.equal(snap.readings.gptShort?.used, 42);
    assert.equal(snap.readings.gpt?.end, after(102));
  }
  assert.equal(makeCodex().plan, "Plus");
  assert.equal(makeCodex(null, false).readings.gptShort, undefined);
  assert.deepEqual(Object.keys(parseCodex({ rateLimits: { secondary: five } }, now)!.readings), ["gptShort"]);
});
test("new plans drop obsolete windows and invalid data cannot become zero", () => {
  const s = state();
  s.codex = reconcile(s.codex, makeCodex(null, false), now + 1);
  assert.deepEqual(
    active({}, s, "codex", now + 1).map((r) => r.key),
    ["gpt"],
  );
  assert.equal(parseCodex({ rateLimits: { primary: w(60, 10, 1) } }, now), undefined);
  assert.equal(parseCodex({ rateLimits: { primary: w(300, 120, 1) } }, now), undefined);
  assert.equal(parseCodex({ rateLimits: { primary: w(300, 1, -2) } }, now), undefined);
  assert.equal(parseCodex({ rateLimits: { limitId: "other", primary: week } }, now), undefined);
  assert.equal(parseCodex({ rateLimits: { primary: w(300, 0, 2) } }, now)?.readings.gptShort?.used, 0);
});
test("zero full reset credits override personal dates and remove the whole expiry panel", () => {
  const s = state({ availableCount: 0, credits: [reset(1)] });
  const p = { codexExpiry: date(1) };
  assert.equal(creditFor("codex", p, s.codex, now).status, "none");
  assert.equal(layout(p, s, now).length, 2);
  assert.equal(
    layout(p, s, now)
      .flat()
      .some((b) => b.type === "credit"),
    false,
  );
  assert.equal(keys(layout(p, s, now).flat()).length, 5);
});
test("unknown, stale, and failed checks never assert zero or availability", () => {
  for (const s of [undefined, state(null).codex, reconcile(state().codex, undefined, now)]) {
    assert.equal(creditFor("codex", { codexExpiry: date(1) }, s, now).status, "unknown");
  }
  assert.equal(creditFor("codex", {}, state().codex, now + hour).status, "unknown");
  const s = state();
  s.codex = reconcile(s.codex, undefined, now + 30000);
  assert.ok(active({}, s, "codex", now + 30000).every((m) => m.stale));
  assert.equal(active({}, s, "codex", after(4)).length, 1);
  assert.equal(active({}, s, "codex", after(168)).length, 0);
});
test("known count without a date displays availability without fabricating expiry", () => {
  const result = creditFor("codex", {}, state({ availableCount: 2, credits: null }).codex, now);
  assert.equal(result.status, "active");
  assert.equal(result.end, undefined);
  assert.equal(result.count, 2);
});
test("earliest available future credit wins, redeemed and unrelated entries are ignored", () => {
  const s = state({
    availableCount: 2,
    credits: [
      reset(-1),
      { ...reset(1), status: "redeemed" },
      { ...reset(2), resetType: "other" },
      reset(50),
      reset(10),
    ],
  });
  assert.equal(creditFor("codex", {}, s.codex, now).end, after(10));
  assert.equal(creditFor("codex", { codexExpiry: date(9) }, s.codex, now).end, after(10));
  assert.equal(
    creditFor("codex", { codexExpiry: new Date(after(10) - 12000).toISOString() }, s.codex, now).end,
    after(10) - 12000,
  );
  assert.equal(creditFor("codex", { codexFull: false }, s.codex, now).status, "hidden");
});
test("manual Claude timer can be cleared, expired, or disabled independently", () => {
  assert.equal(creditFor("claude", {}, undefined, now).status, "hidden");
  assert.equal(creditFor("claude", oneDay, undefined, now).status, "saved");
  assert.equal(creditFor("claude", oneDay, undefined, now + day).status, "expired");
  assert.equal(creditFor("claude", { ...oneDay, claudeFull: false }, undefined, now).status, "hidden");
  assert.equal(creditFor("claude", { claudeExpiry: "bad" }, undefined, now).status, "invalid");
});
test("single subscription, Fable visibility, and all-off mode", () => {
  assert.deepEqual(keys(layout({ codex: false }, state(), now).flat()), ["short", "weekly", "fable"]);
  assert.deepEqual(keys(layout({ claude: false }, state(), now).flat()), ["gptShort", "gpt"]);
  assert.deepEqual(keys(layout({ fable: false }, state(), now).flat()), ["short", "weekly", "gptShort", "gpt"]);
  assert.deepEqual(layout({ claude: false, codex: false }, state(), now), []);
  const single = state();
  delete single.claude;
  assert.deepEqual(keys(layout({}, single, now).flat()), ["gptShort", "gpt"]);
});
test("all toggle combinations keep live meters once and at most 3 × 3 rows", () => {
  const fields = ["claude", "short", "weekly", "fable", "claudeFull", "codex", "gptShort", "gpt", "codexFull"];
  for (const split of [true, false]) {
    const s = state();
    s.claude!.snapshot = structuredClone(claude);
    if (split) s.claude!.snapshot!.readings.fable!.end += hour;
    for (let mask = 0; mask < 512; mask++) {
      const p: Options = {
        ...oneDay,
        ...Object.fromEntries(fields.map((k, i) => [k, Boolean(mask & (1 << i))])),
      };
      const groups = layout(p, s, now),
        flat = groups.flat();
      assert.ok(groups.length <= 3 && flat.length <= 9);
      assert.ok(groups.slice(0, -1).every((g) => g.length === 3));
      assert.equal(new Set(flat.map((r) => r.id)).size, flat.length);
      const expected = ["short", "weekly", "fable", "gptShort", "gpt"].filter(
        (k, i) => p[i < 3 ? "claude" : "codex"] && p[k as keyof Options],
      );
      assert.deepEqual(keys(flat), expected);
      assert.equal(
        flat.filter((b) => b.type === "credit").length,
        Number(p.claude && p.claudeFull) + Number(p.codex && p.codexFull),
      );
    }
  }
});
test("turning off a provider makes no requests to it and drops cached readings", async () => {
  const calls: string[] = [];
  const run = (p: Options) =>
    refreshSources(p, "", state(), true, async (k) => {
      calls.push(k);
      return state()[k]!;
    });
  const s = await run({ claude: false });
  assert.deepEqual(calls, ["codex"]);
  assert.equal(s.claude, undefined);
  await run({ codex: false });
  assert.deepEqual(calls, ["codex", "claude"]);
  await run({ claude: false, codex: false });
  assert.equal(calls.length, 2);
  assert.equal(shouldRefresh(s.codex, now + 1000), false);
  assert.equal(shouldRefresh(s.codex, now + 180000), true);
});
test("Claude cached updates, Fable zero, midnight and year rollovers", () => {
  const data = parseClaude(
    [
      "Current session",
      "2% used",
      "Resets 11am (Asia/Shanghai)",
      "Current week (all models)",
      "8% used",
      "Resets May 6 at 10am (Asia/Shanghai)",
      "9% used",
      "Resets May 6 at 10am (Asia/Shanghai)",
      "Current week (Fable)",
      "0% used",
      "Resets May 6 at 10am (Asia/Shanghai)",
    ].join("\n"),
    now,
  );
  assert.equal(data.short?.end, after(2));
  assert.equal(data.weekly?.used, 9);
  assert.equal(data.fable?.used, 0);
  assert.equal(
    parseReset("Resets 12:15am (Asia/Shanghai)", Date.parse("2030-12-31T23:00:00+08:00"), true),
    Date.parse("2031-01-01T00:15:00+08:00"),
  );
  assert.equal(
    parseReset("Resets Jan 1 at 11:30am (Asia/Shanghai)", Date.parse("2030-12-30T23:00:00+08:00"), false),
    Date.parse("2031-01-01T11:30:00+08:00"),
  );
  assert.deepEqual(parseClaude("Could not get usage", now), {});
});
test("offsets, formats, subsecond boundary and display zone", () => {
  assert.equal(parseDeadline("2032-05-03T09:00:00+08:00"), now);
  assert.equal(parseDeadline("2032-02-30T09:00:00Z"), undefined);
  assert.equal(parseDeadline("2032-05-03T09:00"), undefined);
  assert.match(makeZone({ timeZone: "plus8" }).stamp(now), /09:00/);
  assert.equal(remaining(after(84), now, "days"), "3d 12h");
  assert.equal(remaining(after(84), now, "hours"), "84h");
  assert.equal(remaining(after(24), now, "days", true), "1d 00:00:00");
  assert.equal(remaining(after(24), now, "hours", true), "24:00:00");
  assert.equal(remaining(now + 1, now, "days", true), "00:00:01");
  assert.equal(remaining(now, now, "days", true), "Expired");
});

test("no subscription is invented when the second tool is unavailable", () => {
  const data: State = {
    claude: reconcile(undefined, claude, now),
    codex: reconcile(undefined, undefined, now, "Offline"),
  };
  assert.equal(layout({}, data, now).length, 1);
  assert.equal(creditFor("codex", {}, data.codex, now).status, "unknown");
  const justCodex: State = { codex: reconcile(undefined, makeCodex({ availableCount: 0 }, false), now) };
  assert.deepEqual(keys(layout({}, justCodex, now).flat()), ["gpt"]);
});
test("one active credit excludes a provider with no credit", () => {
  const data = state({ availableCount: 0, credits: [] });
  const rows = layout(oneDay, data, now)
    .flat()
    .filter((b) => b.type === "credit");
  assert.deepEqual(
    rows.map((r) => r.item.provider),
    ["claude"],
  );
});
test("an expired saved credit is shown briefly, then the space is reclaimed", () => {
  const data = state({ availableCount: 0 });
  assert.ok(
    layout(oneDay, data, now + day)
      .flat()
      .some((r) => r.type === "credit" && r.item.status === "expired"),
  );
  assert.ok(
    !layout(oneDay, data, now + day + hour)
      .flat()
      .some((r) => r.type === "credit"),
  );
});
