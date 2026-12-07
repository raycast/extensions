import * as assert from "node:assert/strict";
import { test } from "node:test";
import { ELEVATED_TIMEOUT_EXIT_CODE, ELEVATION_DECLINED_EXIT_CODE, ScriptRunner } from "../src/utils/kill";
import {
  buildServiceControlScript,
  buildServiceLookupScript,
  buildServiceStatusScript,
  controlService,
  findOwningService,
  getAncestry,
  getRestoreMode,
  getServiceControl,
  hashServicePath,
  parseServices,
  parseServiceStatuses,
  pickOwningService,
  readServiceStatuses,
  WindowsService,
} from "../src/utils/windows-services";

const PATH = String.raw`"C:\Program Files\Oculus\Support\oculus-runtime\OVRServiceLauncher.exe" -start`;

const service = (overrides: Partial<WindowsService> = {}): WindowsService => ({
  name: "OVRService",
  displayName: "Oculus VR Runtime Service",
  processId: 200,
  processStartedAt: "1000",
  startMode: "Automatic",
  isRunning: true,
  hasOwnProcess: true,
  path: PATH,
  isPartOfWindows: false,
  runningDependents: [],
  ...overrides,
});

const target = { name: "OVRService", pathHash: hashServicePath(PATH) };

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

const status = (state: string, startMode: string, delayed = false) =>
  JSON.stringify({ services: { name: "OVRService", exists: true, state, startMode, delayed } });
const missing = JSON.stringify({ services: { name: "OVRService", exists: false } });

/** The elevated script is carried, encoded, inside the wrapper that asks for administrator rights. */
function elevatedScript(wrapper: string): string {
  const encoded = /'-EncodedCommand','([A-Za-z0-9+/=]+)'/.exec(wrapper)?.[1];
  assert.ok(encoded, "the wrapper carries an encoded script");
  return Buffer.from(encoded, "base64").toString("utf16le");
}

test("lists a process and the processes that started it, nearest first", () => {
  const parentById = new Map([
    [300, 200],
    [200, 100],
    [100, 4],
  ]);

  assert.deepEqual(getAncestry(300, parentById), [300, 200, 100, 4]);
  assert.deepEqual(getAncestry(999, parentById), [999]);
});

test("ends the chain at a parent id that was given to a younger process", () => {
  const parentById = new Map([
    [300, 200],
    [200, 100],
  ]);
  // 200 was created after 300, so it cannot have started it: the real parent is gone.
  const startedAtById = new Map<number, string | undefined>([
    [300, "5000"],
    [200, "9000"],
    [100, "1000"],
  ]);

  assert.deepEqual(getAncestry(300, parentById, startedAtById), [300]);
  assert.deepEqual(
    getAncestry(300, parentById, new Map([[300, "5000"]])),
    [300, 200, 100],
    "unknown times are trusted",
  );
});

test("does not loop when process ids point at each other", () => {
  const parentById = new Map([
    [10, 20],
    [20, 10],
  ]);

  assert.deepEqual(getAncestry(10, parentById), [10, 20]);
});

test("asks Windows only about the given process ids", () => {
  assert.match(buildServiceLookupScript([300, 200]), /-Filter 'ProcessId = 300 OR ProcessId = 200'/);
  assert.throws(() => buildServiceLookupScript([]));
  assert.throws(() => buildServiceLookupScript([0]));
  assert.throws(() => buildServiceLookupScript([1.5]));
});

test("reads services as Windows reports them", () => {
  const stdout = JSON.stringify({
    services: {
      name: "OVRService",
      displayName: "Oculus VR Runtime Service",
      pid: 200,
      start: "639317678188360080",
      startMode: "Auto",
      delayed: true,
      state: "Running",
      type: "Own Process",
      path: "C:\\Oculus\\OVRServiceLauncher.exe",
      windows: false,
      dependents: "Oculus Helper",
    },
  });

  assert.deepEqual(parseServices(stdout), [
    {
      name: "OVRService",
      displayName: "Oculus VR Runtime Service",
      processId: 200,
      processStartedAt: "639317678188360080",
      startMode: "Delayed",
      isRunning: true,
      hasOwnProcess: true,
      path: "C:\\Oculus\\OVRServiceLauncher.exe",
      isPartOfWindows: false,
      runningDependents: ["Oculus Helper"],
    },
  ]);
  assert.deepEqual(parseServices(JSON.stringify({ services: null })), []);
  assert.throws(() => parseServices("Get-CimInstance : Access denied"));
});

