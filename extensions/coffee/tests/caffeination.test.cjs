const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { writeFileSync, mkdirSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");
const { createHarness } = require("./helpers.cjs");
const quiet = { menubar: false, status: false };
const key = "caffeinationSession";

function session(h) {
  return JSON.parse(h.storage.get(key));
}
function managedPids(h) {
  return [...h.table.keys()].filter((pid) => pid >= 200 && pid < 300);
}

// This suite uses fake process tables and signals, but real persisted records
// and real filesystem locks. No actual sleep inhibitors are started or killed.
test("persists the caffeinate PID and creation time and recovers it after a Raycast relaunch", async () => {
  const h = createHarness();
  await h
    .load("utils.ts")
    .startCaffeinate(quiet, undefined, "-t 300", { kind: "for", endsAt: new Date(Date.now() + 300000).toISOString() });
  const saved = session(h);
  assert.equal(saved.pid, 200);
  assert.equal(saved.createdAt, h.table.get(200).createdAt);
  h.table.delete(100);
  h.fakeProcess.pid = 101;
  h.fakeProcess.ppid = 1;
  h.addProcess(101, { executable: "/usr/bin/node" });
  const relaunched = h.load("utils.ts");
  const state = await relaunched.getCaffeinationState();
  assert.equal(state.isManaged, true);
  assert.equal(state.totalSeconds, 300);
  assert.equal(state.reason.kind, "for");
  await relaunched.stopCaffeinate(quiet);
  assert.deepEqual(
    h.fakeProcess.kill.mock.calls.map(({ arguments: args }) => Array.from(args)),
    [[200, "SIGTERM"]],
  );
});

for (const platform of ["darwin", "win32"]) {
  test(`starting Coffee on ${platform} returns the session identity and sleep prevention together`, async () => {
    const h = createHarness({ platform, preferences: { preventDisplay: true, preventSystem: false } });
    const utils = h.load("utils.ts");
    const started = await utils.startCaffeinate(quiet);
    assert.ok(started.sessionId);
    assert.deepEqual({ ...started.prevention }, { display: true, system: false, systemOnAC: false });
    const expectedId =
      platform === "win32"
        ? JSON.parse(h.storage.get("caffeinationReason")).sessionId
        : (await utils.getCaffeinationState()).sessionId;
    assert.equal(started.sessionId, expectedId);
  });
}

test("untracked caffeinate processes are external and cannot be stopped or adopted by matching flags", async () => {
  const h = createHarness();
  h.addProcess(900);
  h.addProcess(901);
  h.storage.set("caffeinationReason", JSON.stringify({ kind: "while", appName: "Old Coffee session" }));
  const utils = h.load("utils.ts");
  const state = await utils.getCaffeinationState();
  assert.equal(state.isRunning, true);
  assert.equal(state.isManaged, false);
  assert.equal(state.externalCount, 2);
  assert.equal(state.totalSeconds, null);
  assert.equal(state.reason, undefined);
  await utils.stopCaffeinate(quiet);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
  assert.ok(h.table.has(900) && h.table.has(901));
});

test("starting, replacing and stopping Coffee preserves every external process", async () => {
  const h = createHarness();
  h.addProcess(900);
  h.addProcess(901);
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  await utils.startCaffeinate(quiet, undefined, "-t 600");
  assert.equal(h.table.has(200), false);
  assert.equal(session(h).pid, 201);
  const result = await utils.stopCaffeinate(quiet, true);
  assert.equal(result.isManaged, false);
  assert.equal(result.isRunning, true);
  assert.equal(result.externalCount, 2);
  assert.ok(h.table.has(900) && h.table.has(901));
  assert.match(h.api.showHUD.mock.calls[0].arguments[0], /external caffeination remains active/);
});

for (const [name, replacement] of [
  ["reused PID", { createdAt: "Thu Oct 22 10:00:00 2026" }],
  ["different user", { uid: 502 }],
  ["different executable", { executable: "/usr/bin/other" }],
]) {
  test(`does not stop a ${name} and clears stale ownership`, async () => {
    const h = createHarness();
    const utils = h.load("utils.ts");
    await utils.startCaffeinate(quiet);
    Object.assign(h.table.get(200), replacement);
    await utils.stopCaffeinate(quiet);
    assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
    assert.ok(h.table.has(200));
    assert.equal(h.storage.has(key), false);
  });
}

for (const raw of ["invalid json", "null", "{}", JSON.stringify({ version: 0, pid: 900 })]) {
  test(`ignores malformed or unsupported session metadata: ${raw}`, async () => {
    const h = createHarness();
    h.addProcess(900);
    h.storage.set(key, raw);
    const state = await h.load("utils.ts").getCaffeinationState();
    assert.equal(state.isManaged, false);
    assert.equal(state.externalCount, 1);
    assert.equal(h.storage.has(key), false);
  });
}

test("natural expiry or watched-app exit clears ownership and never reuses its reason for external activity", async () => {
  const h = createHarness();
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet, undefined, "-w 400", { kind: "while", appName: "Editor" });
  h.table.delete(200);
  h.addProcess(900);
  const state = await utils.getCaffeinationState();
  assert.equal(state.isManaged, false);
  assert.equal(state.reason, undefined);
  assert.equal(state.externalCount, 1);
  assert.equal(h.storage.has(key), false);
});

