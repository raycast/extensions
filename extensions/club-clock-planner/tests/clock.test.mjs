import { test } from "node:test";
import assert from "node:assert/strict";
import { makePlan, at, span } from "../src/clock.ts";

const standard = {
  start: "18:30",
  mode: "increment",
  base: "5",
  bonus: "3",
  moves: "40",
  rounds: "5",
  buffer: "2",
  pause: "5",
  closing: "20:15",
};
const run = (opts = {}) => makePlan({ ...standard, ...opts });

test("Simultaneous games do not multiply the duration", () => {
  const p = run();
  assert.equal(p.base, 600);
  assert.equal(p.extra, 240);
  assert.equal(p.clock, 840);
  assert.equal(at(p.finish), "20:10:00");
  assert.equal(p.slack, 300);
  assert.equal(at(p.times[1].start), "18:51:00");
  assert.equal(at(p.times.at(-1).playEnd), "20:08:00");
  assert.match(p.text, /5 \| 19:54:00 \| 20:08:00 \| 20:10:00/);
});
test("A single round includes the last reset but no break", () => {
  const a = run({ rounds: "1", pause: "120", closing: "18:46" });
  assert.equal(a.slack, 0);
  assert.match(a.warning, /Exact fit/);
});
test("Simple delay budgets every turn but cannot bank unused seconds", () => {
  assert.equal(run({ mode: "delay" }).finish, run().finish);
  assert.match(run({ mode: "delay" }).note, /expire/);
});
test("Zero increment and fixed time have identical budgets", () => {
  assert.equal(
    run({ bonus: "0" }).finish,
    run({ mode: "fixed", bonus: "0" }).finish,
  );
  assert.throws(() => run({ mode: "fixed" }), /zero/);
});
test("Overnight deadline and seconds", () => {
  const p = run({
    start: "23:50",
    rounds: "1",
    bonus: "1",
    moves: "21",
    closing: "00:02",
  });
  assert.equal(at(p.finish), "00:02:42 (+1d)");
  assert.equal(p.slack, -42);
  assert.match(p.warning, /42s past/);
  assert.equal(span(86400), "24h 00m 00s");
});
test("Closing time equal to start means tomorrow", () => {
  assert.equal(run({ closing: "18:30" }).slack, 86400 - 6000);
  assert.equal(run({ closing: "" }).slack, null);
  assert.equal(run({ closing: undefined }).slack, null);
});
test("Reject malformed clocks, fractional, missing, oversized or negative fields", () => {
  for (const start of [
    "",
    "18:4",
    "25:00",
    "09:60",
    "9",
    "9:000",
    "9:0",
    "99:00",
    "-0:10",
  ])
    assert.throws(() => run({ start }));
  for (const field of ["base", "bonus", "moves", "pause", "buffer", "rounds"]) {
    for (const bad of ["", "-1", "1.5", "9e1", null, "5+3", "999999"])
      assert.throws(() => run({ [field]: bad }));
  }
  for (const opts of [
    { mode: "?" },
    { closing: "24:00" },
    { rounds: "0" },
    { base: "0" },
    { moves: "0" },
    { rounds: "25" },
    { pause: "121" },
    { buffer: "61" },
  ])
    assert.throws(() => run(opts));
});
test("Exact accumulation including day rollover for all round counts", () => {
  for (let r = 1; r <= 24; r++) {
    for (const bonus of [0, 1, 7, 180]) {
      const p = run({
        rounds: String(r),
        bonus: String(bonus),
        base: "240",
        moves: "300",
        pause: "120",
        buffer: "60",
      });
      let pos = 66600;
      for (const [i, t] of p.times.entries()) {
        if (i) pos += 7200;
        assert.equal(t.start, pos);
        pos += 2 * (4 * 3600 + bonus * 300);
        assert.equal(t.playEnd, pos);
        pos += 3600;
        assert.equal(t.end, pos);
      }
      assert.equal(pos, p.finish);
    }
  }
});
test("Room capacity counts complete blocks only, with the last reset", () => {
  assert.equal(run().capacity, 5);
  const p = run({ moves: "60" });
  assert.equal(p.capacity, 4);
  assert.equal(p.breakLimit, 3);
  assert.match(p.fit, /3 minutes.*20:12:00/);
  assert.equal(at(p.finish), "20:20:00");
  assert.ok(p.text.includes(p.fit));
  assert.equal(run({ closing: "" }).capacity, null);
  assert.equal(run({ closing: "" }).fit, "");
  assert.equal(run({ closing: "18:30" }).capacity, 24);
});
test("A late round cannot be repaired with negative breaks", () => {
  const p = run({ closing: "18:42", rounds: "1" });
  assert.equal(p.capacity, 0);
  assert.equal(p.breakLimit, null);
  assert.match(p.fit, /Even one/);
  assert.doesNotMatch(p.fit, /break/);
  const q = run({ closing: "19:49" });
  assert.equal(q.breakLimit, null);
  assert.match(q.fit, /0h 01m 00s to cut/);
  const r = run({ closing: "19:50" });
  assert.equal(r.breakLimit, 0);
  assert.match(r.fit, /Skip the breaks.*19:50:00/);
});
test("Capacity and recovery match enumeration of overnight schedules", () => {
  for (const time of [
    "23:51",
    "00:02",
    "00:03",
    "00:37",
    "01:14",
    "05:52",
    "23:50",
  ]) {
    for (const bonus of ["0", "1", "7", "180"]) {
      const params = { start: "23:50", closing: time, bonus, moves: "21" };
      const expected = Array.from({ length: 24 }, (_, i) =>
        run({ ...params, rounds: String(i + 1) }),
      ).filter((p) => p.slack >= 0).length;
      const p = run(params);
      assert.equal(p.capacity, expected);
      if (p.breakLimit !== null) {
        assert.ok(run({ ...params, pause: String(p.breakLimit) }).slack >= 0);
        if (p.breakLimit < 120)
          assert.ok(
            run({ ...params, pause: String(p.breakLimit + 1) }).slack < 0,
          );
      } else assert.ok(run({ ...params, pause: "0" }).slack < 0);
    }
  }
});