test("treats a service as part of Windows unless Windows itself said it is not", () => {
  const read = (windows: unknown) =>
    parseServices(
      JSON.stringify({ services: [{ name: "A", pid: 1, state: "Running", type: "Own Process", windows }] }),
    )[0].isPartOfWindows;

  assert.equal(read(false), false);
  assert.equal(read(true), true);
  assert.equal(read(null), true);
  assert.equal(read(undefined), true);
});

test("a paused or stopping service still owns its process", () => {
  const read = (state: string) =>
    parseServices(JSON.stringify({ services: [{ name: "A", pid: 1, state, type: "Own Process" }] }))[0].isRunning;

  assert.equal(read("Running"), true);
  assert.equal(read("Paused"), true);
  assert.equal(read("Stop Pending"), true);
  assert.equal(read("Stopped"), false);
});

test("decides about the Windows folder in Windows, against the folder it really runs from", () => {
  const script = buildServiceLookupScript([200]);

  assert.ok(script.includes("GetFullPath($env:SystemRoot)"));
  assert.ok(script.includes("windows = (Test-PartOfWindows"));
  assert.doesNotMatch(script, /:\\+windows/i, "no folder name is assumed");
  // What cannot be resolved to a file on a drive counts as part of Windows.
  assert.ok(script.includes("catch { return $true }"));
});

test("picks the service of the nearest ancestor that runs one", () => {
  const launcher = service({ processId: 200 });
  const outer = service({ name: "Outer", processId: 100 });

  assert.equal(pickOwningService([outer, launcher], [300, 200, 100])?.name, "OVRService");
  assert.equal(pickOwningService([outer, launcher], [100])?.name, "Outer");
  assert.equal(pickOwningService([launcher], [300, 999]), undefined);
  assert.equal(pickOwningService([service({ isRunning: false })], [200]), undefined, "a stopped service runs nothing");
});

test("does not take a service whose process only reused an ancestor's id", () => {
  const stranger = service({ name: "Stranger", processId: 200, processStartedAt: "9999" });
  const listed = new Map<number, string | undefined>([[200, "1000"]]);

  assert.equal(pickOwningService([stranger], [300, 200], listed), undefined);
  assert.equal(pickOwningService([service()], [300, 200], listed)?.name, "OVRService");
  // Without a creation time on one side there is nothing to compare.
  assert.equal(pickOwningService([stranger], [300, 200], new Map())?.name, "Stranger");
  assert.equal(pickOwningService([service({ processStartedAt: "" })], [300, 200], listed)?.name, "OVRService");
});

test("marks a service as sharing its process when the process hosts several", () => {
  const shared = [service({ name: "A", processId: 50 }), service({ name: "B", processId: 50 })];

  assert.equal(pickOwningService(shared, [60, 50])?.hasOwnProcess, false);
});

test("finds the owning service with one question to Windows", async () => {
  const answer = {
    stdout: JSON.stringify({
      services: [
        {
          name: "OVRService",
          pid: 200,
          start: "1000",
          startMode: "Auto",
          state: "Running",
          type: "Own Process",
          path: "x",
          windows: false,
        },
      ],
    }),
  };
  const { run, calls } = runner(answer, answer);

  assert.equal((await findOwningService([300, 200], new Map(), run))?.name, "OVRService");
  assert.equal(calls.length, 1);
  assert.equal(
    await findOwningService([300, 200], new Map([[200, "2000"]]), run),
    undefined,
    "another process has the id now",
  );
  assert.equal(await findOwningService([], new Map(), run), undefined);
});

test("offers only services with a process of their own, outside Windows, that nothing running needs", () => {
  assert.equal(getServiceControl(service()), "allowed");
  assert.equal(getServiceControl(service({ hasOwnProcess: false })), "shared-process");
  assert.equal(getServiceControl(service({ isPartOfWindows: true })), "part-of-windows");
  assert.equal(getServiceControl(service({ path: "" })), "part-of-windows", "an unknown location is not trusted");
  assert.equal(getServiceControl(service({ name: "Bad'Name" })), "unsupported-name");
  assert.equal(getServiceControl(service({ runningDependents: ["Other Service"] })), "needed-by-others");
});