test("a duration ends on time after the Mac sleeps, whatever the wall clock says", async () => {
  const h = createHarness();
  h.addProcess(900);
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet, undefined, "-t 600", {
    kind: "for",
    endsAt: new Date(Date.now() + 600_000).toISOString(),
  });
  h.clock.wallMs += 3_600_000;
  assert.equal((await utils.getCaffeinationState()).isManaged, true);
  // The Mac sleeps for 15 minutes, and caffeinate's -t timer stops with it.
  h.clock.wallMs += 900_000;
  h.clock.monotonicMs += 900_000;
  const state = await utils.getCaffeinationState();
  assert.equal(state.isManaged, false);
  assert.equal(state.externalCount, 1);
  assert.deepEqual(
    h.fakeProcess.kill.mock.calls.map(({ arguments: args }) => Array.from(args)),
    [[200, "SIGTERM"]],
  );
  assert.equal(h.storage.has(key), false);
  assert.ok(h.table.has(900));
});

test("a clock change moves the start and end shown for a duration, but not its identity", async () => {
  const h = createHarness();
  const utils = h.load("utils.ts");
  const endsAt = Date.now() + 600_000;
  await utils.startCaffeinate(quiet, undefined, "-t 600", { kind: "for", endsAt: new Date(endsAt).toISOString() });
  const saved = h.storage.get(key);
  const before = await utils.getCaffeinationState();
  // The last shift is drift between the two clocks, not a change.
  for (const [wallMs, shiftMs] of [
    [3_600_000, 3_600_000],
    [-3_600_000, -3_600_000],
    [300, 0],
  ]) {
    h.clock.wallMs = wallMs;
    const state = await utils.getCaffeinationState();
    assert.equal(state.startTime, before.startTime + shiftMs);
    assert.equal(Date.parse(state.reason.endsAt), endsAt + shiftMs);
    assert.equal(state.sessionId, before.sessionId);
    assert.equal(h.storage.get(key), saved);
  }
});

test("a clock change doesn't move sessions that end at a time of day", async () => {
  for (const reason of [
    { kind: "until", until: new Date(Date.now() + 7_200_000).toISOString() },
    {
      kind: "schedule",
      day: "monday",
      from: "09:00",
      to: "17:00",
      endsAt: new Date(Date.now() + 7_200_000).toISOString(),
    },
  ]) {
    const h = createHarness();
    const utils = h.load("utils.ts");
    await utils.startCaffeinate(quiet, undefined, "-t 7200", reason);
    const { startTime } = await utils.getCaffeinationState();
    h.clock.wallMs = 3_600_000;
    const state = await utils.getCaffeinationState();
    assert.equal(state.startTime, startTime);
    assert.deepEqual({ ...state.reason }, reason);
  }
});

for (const [name, reason, saveWithoutMonotonicStart] of [
  ["Caffeinate Until", () => ({ kind: "until", until: new Date(Date.now() + 600_000).toISOString() }), false],
  ["a schedule", () => ({ kind: "schedule", day: "monday", from: "09:00", to: "17:00" }), false],
  [
    "a duration saved by an earlier version",
    () => ({ kind: "for", endsAt: new Date(Date.now() + 600_000).toISOString() }),
    true,
  ],
]) {
  test(`${name} ends once the wall clock passes its end`, async () => {
    const h = createHarness();
    const utils = h.load("utils.ts");
    await utils.startCaffeinate(quiet, undefined, "-t 600", reason());
    if (saveWithoutMonotonicStart) {
      const { monotonicStartMs, ...saved } = session(h);
      assert.equal(typeof monotonicStartMs, "number");
      h.storage.set(key, JSON.stringify(saved));
    }
    h.clock.monotonicMs += 660_000;
    assert.equal((await utils.getCaffeinationState()).isManaged, true);
    h.clock.wallMs += 660_000;
    assert.equal((await utils.getCaffeinationState()).isManaged, false);
    assert.equal(h.fakeProcess.kill.mock.callCount(), 1);
    assert.equal(h.storage.has(key), false);
  });
}

