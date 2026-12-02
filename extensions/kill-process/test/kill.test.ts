import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildCheckScript,
  buildElevatedKillScript,
  buildElevationScript,
  buildKillScript,
  isDifferentProcess,
  ELEVATION_DECLINED_EXIT_CODE,
  isCriticalProcess,
  isValidProcessId,
  killElevatedOnWindows,
  killOnWindows,
  parseKillReport,
  ScriptRunner,
} from "../src/utils/kill";

const report = (value: Record<string, unknown>) => JSON.stringify(value);

/** Records every script it is given and answers them in order. */
function runner(...answers: { exitCode?: number; stdout?: string }[]) {
  const calls: { script: string; environment?: Record<string, string> }[] = [];
  const run: ScriptRunner = async (script, environment) => {
    const answer = answers[calls.length] ?? {};
    calls.push({ script, environment });
    return { exitCode: answer.exitCode ?? 0, stdout: answer.stdout ?? "" };
  };
  return { run, calls };
}

test("writes targets into the script as an id and a creation time, nothing else", () => {
  const script = buildKillScript({
    targets: [{ id: 10, startedAt: "639310553570514470" }, { id: 11 }],
    force: false,
    tree: true,
    notRespondingIds: [11],
  });

  assert.match(script, /\$targets = @\(@\{ id = 10; start = '639310553570514470' \}, @\{ id = 11; start = '' \}\)/);
  assert.match(script, /\$frozenIds = @\(11\)/);
  assert.match(script, /\$force = \$false/);
  assert.match(script, /\$tree = \$true/);
});

test("refuses targets that are not plain numbers", () => {
  const bad = [
    { id: 0 },
    { id: -1 },
    { id: 10.5 },
    { id: Number.NaN },
    { id: 10, startedAt: "1'; Stop-Computer; '" },
    { id: 10, startedAt: "12a" },
  ];

  for (const target of bad) {
    assert.throws(() => buildKillScript({ targets: [target], force: true }), JSON.stringify(target));
    assert.throws(() => buildCheckScript([target]), JSON.stringify(target));
    assert.throws(() => buildElevatedKillScript([target]), JSON.stringify(target));
  }
  assert.throws(() => buildKillScript({ targets: [], force: true }));
  assert.throws(() => buildKillScript({ targets: [{ id: 10 }], force: true, notRespondingIds: [1.5] }));
});

test("never puts a process name into script text", async () => {
  // Names with quotes of any kind or wildcard characters must not be able to change the script.
  for (const name of ["O’Brien", "Agent[1]", "a'; Stop-Computer; '", 'x" $(calc)']) {
    const { run, calls } = runner({ stdout: report({ found: 0, asked: null, forced: false, survivors: null }) });
    await killOnWindows({ name, force: true }, run);

    assert.equal(calls[0].script.includes(name), false, name);
    assert.deepEqual(calls[0].environment, { KILL_PROCESS_NAME: name });
    assert.match(calls[0].script, /\$name = \$env:KILL_PROCESS_NAME/);
  }
  assert.throws(() => buildKillScript({ name: "  ", force: true }));
});

test("compares a name literally, with and without its extension", () => {
  const script = buildKillScript({ name: "node", force: true });

  // -eq compares text; Get-Process -Name would treat brackets as a pattern.
  assert.match(script, /\(\$process\.Name -replace '\\\.\[\^\.\]\*\$', ''\) -eq \$name -or \$process\.Name -eq \$name/);
  assert.doesNotMatch(script, /Get-Process -Name/);
});

test("checks the creation time of every target before acting on it", () => {
  const script = buildKillScript({ targets: [{ id: 10, startedAt: "5" }], force: true });
  assert.match(script, /if \(\$target\.start -ne '' -and \$start -ne \$target\.start\) \{ continue \}/);

  const elevated = buildElevatedKillScript([{ id: 10, startedAt: "5" }]);
  assert.match(elevated, /if \(\$target\.start -eq '' -or \$start -eq \$target\.start\)/);
});

test("asks windows to close only when the kill is not forced", () => {
  const graceful = buildKillScript({ targets: [{ id: 10 }], force: false });
  const forced = buildKillScript({ targets: [{ id: 10 }], force: true });

  assert.match(graceful, /if \(-not \$force\) \{/);
  assert.match(graceful, /\$force = \$false/);
  assert.match(forced, /\$force = \$true/);
});

test("reports killed when nothing is left", () => {
  assert.deepEqual(parseKillReport(report({ found: 2, asked: [10], forced: true, survivors: [] })), {
    outcome: "killed",
    survivors: [],
    forced: true,
  });
  // PowerShell writes an empty list as null.
  assert.equal(parseKillReport(report({ found: 1, asked: null, forced: false, survivors: null })).outcome, "killed");
});

test("reports not found when no target exists any more, or no process has the name", () => {
  assert.deepEqual(parseKillReport(report({ found: 0, asked: null, forced: false, survivors: null })), {
    outcome: "not-found",
    survivors: [],
    forced: false,
  });
});

test("reports still running when an app that was asked to close stayed open", () => {
  // 10 owns the window; helper 11 is alive too, but nothing was forced.
  const result = parseKillReport(
    report({
      found: 2,
      asked: 10,
      forced: false,
      survivors: [
        { id: 10, start: "100" },
        { id: 11, start: "110" },
      ],
    }),
  );

  assert.equal(result.outcome, "still-running");
  assert.deepEqual(result.survivors, [
    { id: 10, startedAt: "100" },
    { id: 11, startedAt: "110" },
  ]);
});

test("reports access denied when a forced kill left something alive", () => {
  // One survivor arrives as a bare object rather than a list.
  const result = parseKillReport(report({ found: 2, asked: [10], forced: true, survivors: { id: 11, start: "" } }));

  assert.deepEqual(result, { outcome: "access-denied", survivors: [{ id: 11, startedAt: "" }], forced: true });
});

test("fails loudly when the script did not report", () => {
  assert.throws(() => parseKillReport(""));
  assert.throws(() => parseKillReport("taskkill : not recognized"));
  assert.throws(() => parseKillReport(report({ survivors: [] })));
});

test("passes the report of the kill script on, and no name when killing by id", async () => {
  const { run, calls } = runner({ stdout: report({ found: 1, asked: null, forced: true, survivors: null }) });

  assert.equal((await killOnWindows({ targets: [{ id: 10, startedAt: "5" }], force: true }, run)).outcome, "killed");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].environment, undefined);
});

