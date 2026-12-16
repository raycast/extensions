import assert from "node:assert/strict";
import test from "node:test";
import { groupByApp } from "../src/apps.ts";
import { computeProcs, parseRows } from "../src/windows-processes.ts";

const SECOND = 10_000_000; // in 100 ns units
const row = (pid, started, cpuTime) => ({ pid, parentPid: 1, started, cpuTime, memory: 50, name: `p${pid}` });

test("CPU is the usage between samples", () => {
  const before = { time: 0, rows: [row(1, 10, 900 * SECOND), row(2, 10, 5 * SECOND)] };
  const after = { time: 1000, rows: [row(1, 10, 901 * SECOND), row(2, 99, SECOND), row(3, 99, 2 * SECOND)] };

  assert.deepEqual(
    computeProcs(before, after, 4, 200).map((p) => [p.pid, p.cpu, p.mem]),
    [
      [1, 25, 25], // long-running: only the last second counts
      [2, 25, 25], // reused PID
      [3, 50, 25], // new process
    ],
  );
});

test("parses rows", () => {
  assert.deepEqual(parseRows(["12|3|100|345|678|Code.exe|Visual Studio Code", "4|0|0|1|2|System|"]), [
    {
      pid: 12,
      parentPid: 3,
      started: 100,
      cpuTime: 345,
      memory: 678,
      name: "Code.exe",
      description: "Visual Studio Code",
    },
    { pid: 4, parentPid: 0, started: 0, cpuTime: 1, memory: 2, name: "System", description: undefined },
  ]);
});

test("groups only processes of the same app that descend from each other", () => {
  const proc = (pid, parentPid, name, started = pid) => ({ pid, parentPid, started, name, cpu: 1, mem: 2 });
  const apps = groupByApp([
    proc(23, 22, "Code.exe"), // grandchild, listed before its main process
    proc(21, 5, "Code.exe"),
    proc(22, 21, "Code.exe"),
    proc(24, 21, "node.exe"), // another program started by the app
    proc(31, 6, "svchost.exe"), // same name, not related
    proc(32, 6, "svchost.exe"),
    proc(40, 41, "a.exe", 40), // its parent's PID was reused by a newer process
    proc(41, 40, "a.exe", 90),
  ]);

  assert.deepEqual(
    apps.map((app) => [app.pid, app.pids, app.cpu, app.mem]),
    [
      [21, [21, 23, 22], 3, 6],
      [24, [24], 1, 2],
      [31, [31], 1, 2],
      [32, [32], 1, 2],
      [40, [40, 41], 2, 4],
    ],
  );
});