test("a clock set back while Coffee rechecks an ended session keeps it running", async () => {
  const h = createHarness();
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet, undefined, "-t 600", {
    kind: "until",
    until: new Date(Date.now() + 600_000).toISOString(),
  });
  const saved = h.storage.get(key);
  h.clock.wallMs = 660_000;
  let inspections = 0;
  h.processes.execFile.mock.mockImplementation((executable, args, options, callback) => {
    // The second inspection of PID 200 is the recheck right before the signal.
    if (args.includes("200") && ++inspections === 2) h.clock.wallMs = 0;
    h.ps(executable, args, options, callback);
  });
  const state = await utils.getCaffeinationState();
  assert.equal(inspections, 2);
  assert.equal(state.isManaged, true);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
  assert.equal(h.storage.get(key), saved);
});

const nothingSelected = { preventDisplay: false, preventSystem: false, preventDisk: false };
for (const [label, preferences, args, expected] of [
  ["default options", {}, undefined, ["-dmi"]],
  ["while an app runs", {}, "-w 400", ["-dmi", "-w", "400"]],
  ["disk only", { preventDisplay: false, preventSystem: false }, undefined, ["-m"]],
  ["display only", { preventDisk: false, preventSystem: false }, undefined, ["-d"]],
  ["system only", { preventDisplay: false, preventDisk: false }, undefined, ["-i"]],
  ["AC power only", { ...nothingSelected, preventSleepOnAC: true }, undefined, ["-s"]],
  // Keeping -u when nothing else is asserted stops caffeinate from defaulting to -i.
  ["nothing selected", nothingSelected, undefined, ["-u"]],
  ["nothing selected while an app runs", nothingSelected, "-w 400", ["-u", "-w", "400"]],
]) {
  test(`untimed sessions pass -u only when no option is on, as caffeinate ends -u and -m after 5 s: ${label}`, async () => {
    const h = createHarness({ preferences });
    await h.load("utils.ts").startCaffeinate(quiet, undefined, args);
    assert.deepEqual(Array.from(h.processes.spawn.mock.calls[0].arguments[1]), expected);
  });
}

for (const failure of ["denied", "malformed"]) {
  test(`a ${failure} process inspection preserves tracking and never signals any PID`, async () => {
    const h = createHarness();
    const utils = h.load("utils.ts");
    await utils.startCaffeinate(quiet);
    const saved = h.storage.get(key);
    h.processes.execFile.mock.mockImplementation((_executable, _args, _options, callback) => {
      if (failure === "denied") throw new Error("Process inspection denied");
      callback(null, "not a valid process table", "");
    });
    await assert.rejects(utils.getCaffeinationState());
    await assert.rejects(utils.stopCaffeinate(quiet));
    assert.equal(h.storage.get(key), saved);
    assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
  });
}

test("rechecks creation identity immediately before signalling", async () => {
  const h = createHarness();
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  const inspect = h.processes.execFile;
  let reads = 0;
  inspect.mock.mockImplementation((_executable, args, _options, callback) => {
    if (++reads === 3) h.table.get(200).createdAt = "Thu Oct 22 10:00:00 2026";
    const index = args.indexOf("-p");
    const rows = [...h.table.values()].filter((p) => index < 0 || p.pid === Number(args[index + 1]));
    callback(null, rows.map((p) => `${p.pid} ${p.uid} ${p.createdAt} ${p.executable}`).join("\n"), "");
  });
  await utils.stopCaffeinate(quiet);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
  assert.ok(h.table.has(200));
});

test("failed termination preserves the session and rolls back a requested schedule pause", async () => {
  const h = createHarness();
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  const day = utils.numberToDayString(new Date().getDay()).toLowerCase();
  h.storage.set(day, JSON.stringify({ day, from: "00:00", to: "23:59", IsRunning: true, IsManuallyDecafed: false }));
  h.fakeProcess.kill.mock.mockImplementation(() => {
    throw Object.assign(new Error("Permission denied"), { code: "EPERM" });
  });
  await assert.rejects(utils.stopCaffeinate(quiet, false, { pauseRunningSchedule: true }), /Permission denied/);
  assert.equal(session(h).pid, 200);
  assert.equal(JSON.parse(h.storage.get(day)).IsRunning, true);
  assert.equal(JSON.parse(h.storage.get(day)).IsManuallyDecafed, false);
});

// A row that ps would print but Coffee can't parse fails every full process scan.
const unreadable = { createdAt: "unreadable" };

test("a state read that fails after a start or stop doesn't undo it", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const h = createHarness();
  const utils = h.load("utils.ts");
  const day = schedule(h, true, "00:00", "23:59");
  h.addProcess(950, unreadable);
  const started = await h.load("caffeination.ts").startMacCaffeinate(["-u", "-d"]);
  assert.equal(session(h).pid, 200);
  assert.deepEqual([started.isManaged, started.externalCount], [true, null]);
  const stopped = await utils.stopCaffeinate(quiet, false, { pauseRunningSchedule: true });
  assert.equal(h.table.has(200), false);
  assert.deepEqual([stopped.isManaged, stopped.externalCount], [false, null]);
  assert.equal(JSON.parse(h.storage.get(day)).IsManuallyDecafed, true);
  assert.equal(logged.mock.callCount(), 2);
});