test("runs the elevated kill inside the administrator prompt and then looks at what is left", async () => {
  const targets = [{ id: 10, startedAt: "5" }];
  const { run, calls } = runner({ exitCode: 0 }, { stdout: report({ found: 1, forced: true, survivors: null }) });

  assert.deepEqual(await killElevatedOnWindows(targets, run), { outcome: "killed", survivors: [], forced: true });
  assert.match(calls[0].script, /-Verb RunAs/);
  assert.match(calls[0].script, /-EncodedCommand/);
  assert.doesNotMatch(calls[1].script, /taskkill/, "the follow-up only looks");

  // What travels through the prompt is the short elevated script, creation time check included.
  const encoded = calls[0].script.match(/'-EncodedCommand','([A-Za-z0-9+/=]+)'/)?.[1] ?? "";
  assert.equal(Buffer.from(encoded, "base64").toString("utf16le"), buildElevatedKillScript(targets));
});

test("reports cancelled when the administrator prompt was declined, without looking further", async () => {
  const targets = [{ id: 10, startedAt: "5" }];
  const { run, calls } = runner({ exitCode: ELEVATION_DECLINED_EXIT_CODE });

  assert.deepEqual(await killElevatedOnWindows(targets, run), {
    outcome: "cancelled",
    survivors: targets,
    forced: true,
  });
  assert.equal(calls.length, 1);
});

test("reports access denied when even an elevated kill leaves the process running", async () => {
  const { run } = runner(
    { exitCode: 0 },
    { stdout: report({ found: 1, forced: true, survivors: [{ id: 10, start: "5" }] }) },
  );

  assert.equal((await killElevatedOnWindows([{ id: 10, startedAt: "5" }], run)).outcome, "access-denied");
});

test("does not call a prompt that failed to open a refusal", async () => {
  const { run } = runner({ exitCode: 1 });
  await assert.rejects(killElevatedOnWindows([{ id: 10 }], run));
});

test("keeps the command line of an elevated kill of a large app within what Windows accepts", () => {
  const targets = Array.from({ length: 60 }, (_, index) => ({ id: 40_000 + index, startedAt: "639310553570514470" }));
  const commandLine = Buffer.from(buildElevationScript(targets), "utf16le").toString("base64");

  assert.ok(commandLine.length < 30_000, `${commandLine.length} characters`);
});

test("accepts only positive whole numbers as process ids", () => {
  assert.equal(isValidProcessId(1), true);
  assert.equal(isValidProcessId(0), false);
  assert.equal(isValidProcessId(-1), false);
  assert.equal(isValidProcessId(1.5), false);
  assert.equal(isValidProcessId("12"), false);
  assert.equal(isValidProcessId(undefined), false);
});

test("knows the processes whose death takes the session or the system down", () => {
  assert.equal(isCriticalProcess("csrss", "win32"), true);
  assert.equal(isCriticalProcess("LSASS.exe", "win32"), true);
  assert.equal(isCriticalProcess("svchost", "win32"), true);
  assert.equal(isCriticalProcess("dwm", "win32"), false);
  assert.equal(isCriticalProcess("explorer", "win32"), false);
  assert.equal(isCriticalProcess("WindowServer", "darwin"), true);
  assert.equal(isCriticalProcess("launchd", "darwin"), true);
  assert.equal(isCriticalProcess("csrss", "darwin"), false);
});

test("counts a window as asked to close only when the request was accepted", () => {
  const script = buildKillScript({ targets: [{ id: 10 }], force: false });
  // A refused request (an elevated app, for one) must not read as "asked and still open".
  assert.match(script, /\$LASTEXITCODE -eq 0\) \{ \$asked \+= \$id \}/);
  assert.doesNotMatch(script, /Out-Null\s*\n\s*\$asked \+= \$id/);
});

test("tells a confirmed process from another one that was given its id", () => {
  assert.equal(isDifferentProcess("100", "100"), false);
  assert.equal(isDifferentProcess("100", "200"), true);
  // Without a creation time on either side there is nothing to compare.
  assert.equal(isDifferentProcess(undefined, "200"), false);
  assert.equal(isDifferentProcess("", "200"), false);
  assert.equal(isDifferentProcess("100", undefined), false);
  assert.equal(isDifferentProcess("100", ""), false);
});
