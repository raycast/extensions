const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { EventEmitter } = require("node:events");
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { mock, test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { createHarness, loadSource, makeTempDir } = require("./helpers.cjs");

const { DISPLAY_SLEEP_DECISION, DISPLAY_SLEEP_WATCHER } = loadSource("displaySleep.ts", {});
const quiet = { menubar: false, status: false };
// A PID that can't exist, so kill -0 says caffeinate is gone.
const GONE = "2147483647";
const posixShell = { skip: process.platform === "win32" && "needs /bin/sh" };
const macOS = { skip: process.platform !== "darwin" && "needs osascript" };

// Every stub answers from the current poll's directory, and the sleep stub ends the poll.
const STUBS = {
  // Past the last poll the PID belongs to another process.
  ps: String.raw`n=$(cat "$DIR/n"); [ -d "$DIR/$n" ] || { echo "Thu Jan  1 00:00:00 1970"; exit 0; }
cat "$DIR/lstart"`,
  ioreg: String.raw`n=$(cat "$DIR/n"); printf '  | "HIDIdleTime" = %s000000\n' "$(cat "$DIR/$n/idle")"`,
  pmset: String.raw`n=$(cat "$DIR/n")
case "$*" in
  -g) printf 'Currently in use:\n sleep                1\n displaysleep         %s (display sleep prevented by caffeinate)\n disksleep            10\n' "$(cat "$DIR/$n/limit")" ;;
  displaysleepnow) echo "$n" >> "$DIR/off.log" ;;
  *) exit 1 ;;
esac`,
  osascript: String.raw`n=$(cat "$DIR/n"); echo "$n" >> "$DIR/decided.log"; cat "$DIR/$n/decision"`,
  pgrep: String.raw`n=$(cat "$DIR/n"); echo "$n" >> "$DIR/pgrep.log"; exit "$(cat "$DIR/$n/saver")"`,
  sleep: String.raw`n=$(cat "$DIR/n"); echo "$n $*" >> "$DIR/sleep.log"; echo $((n + 1)) > "$DIR/n"`,
};

// Each step is one poll: the idle time in seconds, the display sleep delay in minutes, what the decision says and
// whether the screen saver runs, with null when pgrep fails.
// The watcher checks that caffeinate still exists, so it watches this test process unless told otherwise.
function runWatcher(steps, { pid = String(process.pid) } = {}) {
  const dir = makeTempDir("coffee-display-sleep-");
  const bin = join(dir, "bin");
  mkdirSync(bin);
  for (const [name, body] of Object.entries(STUBS)) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  }
  writeFileSync(join(dir, "n"), "1");
  writeFileSync(join(dir, "lstart"), "Wed Nov  5 09:15:52 2026\n");
  steps.forEach(({ idle, limit = 1, decision = "sleep", saver = false }, i) => {
    const poll = join(dir, String(i + 1));
    mkdirSync(poll);
    writeFileSync(join(poll, "idle"), `${Math.round(idle * 1000)}\n`);
    writeFileSync(join(poll, "limit"), `${limit}\n`);
    writeFileSync(join(poll, "decision"), `${decision}\n`);
    writeFileSync(join(poll, "saver"), `${{ true: 0, false: 1 }[saver] ?? 3}\n`);
  });
  execFileSync("/bin/sh", ["-c", DISPLAY_SLEEP_WATCHER, "coffee-display-sleep", pid, "Wed Nov 5 09:15:52 2026"], {
    env: { PATH: `${bin}:/usr/bin:/bin`, DIR: dir, COFFEE_DECISION: DISPLAY_SLEEP_DECISION },
    timeout: 10_000,
  });
  const lines = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").trim().split("\n") : []);
  return {
    off: lines("off.log"),
    decided: lines("decided.log"),
    slept: lines("sleep.log"),
    checked: lines("pgrep.log"),
  };
}

test(
  "turns the display off once the delay has passed on the locked screen, and exits with caffeinate",
  posixShell,
  () => {
    const { off, decided, slept } = runWatcher([
      { idle: 30 },
      { idle: 50.5 },
      { idle: 60 },
      { idle: 75 },
      { idle: 90 },
    ]);
    assert.deepEqual(off, ["3"]);
    assert.deepEqual(decided, ["3"]);
    assert.deepEqual(slept, ["1 15", "2 10", "3 15", "4 15", "5 15"]);
  },
);

test("turns the display off again after each further delay without input", posixShell, () => {
  const { off } = runWatcher([{ idle: 60 }, { idle: 75 }, { idle: 105 }, { idle: 120 }, { idle: 135 }]);
  assert.deepEqual(off, ["1", "4"]);
});