test("a state read that fails after a schedule's session stops still reports the stop", async (t) => {
  t.mock.method(console, "error", () => {});
  const h = createHarness();
  const day = schedule(h, true, "00:00", "00:00");
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet, undefined, "-t 300", { kind: "schedule", day, from: "00:00", to: "00:00" });
  const { sessionId } = await utils.getCaffeinationState();
  h.addProcess(950, unreadable);
  await assert.rejects(utils.stopCaffeinateIfMatches(quiet, "another session"), /Cannot read the macOS process table/);
  const { stopped, state } = await utils.stopCaffeinateIfMatches(quiet, sessionId);
  assert.deepEqual([stopped, state.isManaged, h.table.has(200)], [true, false, false]);
});

test("a Windows state read that fails after a stop doesn't undo it", async (t) => {
  t.mock.method(console, "error", () => {});
  const h = createHarness({ platform: "win32" });
  const day = schedule(h, true, "00:00", "23:59");
  const utils = h.load("utils.ts");
  const sessionId = "200:123456789012345678";
  const reason = { kind: "schedule", day, from: "00:00", to: "00:00" };
  h.storage.set("caffeinationReason", JSON.stringify({ sessionId, reason }));
  const running = {
    isRunning: true,
    sessionId,
    isManaged: true,
    externalCount: null,
    totalSeconds: null,
    startTime: null,
  };
  h.windows.windowsGetCaffeinationState.mock.mockImplementation(async () => {
    throw new Error("Native state unavailable");
  });
  h.windows.windowsGetCaffeinationState.mock.mockImplementationOnce(async () => running);
  h.windows.windowsStopCaffeinateIfMatches.mock.mockImplementation(async () => true);
  const { stopped, state } = await utils.stopCaffeinateIfMatches(quiet, sessionId);
  assert.deepEqual([stopped, state.isManaged], [true, false]);
  const paused = await utils.stopCaffeinate(quiet, false, { pauseRunningSchedule: true });
  assert.deepEqual([paused.isRunning, JSON.parse(h.storage.get(day)).IsManuallyDecafed], [false, true]);
});

test("an already-exited process makes stop succeed", async () => {
  const h = createHarness();
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  h.fakeProcess.kill.mock.mockImplementation((pid) => {
    h.table.delete(pid);
    throw Object.assign(new Error("Exited"), { code: "ESRCH" });
  });
  await utils.stopCaffeinate(quiet);
  assert.equal(h.storage.has(key), false);
});

test("asynchronous spawn errors reject without recording a session", async () => {
  const h = createHarness();
  h.processes.spawn.mock.mockImplementation(() => {
    const child = new EventEmitter();
    queueMicrotask(() => child.emit("error", new Error("Cannot spawn")));
    return child;
  });
  await assert.rejects(h.load("utils.ts").startCaffeinate(quiet), /Cannot spawn/);
  assert.equal(h.storage.has(key), false);
});

test("a storage failure rolls back the new child before reporting success", async () => {
  const h = createHarness();
  h.api.LocalStorage.setItem.mock.mockImplementation(async () => {
    throw new Error("Storage full");
  });
  await assert.rejects(h.load("utils.ts").startCaffeinate(quiet, "Started"), /Storage full/);
  assert.deepEqual(managedPids(h), []);
  assert.equal(h.api.showHUD.mock.callCount(), 0);
  assert.equal(h.processes.spawn.mock.calls[0].result.kill.mock.callCount(), 1);
});

test("ownership is persisted before the HUD can unload a view command", async () => {
  const h = createHarness();
  h.api.showHUD.mock.mockImplementation(async () => assert.equal(session(h).pid, 200));
  await h.load("utils.ts").startCaffeinate(quiet, "Started");
  assert.equal(h.api.showHUD.mock.callCount(), 1);
});

test("overlapping starts leave exactly one tracked Coffee process", async () => {
  const h = createHarness();
  h.addProcess(900);
  const first = h.load("utils.ts");
  const second = h.load("utils.ts");
  await Promise.all([first.startCaffeinate(quiet), second.startCaffeinate(quiet, undefined, "-t 600")]);
  assert.deepEqual(managedPids(h), [session(h).pid]);
  assert.ok(h.table.has(900));
});

test("recovers a lock left by a command that exited", async () => {
  const h = createHarness();
  mkdirSync(join(h.supportPath, "caffeination.lock"));
  writeFileSync(
    join(h.supportPath, "caffeination.lock", "owner-old.json"),
    JSON.stringify({
      pid: 999,
      uid: 501,
      createdAt: "Wed Oct 21 10:00:00 2026",
      executable: "/usr/bin/node",
      token: "old",
    }),
  );
  await h.load("utils.ts").startCaffeinate(quiet);
  assert.equal(session(h).pid, 200);
});