/** Every double-quoted PowerShell string in a script; inside those, `$` is expanded. */
function expandableStrings(script: string): string[] {
  return script.match(/"[^"\n]*"/g) ?? [];
}

test("puts the service name into the elevated script once, as a literal that PowerShell never expands", () => {
  // `$` and parentheses are legal in service names (SQL Server instances), and inside a
  // double-quoted string they would be expanded, or run, with administrator rights.
  for (const name of ["OVRService", "Adobe Update (x86)", "svc_1.2-beta", "MSSQL$SQLEXPRESS", "$(Stop-Computer)"]) {
    for (const action of ["stop", "disable", "enable"] as const) {
      const script = buildServiceControlScript({ name, pathHash: target.pathHash }, action);

      assert.equal(script.split(name).length - 1, 1, `${name}: written exactly once (${action})`);
      assert.ok(script.includes(`$name = '${name}'`), `${name}: as a single-quoted literal (${action})`);
      for (const text of expandableStrings(script)) {
        assert.ok(!text.includes(name), `${name}: not inside the expandable string ${text} (${action})`);
      }
    }
  }
});

test("writes a service name into the elevated script only when it cannot change the script", () => {
  for (const name of ["a'b", "a`b", 'a"b', "a;b", "a*b", "a[b]", "a\\b", "a\nb", "", "x".repeat(257)]) {
    assert.throws(() => buildServiceControlScript({ name }, "stop"), JSON.stringify(name));
  }
  assert.throws(() => buildServiceControlScript({ name: "OVRService", pathHash: "'; Remove-Item x; '" }, "stop"));
});

test("the elevated script checks the service again before it changes anything", () => {
  for (const action of ["stop", "disable", "enable"] as const) {
    const script = buildServiceControlScript(target, action, "Automatic");
    const lastCheck = script.lastIndexOf("exit 32");
    const firstChange = Math.min(
      ...["sc.exe", "Stop-Service", "Start-Service"].map((word) => script.indexOf(word)).filter((at) => at >= 0),
    );

    assert.ok(script.includes(`Get-CimInstance Win32_Service -Filter ('Name = ''' + $name + '''')`));
    assert.ok(script.includes(`if ($hash -ne '${target.pathHash}') { exit 32 }`), "same executable as confirmed");
    assert.ok(script.includes("ServiceType -ne 'Own Process' -or (Test-PartOfWindows"));
    assert.ok(lastCheck >= 0 && lastCheck < firstChange, `${action}: identity is checked before the first change`);
  }
});

test("never forces a stop, and refuses when a running service depends on this one", () => {
  for (const action of ["stop", "disable"] as const) {
    const script = buildServiceControlScript(target, action);
    assert.doesNotMatch(script, /-Force/);
    assert.match(script, /DependentServices[^\n]+exit 33/);
    assert.ok(script.indexOf("exit 33") < script.indexOf("Stop-Service"));
  }
  const disable = buildServiceControlScript(target, "disable");
  assert.ok(
    disable.indexOf("exit 33") < disable.indexOf("sc.exe"),
    "dependents are checked before the start mode changes",
  );
});

test("stops at the first step that fails and says which one", () => {
  const disable = buildServiceControlScript(target, "disable");
  assert.match(disable, /config \$name start= disabled \| Out-Null\s+if \(\$LASTEXITCODE -ne 0\) \{ exit 34 \}/);
  assert.ok(
    disable.indexOf("exit 34") < disable.indexOf("Stop-Service"),
    "a failed config does not go on to stop the service",
  );
  assert.ok(disable.includes("try { Stop-Service -Name $name -NoWait } catch { exit 35 }"));

  const enable = buildServiceControlScript(target, "enable", "Delayed");
  assert.ok(enable.includes("StartMode -ne 'Disabled') { exit 36 }"));
  assert.match(enable, /start= delayed-auto/);
  assert.ok(enable.indexOf("exit 34") < enable.indexOf("Start-Service"));
  assert.ok(enable.includes("try { Start-Service -Name $name } catch { exit 37 }"));
});

