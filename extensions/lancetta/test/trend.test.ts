import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { HistoryWindow } from "../src/lib/history";
import { Problem } from "../src/lib/snapshot";
import { MAX_POINTS, quotaTrends, timeline, trendEmptyState } from "../src/lib/trend";
import { agent, DAY, HOUR, NOW, runOut, snapshot, win, withAdvice } from "./fixtures";

/** Readings every `step` seconds from `from` to `to`, used climbing from `start` by `rise` each. */
function readings(from: number, to: number, step: number, start = 0, rise = 1) {
  const out = [];
  for (let at = from, used = start; at <= to; at += step, used += rise) out.push({ at, usedPercent: used });
  return out;
}

const window = (name: string, length: number, resetsAt: number, list = readings(resetsAt - length, NOW, HOUR)) =>
  ({ window: name, length, resetsAt, readings: list, previous: null }) as HistoryWindow;

const ends = (points: number[]) => [points[0], points[points.length - 1]];

describe("quotaTrends", () => {
  test("the gauges' order, one line per window from its opening to now; no reading, absent or no reset, no chart", () => {
    const s = snapshot(
      agent("Claude", { fiveHour: { usedPercent: null, resetsAt: null, absent: true } }),
      agent("Codex", { sevenDay: win(5, null) }),
      agent("Gemini", null),
    );
    const history = {
      Claude: [window("sevenDay", 7 * DAY, NOW + 3 * DAY), window("weekly_scoped|Fable", 7 * DAY, NOW + 3 * DAY)],
      // from an hour before the opening: those readings belong to the window before
      Codex: [window("fiveHour", 5 * HOUR, NOW + 3 * HOUR, readings(NOW - 3 * HOUR, NOW, 30 * 60, 4, 2))],
    };
    const trends = quotaTrends(s, history, NOW, false);
    assert.deepEqual(
      trends.map((t) => [t.id, t.title, t.points.length]),
      [
        ["Claude.sevenDay", "Claude 7d", MAX_POINTS],
        ["Codex.fiveHour", "Codex 5h", MAX_POINTS],
      ],
    );
    assert.deepEqual(ends(trends[1].points), [8, 16]);
  });

  test("used or left as Lancetta shows them, the band colour, and the reset when there is no forecast", () => {
    const s = snapshot(agent("Codex", { fiveHour: win(85, NOW + 2 * HOUR), sevenDay: win(55, NOW + 6 * DAY) }));
    const history = {
      Codex: [
        window("fiveHour", 5 * HOUR, NOW + 2 * HOUR, readings(NOW - HOUR, NOW, HOUR / 2, 75, 5)),
        window("sevenDay", 7 * DAY, NOW + 6 * DAY, readings(NOW - DAY, NOW, DAY / 2, 45, 5)),
      ],
    };
    // each line starts at its window's first reading: the use before it is not known
    assert.deepEqual(
      quotaTrends(s, history, NOW, false).map((t) => [ends(t.points), t.tone, t.accessories]),
      [
        [[75, 85], "high", [{ text: "85%", tooltip: "85% used" }, { text: "resets 11:00" }]],
        [[45, 55], "mid", [{ text: "55%", tooltip: "55% used" }, { text: "resets Fri" }]],
      ],
    );
    assert.deepEqual(
      quotaTrends(s, history, NOW, true).map((t) => [ends(t.points), t.accessories[0]]),
      [
        [[25, 15], { text: "15%", tooltip: "15% left" }],
        [[55, 45], { text: "45%", tooltip: "45% left" }],
      ],
    );
  });

  test("Lancetta's forecast: yellow, red under an hour, only between now and the reset", () => {
    const reading = { fiveHour: win(70, NOW + 3 * HOUR), sevenDay: win(60, NOW + 3 * DAY) };
    const history = { Claude: [window("fiveHour", 5 * HOUR, NOW + 3 * HOUR), window("sevenDay", 7 * DAY, NOW + 3 * DAY)] };
    const forecast = (...advice: ReturnType<typeof runOut>[]) =>
      quotaTrends(withAdvice(snapshot(agent("Claude", reading)), ...advice), history, NOW, false).map((t) => t.accessories[1]);
    assert.deepEqual(forecast(runOut("Claude", "fiveHour", NOW + 40 * 60), runOut("Claude", "sevenDay", NOW + DAY)), [
      { icon: "runOut", tone: "high", tooltip: "At this pace it runs out 09:40, 2h20m before the reset." },
      { icon: "runOut", tone: "mid", tooltip: "At this pace it runs out Sun 09:00, 2d before the reset." },
    ]);
    assert.deepEqual(forecast(runOut("Claude", "sevenDay", NOW + 4 * DAY))[1], { text: "resets Tue" });
  });

  test("an old reading: a clock with its age, and its advice no longer counts", () => {
    const reading = { observedAt: NOW - 20 * 60, sevenDay: win(60, NOW + 3 * DAY) };
    const trends = quotaTrends(
      withAdvice(snapshot(agent("Claude", reading)), runOut("Claude", "sevenDay", NOW + DAY)),
      { Claude: [window("sevenDay", 7 * DAY, NOW + 3 * DAY)] },
      NOW,
      false,
    );
    assert.deepEqual(trends[1].accessories, [
      { text: "60%", tooltip: "60% used" },
      { text: "resets Tue" },
      { icon: "clock", tooltip: "Read 20m ago." },
    ]);
  });

  test("a refusal: the red line says why on its value", () => {
    const [trend] = quotaTrends(snapshot(agent("Codex", { blocked: true, blockedBucket: "premium" })), {}, NOW, false);
    assert.equal(trend.tone, "high");
    assert.deepEqual(trend.accessories[0], { text: "10%", tooltip: "10% used. Refused by the account. The premium limit said no." });
  });

  test("no history for the agent: its charts keep their numbers, with no line", () => {
    assert.deepEqual(
      quotaTrends(snapshot(agent("Codex", {})), {}, NOW, false).map((t) => t.points),
      [[], []],
    );
  });

  test("a history that could not be read: the numbers stay, a warning says why there is no line", () => {
    const trends = quotaTrends(snapshot(agent("Codex", {})), null, NOW, false);
    assert.deepEqual(
      trends.map((t) => [t.points, t.accessories.at(-1)]),
      [
        [[], { icon: "noHistory", tooltip: "Lancetta's history could not be read." }],
        [[], { icon: "noHistory", tooltip: "Lancetta's history could not be read." }],
      ],
    );
  });
});

