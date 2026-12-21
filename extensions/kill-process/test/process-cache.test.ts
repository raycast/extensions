import * as assert from "node:assert/strict";
import { test } from "node:test";
import { parseCachedProcesses, serializeProcesses } from "../src/utils/process-cache";
import { Process } from "../src/types";

const process = (overrides: Partial<Process>): Process => ({
  id: 1,
  pid: 0,
  cpu: 0,
  mem: 0,
  type: "binary",
  path: "",
  processName: "node",
  appName: undefined,
  ...overrides,
});

test("brings back the list it stored", () => {
  const processes = [
    process({ id: 10, pid: 4, cpu: 12.5, mem: 2048, type: "app", path: String.raw`C:\Apps\App.exe`, appName: "App" }),
    process({ id: 20, gpu: 40 }),
  ];

  assert.deepEqual(parseCachedProcesses(serializeProcesses(processes)), processes);
});

test("does not bring back that a process was not responding", () => {
  const [restored] = parseCachedProcesses(serializeProcesses([process({ id: 10, isNotResponding: true })]));

  assert.equal(restored.id, 10);
  assert.equal("isNotResponding" in restored, false);
});

test("returns nothing for a missing, damaged or foreign entry", () => {
  assert.deepEqual(parseCachedProcesses(undefined), []);
  assert.deepEqual(parseCachedProcesses(""), []);
  assert.deepEqual(parseCachedProcesses("{not json"), []);
  assert.deepEqual(parseCachedProcesses(JSON.stringify([process({})])), []);
  assert.deepEqual(parseCachedProcesses(JSON.stringify({ version: 999, processes: [process({})] })), []);
});

test("skips entries that are not usable processes and keeps the rest", () => {
  const text = JSON.stringify({
    version: 1,
    processes: [
      process({ id: 10 }),
      null,
      { ...process({ id: 11 }), id: "11" },
      { ...process({ id: 12 }), processName: "" },
      { ...process({ id: 13 }), type: "service" },
      { ...process({ id: 14 }), mem: null },
    ],
  });

  assert.deepEqual(
    parseCachedProcesses(text).map((item) => item.id),
    [10],
  );
});

test("keeps responsiblePid across cache serialization when valid", () => {
  const [restored] = parseCachedProcesses(
    serializeProcesses([process({ id: 10, responsiblePid: 100 }), process({ id: 11, responsiblePid: 1 })]),
  );

  assert.equal(restored.responsiblePid, 100);
});
