import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyMacMetrics,
  getEndedChildProcessIds,
  getKillTargets,
  getMacTargetProcessIds,
  toProcesses,
} from "../src/utils/process";
import { Process } from "../src/types";
import { WindowsSnapshot } from "../src/utils/windows-snapshot";

const snapshot = (overrides: Partial<WindowsSnapshot> = {}): WindowsSnapshot => ({
  takenAt: 0,
  processes: [
    { id: 10, parentId: 4, name: "App", mem: 2048, path: String.raw`C:\Apps\App.exe`, cpuTime: 0, startedAt: "100" },
    { id: 20, parentId: 10, name: "Helper", mem: 512, path: "", cpuTime: 0, startedAt: "" },
  ],
  windowProcessIds: new Set(),
  notRespondingProcessIds: new Set(),
  ...overrides,
});

test("turns a windows snapshot into the process list the command shows", () => {
  const [app, helper] = toProcesses(snapshot(), new Map([[10, 12.5]]));

  assert.equal(app.id, 10);
  assert.equal(app.pid, 4, "pid holds the parent process id, as on macOS");
  assert.equal(app.processName, "App");
  assert.equal(app.mem, 2048);
  assert.equal(app.path, String.raw`C:\Apps\App.exe`);
  assert.equal(app.cpu, 12.5);
  assert.equal(app.startedAt, "100");
  assert.equal(helper.cpu, 0, "no reading yet");
  assert.equal("startedAt" in helper, false, "Windows did not say when it was created");
});

test("flags only the processes whose window is frozen", () => {
  const [app, helper] = toProcesses(snapshot({ notRespondingProcessIds: new Set([10]) }), new Map());

  assert.equal(app.isNotResponding, true);
  assert.equal("isNotResponding" in helper, false);
});

test("sets gpu usage only when the system has gpu counters, with 0 for processes that use none", () => {
  assert.equal(toProcesses(snapshot(), new Map())[0].gpu, undefined);
  assert.deepEqual(
    toProcesses(snapshot(), new Map(), new Map([[10, 60]])).map((item) => item.gpu),
    [60, 0],
  );
});

const row = (overrides: Partial<Process>): Process => ({
  id: 1,
  pid: 0,
  cpu: 0,
  mem: 0,
  type: "binary",
  path: "",
  processName: "app",
  appName: undefined,
  ...overrides,
});

test("targets a single process by its id and creation time", () => {
  const startedAtById = new Map<number, string | undefined>([[10, "100"]]);

  assert.deepEqual(getKillTargets(row({ id: 10, childProcessIds: [11] }), startedAtById), [
    { id: 10, startedAt: "100" },
  ]);
});

test("targets every process of a grouped app, each with its own creation time", () => {
  const startedAtById = new Map<number, string | undefined>([
    [10, "100"],
    [11, "110"],
    [12, undefined],
  ]);

  assert.deepEqual(
    getKillTargets(row({ id: 10, type: "aggregatedApp", childProcessIds: [11, 12, 13] }), startedAtById),
    [
      { id: 10, startedAt: "100" },
      { id: 11, startedAt: "110" },
      { id: 12, startedAt: "" },
      { id: 13, startedAt: "" },
    ],
  );
});

test("applies macOS physical footprint and responsiblePid, falling back to ps rss when footprint is unavailable", () => {
  const input: Process[] = [
    row({ id: 10, mem: 1000, processName: "QEMU" }),
    row({ id: 11, mem: 2500, processName: "WindowServer" }),
  ];

  const enriched = applyMacMetrics(
    input,
    new Map([
      [10, { pid: 10, memKiB: 7_769_948, responsiblePid: 10 }],
      [11, { pid: 11 }],
    ]),
  );

  assert.equal(enriched[0].mem, 7_769_948);
  assert.equal(enriched[0].responsiblePid, 10);
  assert.equal(enriched[1].mem, 2500);
  assert.equal("responsiblePid" in enriched[1], false);
});

test("collects macOS target ids including external grouped helpers and deduplicates them", () => {
  assert.deepEqual(
    getMacTargetProcessIds(row({ id: 100, type: "aggregatedApp", childProcessIds: [101, 102, 101] }), [
      { id: 100, startedAt: "" },
      { id: 101, startedAt: "" },
      { id: 103, startedAt: "" },
    ]),
    [100, 101, 102, 103],
  );

  assert.deepEqual(
    getMacTargetProcessIds(row({ id: 200, type: "binary", childProcessIds: [201] }), [{ id: 200, startedAt: "" }]),
    [200],
  );
});

test("Kill and Restart end only the processes of a group that belong to the app", () => {
  const row = (overrides: Partial<Process>): Process => ({
    id: 1,
    pid: 0,
    cpu: 0,
    mem: 0,
    type: "binary",
    path: "",
    processName: "",
    appName: undefined,
    ...overrides,
  });
  const terminal = row({ id: 300, type: "aggregatedApp", childProcessIds: [301, 302], killChildProcessIds: [302] });

  assert.deepEqual(getMacTargetProcessIds(terminal, []), [300, 302]);
  assert.deepEqual(
    getKillTargets(terminal, new Map()).map((target) => target.id),
    [300, 302],
  );
});

test("only an app group keeps descendants outside it running", () => {
  const app = row({ id: 300, type: "aggregatedApp", childProcessIds: [301, 302], killChildProcessIds: [302] });
  const standalone = row({ id: 200, type: "aggregatedApp", childProcessIds: [201] });

  assert.deepEqual(getEndedChildProcessIds(app), [302]);
  assert.deepEqual(getEndedChildProcessIds(standalone), [201]);
});