test("recovers a lock whose worker was unloaded while its process stays alive", async () => {
  const h = createHarness();
  mkdirSync(join(h.supportPath, "caffeination.lock"));
  // Raycast workers share one process, so a dead worker's owner still looks alive.
  writeFileSync(join(h.supportPath, "caffeination.lock", "owner-unloaded.json"), JSON.stringify(h.table.get(100)));
  await h.load("utils.ts").startCaffeinate(quiet);
  assert.equal(session(h).pid, 200);
});

test("a holder that outlasts the silence limit keeps its lock while it refreshes it", async () => {
  const h = createHarness();
  let release;
  const held = new Promise((resolve) => (release = resolve));
  let reached;
  const holding = new Promise((resolve) => (reached = resolve));
  h.api.LocalStorage.setItem.mock.mockImplementationOnce(async (name, value) => {
    reached();
    await held;
    h.storage.set(name, value);
  });
  const first = h.load("utils.ts").startCaffeinate(quiet);
  await holding;
  let contenderFinished = false;
  const second = h
    .load("utils.ts")
    .startCaffeinate(quiet)
    .then(() => (contenderFinished = true));
  await delay(3000);
  const finishedWhileHeld = contenderFinished;
  release();
  await Promise.all([first, second]);
  assert.equal(finishedWhileHeld, false);
  assert.deepEqual(managedPids(h), [session(h).pid]);
  assert.deepEqual(
    readdirSync(h.supportPath).filter((name) => name.endsWith(".lock")),
    [],
  );
});

test("toggle starts Coffee alongside external activity and then stops only Coffee", async () => {
  const h = createHarness();
  h.addProcess(900);
  const toggle = h.load("caffeinateToggle.ts").default;
  await toggle();
  assert.equal(session(h).pid, 200);
  await toggle();
  assert.equal(h.storage.has(key), false);
  assert.ok(h.table.has(900));
});

test("auto-start is independent of external activity and preserves a surviving Coffee session on relaunch", async () => {
  const h = createHarness({ preferences: { startCaffeinateOnLaunch: true } });
  h.addProcess(900);
  const status = h.load("status.ts");
  assert.equal(await status.maybeAutoCaffeinate(), true);
  h.storage.set("autoCaffeinateRaycastPid", "pid:old-Raycast");
  assert.equal(await h.load("status.ts").maybeAutoCaffeinate(), false);
  assert.equal(h.processes.spawn.mock.callCount(), 1);
  assert.ok(h.table.has(900));
});

function schedule(h, running, from, to, date = new Date()) {
  const day = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"][date.getDay()];
  h.storage.set(day, JSON.stringify({ day, from, to, IsRunning: running, IsManuallyDecafed: false }));
  return day;
}

test("schedule completion stops its Coffee session and preserves external inhibitors", async () => {
  const h = createHarness();
  h.addProcess(900);
  const day = schedule(h, true, "00:00", "00:00");
  await h
    .load("utils.ts")
    .startCaffeinate(quiet, undefined, "-t 300", { kind: "schedule", day, from: "00:00", to: "00:00" });
  await h.load("status.ts").checkSchedule();
  assert.equal(h.table.has(200), false);
  assert.ok(h.table.has(900));
  assert.equal(JSON.parse(h.storage.get(day)).IsRunning, false);
});

test("an expired schedule cannot stop a replacement manual Coffee session", async () => {
  const h = createHarness();
  schedule(h, true, "00:00", "00:00");
  await h.load("utils.ts").startCaffeinate(quiet);
  await h.load("status.ts").checkSchedule();
  assert.ok(h.table.has(200));
});

function slowStops(h, stopMs) {
  h.fakeProcess.kill.mock.mockImplementation((pid) => {
    h.clock.now += stopMs;
    h.table.delete(pid);
  });
}

test("Until times -t from its end once the session it replaces has stopped", async () => {
  const h = createHarness({ now: Date.parse("2026-11-26T16:00:00Z") });
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  slowStops(h, 5000);
  const until = new Date(h.clock.now + 60000).toISOString();
  await utils.startCaffeinate(quiet, undefined, "-t 60", { kind: "until", until });
  assert.equal(session(h).durationSeconds, 55);
  assert.equal(session(h).startedAt + 55000, Date.parse(until));
  // caffeinate treats -t 0 as no limit, so an end that passes while the previous session stops gets a second.
  slowStops(h, 60000);
  await utils.startCaffeinate(quiet, undefined, "-t 55", { kind: "until", until });
  assert.equal(session(h).durationSeconds, 1);
  assert.deepEqual(
    h.processes.spawn.mock.calls.slice(1).map(({ arguments: [, args] }) => Array.from(args).slice(-2)),
    [
      ["-t", "55"],
      ["-t", "1"],
    ],
  );
});