describe("timeline", () => {
  const from = NOW - 100 * 60;
  const at = (minutes: number, used: number) => ({ at: from + minutes * 60, used });

  test("evenly spaced in time: a burst of readings takes its minutes, not its count", () => {
    // 0 → 9% in the first eight minutes, then nothing new until minute 90
    const burst = [at(1, 0), at(2, 3), at(4, 6), at(6, 8), at(8, 9), at(90, 10)];
    const points = timeline(burst, from, NOW);
    assert.equal(points.length, MAX_POINTS);
    assert.deepEqual(ends(points), [0, 10]);
    // 9% held from minute 8 to minute 90: about 82% of the line
    const nines = points.filter((v) => v === 9).length;
    assert.ok(nines >= 96 && nines <= 100, String(nines));
  });

  test("a night asleep keeps its width: the last reading carries over the gap", () => {
    const points = timeline([at(0, 5), at(10, 6), at(95, 20)], from, NOW);
    assert.ok(points.filter((v) => v === 6).length >= 100);
    assert.equal(points.at(-1), 20);
  });

  test("Lancetta started after the opening: the line starts at its first reading, no cliff from 0%", () => {
    const points = timeline([at(60, 18), at(80, 20)], from, NOW);
    assert.equal(points.length, MAX_POINTS);
    assert.deepEqual(ends(points), [18, 20]);
    assert.ok(points.every((v) => v >= 18));
  });

  test("no reading, or nothing to draw, is no line", () => {
    assert.deepEqual(timeline([], from, NOW), []);
    assert.deepEqual(timeline([at(1, 5)], NOW, NOW), []);
  });
});

describe("trendEmptyState", () => {
  const signedOut: Problem = { code: "L201", title: "Signed out of Claude", message: "", detail: null, state: false };

  test("no agent watched, as Agent Quota says it", () => {
    assert.equal(trendEmptyState(snapshot()).title, "No Agents Watched");
  });

  test("an agent with a problem and no reading: the problem, Troubleshooting first", () => {
    const empty = trendEmptyState(snapshot(agent("Claude", null, signedOut)));
    assert.deepEqual([empty.title, empty.fix], ["Signed out of Claude", "troubleshoot"]);
  });

  test("no reading yet, or no window open yet", () => {
    assert.equal(trendEmptyState(snapshot(agent("Claude", null))).title, "Waiting for a Reading");
    const closed = agent("Codex", { fiveHour: win(null, null), sevenDay: win(null, null) });
    assert.equal(trendEmptyState(snapshot(closed)).title, "No Window Open Yet");
  });
});