test("restores a start mode sc cannot express as manual", () => {
  assert.equal(getRestoreMode("Automatic"), "Automatic");
  assert.equal(getRestoreMode("Delayed"), "Delayed");
  assert.equal(getRestoreMode("Manual"), "Manual");
  assert.equal(getRestoreMode("Disabled"), "Manual");
  assert.equal(getRestoreMode("Other"), "Manual");
  assert.match(buildServiceControlScript(target, "enable", "Disabled"), /start= demand/);
});

test("an old record without a path hash still gets the scope checks", () => {
  const script = buildServiceControlScript({ name: "OVRService" }, "enable", "Manual");

  assert.doesNotMatch(script, /SHA256/);
  assert.ok(script.includes("ServiceType -ne 'Own Process' -or (Test-PartOfWindows"));
});

test("reads how services are set up now", () => {
  assert.deepEqual(parseServiceStatuses(status("Running", "Auto", true)), [
    { name: "OVRService", exists: true, startMode: "Delayed", isRunning: true },
  ]);
  assert.deepEqual(parseServiceStatuses(status("Stopped", "Disabled")), [
    { name: "OVRService", exists: true, startMode: "Disabled", isRunning: false },
  ]);
  assert.deepEqual(parseServiceStatuses(missing), [
    { name: "OVRService", exists: false, startMode: "Other", isRunning: false },
  ]);
  assert.deepEqual(parseServiceStatuses(JSON.stringify({ services: null })), []);
  assert.throws(() => parseServiceStatuses("Cannot find any service"));
  assert.throws(() => parseServiceStatuses("{}"));
});

test("asks about several services at once and never about a name it cannot write", async () => {
  const { run, calls } = runner({ stdout: JSON.stringify({ services: [] }) });

  await readServiceStatuses(["OVRService", "bad'name", "Other Svc"], 0, run);
  assert.equal(calls[0].environment?.KILL_PROCESS_SERVICE, "OVRService|Other Svc");
  assert.doesNotMatch(calls[0].script, /OVRService/, "names travel in the environment, not in the script");

  assert.deepEqual(await readServiceStatuses(["bad'name"], 0, run), []);
  assert.equal(calls.length, 1, "nothing to ask about, nothing is run");
});

test("waits for the stop only as long as it is told to", () => {
  assert.match(buildServiceStatusScript(15000), /AddMilliseconds\(15000\)/);
  assert.match(buildServiceStatusScript(), /AddMilliseconds\(0\)/);
  assert.match(buildServiceStatusScript(-5), /AddMilliseconds\(0\)/);
});

test("stops a service through the administrator prompt and verifies it", async () => {
  const { run, calls } = runner({ exitCode: 0 }, { stdout: status("Stopped", "Auto") });

  assert.deepEqual(await controlService(target, "stop", "Automatic", run), {
    outcome: "done",
    startMode: "Automatic",
    isRunning: false,
  });
  assert.match(calls[0].script, /-Verb RunAs/);
  assert.match(calls[0].script, /WaitForExit\(45000\)/, "the elevated script gets a time limit");
  assert.match(calls[0].script, /exit \$helper\.ExitCode/, "and its exit code comes back");
  assert.ok(elevatedScript(calls[0].script).includes("$name = 'OVRService'"));
  assert.ok(elevatedScript(calls[0].script).includes("Stop-Service -Name $name -NoWait"));
  assert.match(calls[1].script, /AddMilliseconds\(15000\)/);
  assert.equal(calls[1].environment?.KILL_PROCESS_SERVICE, "OVRService");
});

test("reports a service that Windows would not stop as unchanged", async () => {
  const refused = runner({ exitCode: 35 }, { stdout: status("Running", "Auto") });
  assert.deepEqual(await controlService(target, "stop", "Automatic", refused.run), {
    outcome: "unchanged",
    startMode: "Automatic",
    isRunning: true,
  });
  assert.match(refused.calls[1].script, /AddMilliseconds\(0\)/, "no stop was issued, so there is nothing to wait for");

  const stuck = runner({ exitCode: 0 }, { stdout: status("Running", "Auto") });
  assert.equal((await controlService(target, "stop", "Automatic", stuck.run)).outcome, "unchanged");
});

