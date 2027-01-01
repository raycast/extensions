import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { countLiveSessions } from "../src/lib/live";
import { liveResponse, liveSession, searchHit, sessionMeta } from "./fixtures";
import { type CommandMode, LaunchType, clearCaches, environment, preferences } from "./raycast-api";

const MINUTE = 60_000;
const THIS_MAC = "11111111-aaaa-4aaa-8aaa-111111111111";
const LAPTOP = "22222222-bbbb-4bbb-8bbb-222222222222";
const ofThisMac = { machineId: THIS_MAC, machineName: "This Mac" };
const ofLaptop = { machineId: LAPTOP, machineName: "Laptop" };
const project = { id: "p1", displayName: "Project One" };
const sources = [
  { ...ofThisMac, isLocal: true, cwd: "/a" },
  { ...ofLaptop, isLocal: false, cwd: "/b" },
];

const directory = mkdtempSync(join(tmpdir(), "claudescope-raycast-"));
let runs = 0;

/** What the fake `claudescope <command>` prints, and the code it exits with. */
function answer(command: string, output: unknown, exitCode = 0): void {
  writeFileSync(join(directory, `${command}.out`), typeof output === "string" ? output : JSON.stringify(output));
  writeFileSync(join(directory, `${command}.exit`), String(exitCode));
}

function executable(path: string, script: string): void {
  writeFileSync(path, `#!/bin/sh\ndir='${directory}'\n${script}`, { mode: 0o755 });
}

/** The folder of the fake `claudescope`, as the login shell's PATH names it. */
function loginFolder(name: string): string {
  const folder = join(directory, name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(directory, "login-path"), `${folder}:${join(directory, "login-only")}:/usr/bin:/bin`);
  return folder;
}

function log(name: string): string[] {
  const path = join(directory, name);
  return existsSync(path) ? readFileSync(path, "utf8").trim().split("\n") : [];
}

const shellRuns = () => log("shell-runs").length;

/** Each run of a command is a new process in Raycast, so it gets a fresh module. */
async function newRun(
  commandMode: CommandMode = "view",
  launchType = LaunchType.UserInitiated,
): Promise<typeof import("../src/lib/claudescope")> {
  Object.assign(environment, { commandMode, launchType });
  runs += 1;
  return import(`../src/lib/claudescope.ts?run=${runs}`);
}

async function menuBarRun(launchType = LaunchType.Background) {
  return (await newRun("menu-bar", launchType)).listLiveSessions(undefined, false);
}

// Written once: macOS checks each new executable on its first run, which takes longer than a test.
before(() => {
  executable(
    join(directory, "shell"),
    `echo run >> "$dir/shell-runs"\nPATH=$(cat "$dir/login-path") exec /bin/sh -c "$2"`,
  );
  executable(
    join(loginFolder("bin"), "claudescope"),
    [
      'echo "$*" >> "$dir/calls"',
      'echo "$PATH" >> "$dir/paths"',
      'echo "start $1" >> "$dir/order"',
      '[ -f "$dir/slow" ] && sleep 0.1',
      'cat "$dir/$1.out"',
      'echo "end $1" >> "$dir/order"',
      'exit "$(cat "$dir/$1.exit")"',
    ].join("\n"),
  );
  // HOME and CLAUDESCOPE_HOME keep the user's data out of reach should a test ever find the real executable.
  Object.assign(process.env, { SHELL: join(directory, "shell"), HOME: directory, CLAUDESCOPE_HOME: directory });
});

beforeEach(() => {
  clearCaches();
  loginFolder("bin");
  delete preferences.executablePath;
  for (const name of ["shell-runs", "calls", "paths", "order", "slow"]) rmSync(join(directory, name), { force: true });
  answer("version", "0.36.0");
  answer("projects", [{ ...project, sources }]);
  answer("live", liveResponse());
});

after(() => rmSync(directory, { recursive: true, force: true }));

test("search accepts an older ClaudeScope that sends no match count", async () => {
  answer("version", "0.17.0");
  answer("projects", [project]);
  answer("search", { sessions: [searchHit("old"), { ...searchHit("new"), matchCount: 12 }] });
  const hits = await (await newRun()).searchTranscripts("query");
  assert.deepEqual(
    hits.map((hit) => hit.matchCount),
    [undefined, 12],
  );
});

test("search and recent sessions name the machine of synced sessions only", async () => {
  answer("search", {
    sessions: [
      { ...searchHit("a"), ...ofLaptop },
      { ...searchHit("b"), ...ofThisMac },
    ],
  });
  answer("sessions", [
    { ...sessionMeta("a"), ...ofLaptop },
    { ...sessionMeta("b"), ...ofThisMac },
  ]);
  const { searchTranscripts, listRecentSessions } = await newRun();
  const names = (items: { syncedFrom?: string }[]) => items.map((item) => item.syncedFrom);
  assert.deepEqual(names(await searchTranscripts("query")), ["Laptop", undefined]);
  assert.deepEqual(names(await listRecentSessions()), ["Laptop", undefined]);
});