test("a schedule records its end and times -t from it once the session it replaces has stopped", async () => {
  const now = new Date(2026, 10, 26, 10, 0);
  const h = createHarness({ now: now.getTime() });
  schedule(h, false, "09:00", "11:00", now);
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  slowStops(h, 5000);
  assert.equal(await h.load("status.ts").checkSchedule(), true);
  assert.deepEqual(Array.from(h.processes.spawn.mock.calls[1].arguments[1]).slice(-2), ["-t", "3595"]);
  assert.equal((await utils.getCaffeinationState()).reason.endsAt, new Date(2026, 10, 26, 11, 0).toISOString());
});

test("pausing today's schedule before it starts keeps it from starting", async () => {
  const h = createHarness();
  const day = schedule(h, false, "00:00", "23:59");
  const utils = h.load("utils.ts");
  await utils.changeScheduleState("decaffeinate", utils.parseSchedule(h.storage.get(day)));
  assert.equal(await h.load("status.ts").checkSchedule(), false);
  assert.equal(h.processes.spawn.mock.callCount(), 0);
  assert.equal(JSON.parse(h.storage.get(day)).IsManuallyDecafed, true);
});

test("manual Caffeinate pauses today's schedule only while it runs", async () => {
  for (const running of [false, true]) {
    const h = createHarness();
    const day = schedule(h, running, "00:00", "23:59");
    await h.load("caffeinate.ts").default();
    assert.equal(JSON.parse(h.storage.get(day)).IsManuallyDecafed, running);
  }
});

test("status attributes external activity without a stale Coffee reason", async () => {
  const h = createHarness();
  h.addProcess(900);
  h.storage.set("caffeinationReason", JSON.stringify({ kind: "while", appName: "Editor" }));
  await h.load("status.ts").default({});
  const subtitle = h.api.updateCommandMetadata.mock.calls[0].arguments[0].subtitle;
  assert.match(subtitle, /External caffeination/);
  assert.doesNotMatch(subtitle, /Editor/);
});

test("AI tools report external activity remaining after stopping Coffee", async () => {
  const h = createHarness();
  h.addProcess(900);
  await h.load("utils.ts").startCaffeinate(quiet);
  const result = await h.load("tools/decaffeinate.ts").default();
  assert.match(result, /external caffeination remains active/);
  const status = await h.load("tools/check-caffeination-status.ts").default();
  assert.match(status, /Coffee is inactive; external caffeination is active/);
  assert.ok(h.table.has(900));
});

const bothOff = "because Prevent display sleep and Prevent system sleep are off for this session";

test("macOS AI replies say when Coffee's session isn't keeping the Mac awake", async () => {
  const awake = "Mac will stay awake until you manually disable it";
  const active = "Coffee is active until you manually disable it, but";
  for (const [preferences, reply] of [
    [{}, awake],
    [{ preventSystem: false, preventDisk: false }, awake],
    [{ preventDisplay: false, preventDisk: false }, awake],
    [{ preventDisplay: false, preventSystem: false }, `${active} it isn't keeping your Mac awake ${bothOff}`],
    [
      { preventDisplay: false, preventSystem: false, preventDisk: false, preventSleepOnAC: true },
      `${active} it keeps your Mac awake only on AC power ${bothOff}`,
    ],
  ]) {
    const h = createHarness({ preferences });
    assert.equal(await h.load("tools/caffeinate.ts").default(), reply);
  }
});

test("a macOS session records what its caffeinate arguments keep awake for the whole session", async () => {
  for (const [args, prevention] of [
    // -u lasts the whole session only with -t, and caffeinate asserts -i when given no assertion flag.
    [["-u", "-m", "-t", "120"], { display: true, system: false, systemOnAC: false }],
    [["-u", "-m"], { display: false, system: false, systemOnAC: false }],
    [["-m", "-t", "120"], { display: false, system: false, systemOnAC: false }],
    [["-t", "120"], { display: false, system: true, systemOnAC: false }],
    [["-u", "-s", "-w", "300"], { display: false, system: false, systemOnAC: true }],
  ]) {
    const state = await createHarness().load("caffeination.ts").startMacCaffeinate(args);
    assert.deepEqual({ ...state.prevention }, prevention);
  }
});

test("the AI status describes the running session, even after the options change", async () => {
  const h = createHarness();
  const utils = h.load("utils.ts");
  const status = h.load("tools/check-caffeination-status.ts").default;
  await utils.startCaffeinate(quiet);
  Object.assign(h.preferences, { preventDisplay: false, preventSystem: false });
  assert.equal(await status(), "Coffee is currently keeping your Mac awake");
  await utils.startCaffeinate(quiet);
  Object.assign(h.preferences, { preventDisplay: true, preventSystem: true });
  assert.equal(await status(), `Coffee is active, but it isn't keeping your Mac awake ${bothOff}`);
  // Records from earlier versions, or with unreadable details, can't say what the session prevents.
  for (const prevention of [undefined, { display: "yes" }]) {
    h.storage.set(key, JSON.stringify({ ...session(h), prevention }));
    assert.equal(await status(), "Coffee is active");
  }
});