test("input starts a new delay before the display is turned off again", posixShell, () => {
  const { off, slept } = runWatcher([{ idle: 60 }, { idle: 5 }, { idle: 50 }, { idle: 60 }]);
  assert.deepEqual(off, ["1", "4"]);
  assert.deepEqual(slept, ["1 15", "2 15", "3 10", "4 15"]);
});

test("keeps the display on while another app keeps it on, and keeps asking", posixShell, () => {
  const { off, decided } = runWatcher([
    { idle: 60, decision: "wait" },
    { idle: 75, decision: "wait" },
    { idle: 90 },
    { idle: 105 },
  ]);
  assert.deepEqual(decided, ["1", "2", "3"]);
  assert.deepEqual(off, ["3"]);
});

test("asks again after each further delay while the screen stays unlocked without input", posixShell, () => {
  const { off, decided, checked } = runWatcher([
    { idle: 60, decision: "unlocked" },
    { idle: 75 },
    { idle: 90 },
    { idle: 105 },
    { idle: 120 },
  ]);
  assert.deepEqual(decided, ["1", "5"]);
  assert.deepEqual(checked, ["2", "3", "4", "5"]);
  assert.deepEqual(off, ["5"]);
});

test("waits the current delay before asking again on the unlocked screen", posixShell, () => {
  const { decided } = runWatcher([
    { idle: 60, decision: "unlocked" },
    { idle: 75, limit: 2 },
    { idle: 150, limit: 2 },
    { idle: 180, limit: 2 },
  ]);
  assert.deepEqual(decided, ["1", "4"]);
});

test("input ends the wait on the unlocked screen", posixShell, () => {
  const { decided } = runWatcher([{ idle: 60, decision: "unlocked" }, { idle: 75 }, { idle: 5 }, { idle: 60 }]);
  assert.deepEqual(decided, ["1", "4"]);
});

test("asks on each poll while the screen saver runs on the unlocked screen", posixShell, () => {
  const { off, decided } = runWatcher([
    { idle: 60, decision: "unlocked" },
    { idle: 75, decision: "unlocked", saver: true },
    { idle: 90, saver: true },
  ]);
  assert.deepEqual(decided, ["1", "2", "3"]);
  assert.deepEqual(off, ["3"]);
});

test("keeps asking on the unlocked screen when it can't tell whether the screen saver runs", posixShell, () => {
  const { decided } = runWatcher([
    { idle: 60, decision: "unlocked" },
    { idle: 75, decision: "unlocked", saver: null },
  ]);
  assert.deepEqual(decided, ["1", "2"]);
});

test("asks again on the next poll when the decision fails", posixShell, () => {
  const { decided } = runWatcher([{ idle: 60, decision: "" }, { idle: 75 }]);
  assert.deepEqual(decided, ["1", "2"]);
});

test("follows the display sleep delay of the current power source, including Never", posixShell, () => {
  const { off, decided } = runWatcher([
    { idle: 70, limit: 2 },
    { idle: 85, limit: 1 },
    { idle: 600, limit: 0 },
  ]);
  assert.deepEqual(off, ["2"]);
  assert.deepEqual(decided, ["2"]);
});

test("doesn't turn the display off once caffeinate has exited", posixShell, () => {
  const { off, decided } = runWatcher([{ idle: 60 }], { pid: GONE });
  assert.deepEqual(decided, ["1"]);
  assert.deepEqual(off, []);
});

const COFFEE = { AssertType: "PreventUserIdleDisplaySleep", AssertLevel: 255 };
const LOCKED = {
  session: { kCGSSessionOnConsoleKey: true, CGSSessionScreenIsLocked: true },
  assertions: { 200: [COFFEE] },
};

// Stands in for the JXA bridge so the whole decision script runs on any platform.
function decideWith(native) {
  const key = (value) => (typeof value === "object" && value !== null ? value.value : value);
  const wrap = (value) => ({
    value,
    isNil: () => value == null,
    objectForKey: (name) => wrap(value[key(name)]),
    get allKeys() {
      return wrap(Object.keys(value));
    },
    get count() {
      return value.length;
    },
    objectAtIndex: (index) => wrap(value[index]),
  });
  const $ = Object.assign((value) => value, {
    CGSessionCopyCurrentDictionary: () => native.session,
    IOPMCopyAssertionsByProcess: (byPid) => {
      byPid[0] = native.assertions;
      return native.assertionError ?? 0;
    },
  });
  const ObjC = { import: () => {}, castRefToObject: wrap, unwrap: (object) => object.value };
  return runInNewContext(`${DISPLAY_SLEEP_DECISION}\nrun(argv);`, { $, ObjC, Ref: () => [], argv: ["200"] });
}