const brokenProjects: [string, unknown, number][] = [
  ["fails", "", 1],
  ["prints no JSON", "Indexing…", 0],
  ["sends malformed sources", [{ ...project, sources: [{ machineId: 7 }] }], 0],
];
for (const [what, output, exitCode] of brokenProjects) {
  test(`search and recent sessions survive when the projects call ${what}`, async () => {
    answer("projects", output, exitCode);
    answer("search", { sessions: [{ ...searchHit("a"), ...ofLaptop }] });
    answer("sessions", [{ ...sessionMeta("a"), ...ofLaptop }]);
    const { searchTranscripts, listRecentSessions } = await newRun();
    const [hit] = await searchTranscripts("query");
    const [session] = await listRecentSessions();
    assert.deepEqual([hit.sessionId, hit.syncedFrom], ["a", undefined]);
    assert.deepEqual([session.id, session.syncedFrom], ["a", undefined]);

    answer("projects", [{ ...project, sources }]);
    assert.equal((await searchTranscripts("query"))[0].syncedFrom, "Laptop", "the failure is not remembered");
  });
}

test("recent sessions run one claudescope call at a time, as each can start the daemon", async () => {
  writeFileSync(join(directory, "slow"), "");
  answer("sessions", [{ ...sessionMeta("a"), ...ofLaptop }]);
  await (await newRun()).listRecentSessions();
  const order = log("order").filter((line) => !line.endsWith(" version"));
  assert.deepEqual(order, ["start sessions", "end sessions", "start projects", "end projects"]);
});

test("recent sessions do not ask for projects when no session names a machine", async () => {
  answer("sessions", [sessionMeta("a")]);
  const [session] = await (await newRun()).listRecentSessions();
  assert.deepEqual([session.id, session.syncedFrom], ["a", undefined]);
  assert.ok(!log("calls").some((call) => call.startsWith("projects")));
});

test("live asks for full texts only for the list, and never runs a command that starts the daemon", async () => {
  await (await newRun()).listLiveSessions();
  await menuBarRun();
  const calls = log("calls").filter((call) => call !== "version");
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.startsWith("live ")));
  assert.deepEqual(
    calls.map((call) => call.split(" ").includes("--full")),
    [true, false],
  );
});

test("a live state of a newer ClaudeScope is not counted", async () => {
  answer("live", { ...liveResponse(), sessions: [{ ...liveSession("a", "idle"), state: "paused" }] });
  const response = await menuBarRun();
  assert.equal(countLiveSessions(response, Date.now()), null);
});

test("the menu bar reuses the executable and PATH of the login shell for an hour", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1) });
  await (await newRun()).listLiveSessions();
  t.mock.timers.tick(59 * MINUTE);
  for (const launchType of [LaunchType.Background, LaunchType.UserInitiated]) {
    await menuBarRun(launchType);
    assert.equal(shellRuns(), 1, launchType);
    assert.ok(log("paths").at(-1)?.split(":").includes(join(directory, "login-only")));
  }

  // 61 minutes after the shell ran: reusing the answer did not extend its hour.
  t.mock.timers.tick(2 * MINUTE);
  await menuBarRun();
  assert.equal(shellRuns(), 2);
});

test("every other command asks the login shell again and stores the new answer", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1) });
  await menuBarRun();
  t.mock.timers.tick(50 * MINUTE);
  await (await newRun("view")).listLiveSessions();
  await (await newRun("no-view", LaunchType.Background)).listLiveSessions();
  assert.equal(shellRuns(), 3);
  t.mock.timers.tick(50 * MINUTE);
  await menuBarRun();
  assert.equal(shellRuns(), 3);
});

test("a stored executable that is gone is not used", async (t) => {
  const installed = join(directory, "bin", "claudescope");
  await (await newRun()).listLiveSessions();
  const moved = join(loginFolder("moved"), "claudescope");
  renameSync(installed, moved);
  t.after(() => renameSync(moved, installed));
  await menuBarRun();
  assert.equal(shellRuns(), 2);
  assert.equal(log("calls").filter((call) => call.startsWith("live ")).length, 2);
});

test("the stored login shell answer is kept while ClaudeScope is stopped, busy or indexing", async () => {
  const failures: [string, number, string][] = [
    ["", 3, "not-running"],
    ["", 4, "not-responding"],
    ["HTTP 503", 1, "indexing"],
  ];
  for (const [output, exitCode, kind] of failures) {
    answer("live", output, exitCode);
    await assert.rejects(menuBarRun(), { kind });
  }
  await assert.rejects(menuBarRun());
  assert.equal(shellRuns(), 1);
});

test("the stored login shell answer is dropped after an unknown failure", async () => {
  answer("live", "", 1);
  await assert.rejects(menuBarRun(), { kind: "command" });
  answer("live", liveResponse());
  await menuBarRun();
  assert.equal(shellRuns(), 2);
});

test("the menu bar sees a ClaudeScope that was installed after it was missing", async () => {
  loginFolder("empty");
  await assert.rejects(menuBarRun(), { kind: "missing" });
  loginFolder("bin");
  await menuBarRun();
  assert.equal(shellRuns(), 2);
});

test("the menu bar sees a ClaudeScope that replaced one that was too old", async () => {
  answer("version", "0.26.9");
  await assert.rejects(menuBarRun(), { kind: "incompatible" });
  answer("version", "0.27.0");
  await menuBarRun();
  assert.equal(shellRuns(), 2);
});

test("a wrong configured path does not drop the stored login shell answer", async () => {
  await menuBarRun();
  preferences.executablePath = join(directory, "nowhere", "claudescope");
  await assert.rejects(menuBarRun(), { kind: "missing" });
  delete preferences.executablePath;
  await menuBarRun();
  assert.equal(shellRuns(), 1);
});
