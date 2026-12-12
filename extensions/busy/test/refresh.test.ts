import assert from "node:assert/strict";
import { test } from "node:test";
import { type StopDecision, pollUntil, runRefreshLoop, stopDecision } from "../src/lib/refresh-loop.ts";

const offices = [
  { name: "Oslo", id: "1", myUserId: "u1" },
  { name: "Riga", id: "2", myUserId: "u2" },
  { name: "Bergen", id: "3", myUserId: "u3" },
];
type Office = (typeof offices)[number];

function recorder(failOn: { fetch?: string; switchTo?: string } = {}) {
  const switched: string[] = [];
  const fetched: string[] = [];
  const errors: string[] = [];
  return {
    switched,
    fetched,
    errors,
    deps: {
      async switchTo(o: Office) {
        switched.push(o.name);
        if (o.name === failOn.switchTo) throw new Error(`cannot switch to ${o.name}`);
      },
      async fetchOffice(o: Office) {
        if (o.name === failOn.fetch) throw new Error(`cannot fetch ${o.name}`);
        fetched.push(o.name);
      },
      onError(o: Office) {
        errors.push(o.name);
      },
    },
  };
}

test("refreshAll returns to default office when an office throws", async () => {
  const r = recorder({ fetch: "Riga" });
  const failed = await runRefreshLoop(offices, "1", r.deps);
  assert.deepEqual(failed, ["Riga"]);
  assert.deepEqual(r.errors, ["Riga"]);
  assert.deepEqual([...r.fetched].sort(), ["Bergen", "Oslo"]);
  assert.equal(r.switched.at(-1), "Oslo");
});

test("runRefreshLoop: an error switching back to the default office propagates after recording failures", async () => {
  const r = recorder({ fetch: "Riga", switchTo: "Oslo" });
  await assert.rejects(runRefreshLoop(offices, "1", r.deps), /cannot switch to Oslo/);
  assert.ok(r.errors.includes("Riga"));
  assert.equal(r.switched.at(-1), "Oslo");
  assert.ok(r.fetched.includes("Bergen"));
});

/** Answers `continue` until call number `from`, then `decision` from there on. */
function stopFrom(from: number, decision: StopDecision) {
  let calls = 0;
  return (): StopDecision => (++calls >= from ? decision : "continue");
}

test("runRefreshLoop: mere use mid-run stops before the next office and still returns to default", async () => {
  const r = recorder();
  // Stops before the second office.
  const failed = await runRefreshLoop(offices, "1", { ...r.deps, shouldStop: stopFrom(2, "stopAndReturn") });
  assert.deepEqual(failed, []);
  assert.deepEqual(r.fetched, ["Riga"]);
  assert.deepEqual(r.switched, ["Riga", "Oslo"]);
});

test("runRefreshLoop: an explicit workspace switch mid-run stops without switching back", async () => {
  const r = recorder();
  const failed = await runRefreshLoop(offices, "1", { ...r.deps, shouldStop: stopFrom(2, "stopHere") });
  assert.deepEqual(failed, []);
  assert.deepEqual(r.fetched, ["Riga"]);
  assert.deepEqual(r.switched, ["Riga"]);
});

test("runRefreshLoop: an explicit switch after mere use still leaves Busy where you put it", async () => {
  const r = recorder();
  const answers: StopDecision[] = ["continue", "stopAndReturn", "stopHere"];
  await runRefreshLoop(offices, "1", { ...r.deps, shouldStop: () => answers.shift() ?? "stopHere" });
  assert.deepEqual(r.switched, ["Riga"]);
});

test("runRefreshLoop: an explicit switch during the last office skips the switch back", async () => {
  const r = recorder();
  // Three offices: continue before each, stopHere before the final switch back.
  await runRefreshLoop(offices, "2", { ...r.deps, shouldStop: stopFrom(4, "stopHere") });
  assert.deepEqual(r.fetched, ["Oslo", "Bergen", "Riga"]);
  assert.deepEqual(r.switched, ["Oslo", "Bergen", "Riga"]);
});

test("runRefreshLoop: mere use during the last office still switches back", async () => {
  const r = recorder();
  await runRefreshLoop(offices, "2", { ...r.deps, shouldStop: stopFrom(4, "stopAndReturn") });
  assert.deepEqual(r.switched, ["Oslo", "Bergen", "Riga", "Riga"]);
});

test("runRefreshLoop: with neither, a full run ends in the default office", async () => {
  const r = recorder();
  await runRefreshLoop(offices, "1", { ...r.deps, shouldStop: () => "continue" });
  assert.deepEqual(r.fetched, ["Riga", "Bergen", "Oslo"]);
  assert.deepEqual(r.switched, ["Riga", "Bergen", "Oslo", "Oslo"]);
});

for (const decision of ["stopAndReturn", "stopHere"] as const) {
  test(`runRefreshLoop: ${decision} before the first office does nothing at all`, async () => {
    const r = recorder();
    const failed = await runRefreshLoop(offices, "1", { ...r.deps, shouldStop: () => decision });
    assert.deepEqual(failed, []);
    assert.deepEqual(r.switched, []);
    assert.deepEqual(r.fetched, []);
  });
}

test("stopDecision: an explicit switch since the start wins over mere use", () => {
  assert.equal(stopDecision({ usedAt: 1, switchedAt: 1 }, { usedAt: 2, switchedAt: 2 }), "stopHere");
  assert.equal(stopDecision({ usedAt: 1 }, { usedAt: 1, switchedAt: 5 }), "stopHere");
});

test("stopDecision: mere use since the start stops and returns", () => {
  assert.equal(stopDecision({ usedAt: 1, switchedAt: 1 }, { usedAt: 2, switchedAt: 1 }), "stopAndReturn");
  assert.equal(stopDecision({}, { usedAt: 2 }), "stopAndReturn");
});

test("stopDecision: nothing changed continues", () => {
  assert.equal(stopDecision({ usedAt: 1, switchedAt: 1 }, { usedAt: 1, switchedAt: 1 }), "continue");
  assert.equal(stopDecision({}, {}), "continue");
});

function fakeClock() {
  let t = 0;
  const sleeps: number[] = [];
  return {
    sleeps,
    opts: {
      intervalMs: 1_000,
      timeoutMs: 60_000,
      now: () => t,
      sleep: async (ms: number) => {
        sleeps.push(ms);
        t += ms;
      },
    },
  };
}

test("pollUntil: answers at once without sleeping when the first attempt succeeds", async () => {
  const clock = fakeClock();
  assert.equal(await pollUntil(() => "token", clock.opts), "token");
  assert.deepEqual(clock.sleeps, []);
});

test("pollUntil: polls every second until the lock is free", async () => {
  const clock = fakeClock();
  let calls = 0;
  assert.equal(await pollUntil(() => (++calls === 4 ? "token" : undefined), clock.opts), "token");
  assert.deepEqual(clock.sleeps, [1_000, 1_000, 1_000]);
});

test("pollUntil: gives up after the timeout", async () => {
  const clock = fakeClock();
  let calls = 0;
  const result = await pollUntil(() => {
    calls++;
    return undefined;
  }, clock.opts);
  assert.equal(result, undefined);
  assert.equal(calls, 61); // at 0 s, 1 s, … 60 s
  assert.equal(clock.opts.now(), 60_000);
});