for (const [label, native, decision] of [
  ["the screen is locked and only Coffee keeps the display on", {}, "sleep"],
  ["the screen is unlocked", { session: { kCGSSessionOnConsoleKey: true } }, "unlocked"],
  ["another user is using the Mac", { session: { CGSSessionScreenIsLocked: true } }, "unlocked"],
  ["there is no session", { session: null }, "unlocked"],
  [
    "another app prevents display sleep",
    { assertions: { 200: [COFFEE], 300: [{ AssertType: "PreventUserIdleDisplaySleep", AssertLevel: 255 }] } },
    "wait",
  ],
  [
    "another app holds a NoDisplaySleepAssertion",
    { assertions: { 200: [COFFEE], 300: [{ AssertType: "NoDisplaySleepAssertion", AssertLevel: 255 }] } },
    "wait",
  ],
  [
    "another app only prevents system sleep",
    { assertions: { 200: [COFFEE], 300: [{ AssertType: "PreventUserIdleSystemSleep", AssertLevel: 255 }] } },
    "sleep",
  ],
  [
    "another app's display assertion is released",
    { assertions: { 200: [COFFEE], 300: [{ AssertType: "PreventUserIdleDisplaySleep", AssertLevel: 0 }] } },
    "sleep",
  ],
]) {
  test(`display sleep decision when ${label}: ${decision}`, () => {
    assert.equal(decideWith({ ...LOCKED, ...native }), decision);
  });
}

test("display sleep decision fails, so the watcher retries, when macOS can't report power assertions", () => {
  assert.throws(() => decideWith({ ...LOCKED, assertionError: 1 }), /Cannot read power assertions/);
});

test("decides from this Mac's session", macOS, () => {
  const decision = execFileSync("osascript", ["-l", "JavaScript", "-e", DISPLAY_SLEEP_DECISION, String(process.pid)], {
    encoding: "utf8",
  }).trim();
  assert.match(decision, /^(sleep|wait|unlocked)$/);
});

for (const [platform, preferences, watchers] of [
  ["darwin", { allowDisplaySleepWhenLocked: true }, ["coffee-display-sleep"]],
  [
    "darwin",
    { allowDisplaySleepWhenLocked: true, allowScreenSaver: true },
    ["coffee-screen-saver", "coffee-display-sleep"],
  ],
  ["darwin", { allowDisplaySleepWhenLocked: true, preventDisplay: false }, []],
  ["darwin", { allowDisplaySleepWhenLocked: false }, []],
  ["win32", { allowDisplaySleepWhenLocked: true }, []],
]) {
  test(`display sleep watcher follows Coffee's session on ${platform}: ${JSON.stringify(preferences)}`, async () => {
    const h = createHarness({ platform, preferences });
    const watcher = Object.assign(new EventEmitter(), { unref: mock.fn() });
    h.processes.spawn.mock.mockImplementation((executable) => (executable === "/bin/sh" ? watcher : h.makeChild()));
    await h.load("utils.ts").startCaffeinate(quiet, undefined, "-t 300");
    const calls = h.processes.spawn.mock.calls.map(({ arguments: args }) => args);
    const shells = calls.filter(([executable]) => executable === "/bin/sh");
    assert.deepEqual(
      shells.map(([, args]) => args[2]),
      watchers,
    );
    const started = shells.find(([, args]) => args[2] === "coffee-display-sleep");
    if (!started) return;
    const [, args, options] = started;
    assert.deepEqual(Array.from(args), [
      "-c",
      DISPLAY_SLEEP_WATCHER,
      "coffee-display-sleep",
      "200",
      h.table.get(200).createdAt,
    ]);
    assert.equal(options.detached, true);
    assert.equal(options.env.TZ, "UTC");
    assert.equal(options.env.LC_ALL, "C");
    assert.equal(options.env.COFFEE_DECISION, DISPLAY_SLEEP_DECISION);
  });
}

test("keeps Coffee's session when the display sleep watcher can't start", async (t) => {
  const h = createHarness({ preferences: { allowDisplaySleepWhenLocked: true } });
  const logged = t.mock.method(console, "error", () => {});
  h.processes.spawn.mock.mockImplementation((executable) => {
    if (executable === "/bin/sh") throw Object.assign(new Error("spawn E2BIG"), { code: "E2BIG" });
    return h.makeChild();
  });
  await h.load("utils.ts").startCaffeinate(quiet, undefined, "-t 300");
  assert.equal(h.table.has(200), true);
  assert.equal(JSON.parse(h.storage.get("caffeinationSession")).pid, 200);
  assert.equal(logged.mock.callCount(), 1);
});