test("a disable counts once the start mode says so, and says whether the service still runs", async () => {
  const stopped = runner({ exitCode: 0 }, { stdout: status("Stopped", "Disabled") });
  assert.deepEqual(await controlService(target, "disable", "Automatic", stopped.run), {
    outcome: "done",
    startMode: "Disabled",
    isRunning: false,
  });

  // Disabled, but Windows would not stop it: done, and reported as still running.
  const running = runner({ exitCode: 35 }, { stdout: status("Running", "Disabled") });
  assert.deepEqual(await controlService(target, "disable", "Automatic", running.run), {
    outcome: "done",
    startMode: "Disabled",
    isRunning: true,
  });

  // The start mode could not be changed: nothing happened, and the service was not stopped.
  const failed = runner({ exitCode: 34 }, { stdout: status("Running", "Auto") });
  assert.equal((await controlService(target, "disable", "Automatic", failed.run)).outcome, "unchanged");
});

test("an enable counts only when the start mode is exactly the one to restore", async () => {
  const restored = runner({ exitCode: 0 }, { stdout: status("Running", "Auto", true) });
  assert.deepEqual(await controlService(target, "enable", "Delayed", restored.run), {
    outcome: "done",
    startMode: "Delayed",
    isRunning: true,
  });
  assert.match(restored.calls[0].script, /WaitForExit\(75000\)/);
  assert.match(restored.calls[1].script, /AddMilliseconds\(0\)/, "an enable does not wait for a stop");

  // Restored but it did not start: done, and reported as not running.
  const notStarted = runner({ exitCode: 37 }, { stdout: status("Stopped", "Auto", true) });
  assert.deepEqual(await controlService(target, "enable", "Delayed", notStarted.run), {
    outcome: "done",
    startMode: "Delayed",
    isRunning: false,
  });

  // Enabled, but not as it was (automatic instead of delayed): not what was asked for.
  const other = runner({ exitCode: 0 }, { stdout: status("Running", "Auto", false) });
  assert.equal((await controlService(target, "enable", "Delayed", other.run)).outcome, "unchanged");

  const stillDisabled = runner({ exitCode: 34 }, { stdout: status("Stopped", "Disabled") });
  assert.equal((await controlService(target, "enable", "Automatic", stillDisabled.run)).outcome, "unchanged");
});

test("reports cancelled when the prompt was declined, without asking Windows anything more", async () => {
  const { run, calls } = runner({ exitCode: ELEVATION_DECLINED_EXIT_CODE });

  assert.deepEqual(await controlService(target, "disable", "Automatic", run), { outcome: "cancelled" });
  assert.equal(calls.length, 1, "a service removed meanwhile must not turn a cancellation into an error");
});

test("says why the elevated script refused, and changes nothing in those cases", async () => {
  const reasons: [number, string][] = [
    [31, "gone"],
    [32, "changed"],
    [33, "needed-by-others"],
    [36, "already-enabled"],
  ];
  for (const [exitCode, reason] of reasons) {
    const { run, calls } = runner({ exitCode });
    assert.deepEqual(await controlService(target, "stop", "Automatic", run), { outcome: "refused", reason });
    assert.equal(calls.length, 1);
  }

  const vanished = runner({ exitCode: 0 }, { stdout: missing });
  assert.deepEqual(await controlService(target, "stop", "Automatic", vanished.run), {
    outcome: "refused",
    reason: "gone",
  });
});

test("reads the outcome from Windows when the elevated script ran out of time or failed midway", async () => {
  const slow = runner({ exitCode: ELEVATED_TIMEOUT_EXIT_CODE }, { stdout: status("Running", "Auto") });
  assert.equal((await controlService(target, "enable", "Automatic", slow.run)).outcome, "done");

  const failed = runner({ exitCode: 39 }, { stdout: status("Running", "Auto") });
  assert.equal((await controlService(target, "stop", "Automatic", failed.run)).outcome, "unchanged");
});

test("fails loudly when the prompt could not open or the service cannot be read", async () => {
  await assert.rejects(
    controlService(target, "stop", "Automatic", runner({ exitCode: 1 }).run),
    /administrator prompt/,
  );
  await assert.rejects(controlService(target, "stop", "Automatic", runner({ exitCode: 0 }, { stdout: "" }).run));
  await assert.rejects(
    controlService(
      target,
      "stop",
      "Automatic",
      runner({ exitCode: 0 }, { stdout: JSON.stringify({ services: null }) }).run,
    ),
  );
});