test("Windows AI replies say when Coffee's worker isn't keeping the PC awake", async () => {
  const h = createHarness({ platform: "win32" });
  const native = { sessionId: "200:123456789012345678", isRunning: true, isManaged: true, externalCount: null };
  h.windows.windowsGetCaffeinationState.mock.mockImplementation(async () => native);
  const start = h.load("tools/caffeinate.ts").default;
  const status = h.load("tools/check-caffeination-status.ts").default;
  const active = "Coffee is active until you manually disable it, but";
  const displayOnly = "it isn't keeping your PC awake because Prevent system sleep is off for this session";
  assert.equal(await start(), "PC will stay awake until you manually disable it");
  h.preferences.preventSystem = false;
  assert.equal(await start(), `${active} ${displayOnly}`);
  assert.equal(await status(), `Coffee is active, but ${displayOnly}`);
  h.preferences.preventDisplay = false;
  assert.equal(await start(), `${active} it isn't keeping your PC awake ${bothOff}`);
  // Details saved for another worker don't describe this one.
  native.sessionId = "201:123456789012345679";
  assert.equal(await status(), "Coffee is active");
});

test("Windows keeps its existing worker ownership and leaves external detection unsupported", async () => {
  const h = createHarness({ platform: "win32" });
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  const state = await utils.getCaffeinationState();
  assert.equal(state.externalCount, null);
  await utils.stopCaffeinate(quiet);
  assert.equal(h.windows.windowsStartCaffeinate.mock.callCount(), 1);
  assert.equal(h.windows.windowsStopCaffeinate.mock.callCount(), 1);
  assert.equal(h.processes.execFileSync.mock.callCount(), 0);
  assert.equal(h.processes.execFile.mock.callCount(), 0);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
});

test("accepts macOS system process rows with negative user IDs", async () => {
  const h = createHarness();
  h.addProcess(1031, { uid: -2, executable: "/usr/libexec/dhcp6d" });
  const state = await h.load("utils.ts").getCaffeinationState();
  assert.equal(state.isManaged, false);
  assert.equal(state.externalCount, 0);
});

test("concurrent recovery of an abandoned lock cannot remove a new owner's lock", async () => {
  const h = createHarness();
  mkdirSync(join(h.supportPath, "caffeination.lock"));
  writeFileSync(
    join(h.supportPath, "caffeination.lock", "owner-exited.json"),
    JSON.stringify({
      pid: 999,
      uid: 501,
      createdAt: "Wed Oct 21 10:00:00 2026",
      executable: "/usr/bin/node",
    }),
  );
  await Promise.all(Array.from({ length: 4 }, () => h.load("utils.ts").startCaffeinate(quiet)));
  assert.deepEqual(managedPids(h), [session(h).pid]);
});

test("manual stop remains honored during the same Raycast session even if external activity continues", async () => {
  const h = createHarness({ preferences: { startCaffeinateOnLaunch: true } });
  h.addProcess(900);
  const status = h.load("status.ts");
  assert.equal(await status.maybeAutoCaffeinate(), true);
  await h.load("utils.ts").stopCaffeinate(quiet);
  assert.equal(await status.maybeAutoCaffeinate(), false);
  assert.equal(h.storage.has(key), false);
  assert.ok(h.table.has(900));
});

test("Windows adapter preserves native worker timing and propagates inspection errors", async () => {
  const h = createHarness({ platform: "win32" });
  let fail = false;
  const adapter = h.load("windowsApi.ts", {
    "rust:../rust": {
      get_caffeinate_state: async () => {
        if (fail) throw new Error("Native state unavailable");
        return { running: true, sessionId: "200:123456789012345678", startTime: 1700000000, durationSeconds: 600 };
      },
    },
  });
  const state = await adapter.windowsGetCaffeinationState();
  assert.equal(state.isManaged, true);
  assert.equal(state.externalCount, null);
  assert.equal(state.startTime, 1700000000000);
  assert.equal(state.totalSeconds, 600);
  fail = true;
  await assert.rejects(adapter.windowsGetCaffeinationState(), /Native state unavailable/);
});

const legacyStart = "Mon Jan 5 10:00:00 2026";
const legacyRow = { createdAt: legacyStart, args: "/usr/bin/caffeinate -u -dim -t 3600" };

test("a pre-update Coffee session is offered for an explicit stop but never adopted or stopped implicitly", async () => {
  const h = createHarness();
  h.addProcess(900, legacyRow);
  const utils = h.load("utils.ts");
  const state = await utils.getCaffeinationState();
  assert.equal(state.isManaged, false);
  assert.equal(state.externalCount, 1);
  assert.deepEqual(
    { ...state.legacySession },
    {
      pid: 900,
      createdAt: legacyStart,
      endsAt: Date.parse(`${legacyStart} UTC`) + 3600 * 1000,
    },
  );
  assert.equal(h.storage.has(key), false);
  await utils.stopCaffeinate(quiet);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
  const stopped = await utils.stopLegacyCaffeinate(quiet, state.legacySession);
  assert.deepEqual(
    h.fakeProcess.kill.mock.calls.map(({ arguments: args }) => Array.from(args)),
    [[900, "SIGTERM"]],
  );
  assert.equal(stopped.isRunning, false);
  assert.equal(stopped.legacySession, undefined);
});

for (const [name, setup] of [
  [
    "a terminal caffeinate with the same flags",
    (h) => h.addProcess(900, { ...legacyRow, args: "caffeinate -u -dim -t 3600" }),
  ],
  ["a caffeinate with other flags", (h) => h.addProcess(900, { ...legacyRow, args: "/usr/bin/caffeinate -i -t 3600" })],
  ["another user's process", (h) => h.addProcess(900, { ...legacyRow, uid: 502 })],
  ["two matching processes", (h) => (h.addProcess(900, legacyRow), h.addProcess(901, legacyRow))],
  [
    "a process started after this version first ran",
    (h) => {
      h.storage.set("legacySessionCutoff", String(Date.parse(`${legacyStart} UTC`) - 1000));
      h.addProcess(900, legacyRow);
    },
  ],
]) {
  test(`does not offer ${name} as a previous Coffee session`, async () => {
    const h = createHarness();
    setup(h);
    const state = await h.load("utils.ts").getCaffeinationState();
    assert.equal(state.legacySession, undefined);
    assert.ok(state.externalCount >= 1);
  });
}

test("an unreadable command line withholds every previous Coffee session without failing the state read", async () => {
  const h = createHarness();
  h.addProcess(900, legacyRow);
  h.addProcess(901, { ...legacyRow, args: "" });
  const state = await h.load("utils.ts").getCaffeinationState();
  assert.deepEqual([state.legacySession, state.externalCount], [undefined, 2]);
});

test("a previous Coffee session is still offered when another candidate exits before its command line is read", async () => {
  const h = createHarness();
  h.addProcess(900, legacyRow);
  h.addProcess(901, { ...legacyRow, exitedAfterScan: true });
  const state = await h.load("utils.ts").getCaffeinationState();
  assert.equal(state.legacySession?.pid, 900);
});

test("the first run fixes the legacy cutoff so later sessions never qualify", async () => {
  const h = createHarness();
  const utils = h.load("utils.ts");
  await utils.getCaffeinationState();
  const cutoff = Number(h.storage.get("legacySessionCutoff"));
  assert.ok(cutoff > 0);
  await utils.getCaffeinationState();
  assert.equal(Number(h.storage.get("legacySessionCutoff")), cutoff);
});

test("stopping a previous Coffee session rechecks its identity and never signals a replacement", async () => {
  const h = createHarness();
  h.addProcess(900, legacyRow);
  const utils = h.load("utils.ts");
  const { legacySession } = await utils.getCaffeinationState();
  h.table.get(900).createdAt = "Tue Jan 6 10:00:00 2026";
  await assert.rejects(utils.stopLegacyCaffeinate(quiet, legacySession), /no longer running/);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
  assert.ok(h.table.has(900));
});

test("stopping a previous Coffee session reports an unreadable command line instead of saying it ended", async () => {
  const h = createHarness();
  h.addProcess(900, legacyRow);
  const utils = h.load("utils.ts");
  const { legacySession } = await utils.getCaffeinationState();
  h.table.get(900).args = "";
  await assert.rejects(utils.stopLegacyCaffeinate(quiet, legacySession), /Cannot read the macOS process table/);
  assert.equal(h.fakeProcess.kill.mock.callCount(), 0);
});

test("a state read that fails after stopping a previous Coffee session doesn't undo the stop", async (t) => {
  t.mock.method(console, "error", () => {});
  const h = createHarness();
  h.addProcess(900, legacyRow);
  const day = schedule(h, true, "00:00", "23:59");
  const utils = h.load("utils.ts");
  await utils.startCaffeinate(quiet);
  const { legacySession } = await utils.getCaffeinationState();
  h.fakeProcess.kill.mock.mockImplementation((pid) => {
    h.table.delete(pid);
    h.addProcess(950, unreadable);
  });
  const state = await utils.stopLegacyCaffeinate(quiet, legacySession, { pauseRunningSchedule: true });
  assert.equal(h.table.has(900), false);
  assert.equal(state.legacySession, undefined);
  assert.equal(state.isManaged, true);
  assert.equal(JSON.parse(h.storage.get(day)).IsManuallyDecafed, true);
});
