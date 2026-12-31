import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildSnapshotScript,
  createCpuTracker,
  createGpuTracker,
  GpuReading,
  parseSnapshot,
} from "../src/utils/windows-snapshot";

const rawProcess = (pid: number, name: string, time = 0) => ({ pid, ppid: 4, name, mem: 100, path: "", time });
const ENGINE_3D = "pid_10_luid_0x0_0x1_phys_0_eng_0_engtype_3D";

const snapshotJson = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    t: 1_000,
    p: [rawProcess(10, "App"), rawProcess(20, "dwm"), rawProcess(30, "Frozen")],
    w: [],
    g: null,
    ...overrides,
  });

test("reads processes as Windows reports them and tidies them up", () => {
  const snapshot = parseSnapshot(
    JSON.stringify({
      // Timestamps come in 100 ns ticks, as text.
      t: "50000",
      p: [
        {
          pid: 10,
          ppid: 4,
          name: "App.exe",
          mem: 2048 * 1024,
          path: String.raw`\\?\C:\Apps\App.exe`,
          time: 70,
          start: "639310553570514470",
        },
        { pid: 20, ppid: 4, name: "System", mem: 100, path: null, time: 0, start: "" },
      ],
      w: [],
      g: null,
    }),
  );

  assert.equal(snapshot.takenAt, 5);
  assert.deepEqual(snapshot.processes, [
    {
      id: 10,
      parentId: 4,
      name: "App",
      mem: 2048,
      path: String.raw`C:\Apps\App.exe`,
      cpuTime: 70,
      startedAt: "639310553570514470",
    },
    { id: 20, parentId: 4, name: "System", mem: 0, path: "", cpuTime: 0, startedAt: "" },
  ]);
});

test("drops only the extension from a process name", () => {
  const names = ["chrome.exe", "com.docker.backend.exe", "Memory Compression", "Agent[1].exe", "O’Brien.EXE"];
  const snapshot = parseSnapshot(snapshotJson({ p: names.map((name, index) => rawProcess(index + 1, name)) }));

  assert.deepEqual(
    snapshot.processes.map((item) => item.name),
    ["chrome", "com.docker.backend", "Memory Compression", "Agent[1]", "O’Brien"],
  );
});

test("keeps the mandatory part of the script to cmdlets and core types", () => {
  // Under Constrained Language Mode anything else fails, and it must still list processes.
  const [mandatory] = buildSnapshotScript({ baselineMs: 250 }).split("Add-Type");
  const allowed = /\[(string|long|Console)\]/g;

  assert.deepEqual(mandatory.replace(allowed, "").match(/\[[A-Za-z.]+\]/g), null);
  assert.match(mandatory, /try \{ \[Console\]::OutputEncoding = .* \} catch \{ \}/);
});

test("accepts the bare values PowerShell writes for one-element and empty lists", () => {
  const snapshot = parseSnapshot(JSON.stringify({ t: 1, p: rawProcess(10, "App"), w: "10:1", g: null }));

  assert.equal(snapshot.processes.length, 1);
  assert.deepEqual([...snapshot.notRespondingProcessIds], [10]);
  assert.equal(snapshot.gpu, undefined, "no gpu counters on this system");

  const withGpu = parseSnapshot(snapshotJson({ g: { t: "100", e: `${ENGINE_3D}|40` } }));
  assert.deepEqual([...withGpu.gpu!.engines.entries()], [[ENGINE_3D, 40]]);
});

test("ignores a byte order mark in front of the output", () => {
  assert.equal(parseSnapshot("\uFEFF" + snapshotJson()).processes.length, 3);
});

test("marks a process as not responding only when its window is reported hung", () => {
  const snapshot = parseSnapshot(snapshotJson({ w: ["10:0", "30:1"] }));

  assert.deepEqual([...snapshot.windowProcessIds].sort(), [10, 30]);
  assert.deepEqual([...snapshot.notRespondingProcessIds], [30]);
});

test("never reports dwm as not responding, it owns the ghost window of a frozen app", () => {
  const snapshot = parseSnapshot(snapshotJson({ w: ["20:1", "30:1"] }));

  assert.deepEqual([...snapshot.notRespondingProcessIds], [30]);
  assert.ok(snapshot.windowProcessIds.has(20));
});

test("drops windows whose process is not in the process table", () => {
  const snapshot = parseSnapshot(snapshotJson({ w: ["999:1", "garbage"] }));

  assert.equal(snapshot.windowProcessIds.size, 0);
  assert.equal(snapshot.notRespondingProcessIds.size, 0);
});

const gpuReading = (takenAt: number, engines: Record<string, number>): GpuReading => ({
  takenAt,
  engines: new Map(Object.entries(engines)),
});

test("reads the gpu counters of a snapshot and of its baseline", () => {
  const snapshot = parseSnapshot(
    snapshotJson({
      // The timestamp arrives as text: it is too large to survive as a JSON number.
      g: { t: "134000000020000000", e: [`${ENGINE_3D}|700`, "pid_20_luid_0x0_0x1_phys_0_eng_3_engtype_Copy|5"] },
      gb: { t: "134000000010000000", e: [`${ENGINE_3D}|200`] },
    }),
  );

  assert.equal(snapshot.gpu?.engines.get(ENGINE_3D), 700);
  assert.equal(snapshot.gpu?.engines.size, 2);
  assert.equal(snapshot.gpuBaseline?.engines.get(ENGINE_3D), 200);
  assert.equal(snapshot.gpu!.takenAt - snapshot.gpuBaseline!.takenAt, 10_000_000);
});

test("has no gpu usage until there are two readings to compare", () => {
  assert.equal(createGpuTracker().update(gpuReading(1_000, { [ENGINE_3D]: 500 })).size, 0);
});

test("turns gpu busy time between two readings into a percentage", () => {
  const tracker = createGpuTracker();
  tracker.update(gpuReading(0, { [ENGINE_3D]: 1_000 }));
  // One second later (10,000,000 x 100 ns) the engine was busy for 0.6 s of it.
  assert.equal(tracker.update(gpuReading(10_000_000, { [ENGINE_3D]: 6_001_000 })).get(10), 60);
});

test("reports a process at the usage of its busiest gpu engine", () => {
  const decode = "pid_10_luid_0x0_0x1_phys_0_eng_3_engtype_VideoDecode";
  const other = "pid_20_luid_0x0_0x1_phys_0_eng_0_engtype_3D";
  const tracker = createGpuTracker();
  tracker.update(gpuReading(0, { [ENGINE_3D]: 0, [decode]: 0, [other]: 0 }));
  const usage = tracker.update(
    gpuReading(10_000_000, { [ENGINE_3D]: 6_000_000, [decode]: 2_500_000, [other]: 500_000, "not a counter": 9 }),
  );

  assert.deepEqual(
    [...usage.entries()],
    [
      [10, 60],
      [20, 5],
    ],
  );
});

test("counts a gpu engine first seen now from zero and never reports more than 100 percent", () => {
  // Unused engines are left out of a reading, so one that appears has used nothing before.
  const fresh = "pid_30_luid_0x0_0x1_phys_0_eng_0_engtype_3D";
  const tracker = createGpuTracker();
  tracker.update(gpuReading(0, { [ENGINE_3D]: 0 }));
  const usage = tracker.update(gpuReading(10_000_000, { [ENGINE_3D]: 90_000_000, [fresh]: 8_000_000 }));

  assert.equal(usage.get(10), 100);
  assert.equal(usage.get(30), 80);
});

test("gpu usage recovers on the reading after the clock was set back", () => {
  const tracker = createGpuTracker();
  tracker.update(gpuReading(50_000_000, { [ENGINE_3D]: 0 }));
  assert.equal(tracker.update(gpuReading(10_000_000, { [ENGINE_3D]: 1_000_000 })).size, 0);
  assert.equal(tracker.update(gpuReading(20_000_000, { [ENGINE_3D]: 6_000_000 })).get(10), 50);
});

test("reads the gpu counters in every run, and twice in the first one", () => {
  assert.match(buildSnapshotScript(), /\$gpu = Read-Gpu/);
  assert.doesNotMatch(buildSnapshotScript(), /\$gpuBaseline = Read-Gpu/);
  assert.match(buildSnapshotScript({ baselineMs: 500 }), /\$gpuBaseline = Read-Gpu/);
});

test("reads cpu times twice in the first run and reports the earlier reading as a baseline", () => {
  assert.match(buildSnapshotScript({ baselineMs: 500 }), /\$remaining = 500 - /);
  assert.doesNotMatch(buildSnapshotScript(), /Start-Sleep/);

  const snapshot = parseSnapshot(
    snapshotJson({
      t: "15000000",
      b: { t: "10000000", p: [{ pid: 10, name: "App.exe", time: 0, start: "7" }, { pid: 99 }] },
    }),
  );
  assert.deepEqual(snapshot.baseline, {
    takenAt: 1_000,
    processes: [{ id: 10, name: "App", cpuTime: 0, startedAt: "7" }],
  });
  assert.equal(parseSnapshot(snapshotJson({ b: null })).baseline, undefined);
});

test("gives cpu usage from the first snapshot when it carries a baseline", () => {
  const tracker = createCpuTracker(1);
  assert.equal(tracker.hasBaseline(), false);

  const snapshot = parseSnapshot(
    snapshotJson({
      t: "20000000",
      p: [rawProcess(10, "App", 5_000_000)],
      b: { t: "10000000", p: [{ pid: 10, name: "App", time: 0 }] },
    }),
  );
  tracker.update(snapshot.baseline!);
  assert.equal(tracker.hasBaseline(), true);
  assert.equal(tracker.update(snapshot).get(10), 50);
});

test("closes the C# here-string at the start of a line, where PowerShell requires it", () => {
  assert.match(buildSnapshotScript(), /\n'@\n/);
});

const sample = (takenAt: number, times: Record<number, [string, number, string?]>) => ({
  takenAt,
  processes: Object.entries(times).map(([id, [name, cpuTime, startedAt = ""]]) => ({
    id: Number(id),
    name,
    cpuTime,
    startedAt,
  })),
});

test("has no cpu readings until there are two snapshots to compare", () => {
  const tracker = createCpuTracker(4);
  assert.equal(tracker.update(sample(0, { 10: ["App", 5_000_000] })).size, 0);
});

test("turns cpu time used between two snapshots into a share of all cores", () => {
  const tracker = createCpuTracker(4);
  tracker.update(sample(0, { 10: ["App", 0], 20: ["Idle", 100] }));
  // One second later: App used one full core for the whole second (10,000,000 x 100 ns).
  const usage = tracker.update(sample(1_000, { 10: ["App", 10_000_000], 20: ["Idle", 100] }));

  assert.equal(usage.get(10), 25);
  assert.equal(usage.get(20), 0);
});

test("starts a reused process id from zero instead of showing a spike", () => {
  const tracker = createCpuTracker(1);
  tracker.update(sample(0, { 10: ["Old", 9_000_000], 20: ["Other", 50_000_000] }));
  const usage = tracker.update(sample(1_000, { 10: ["New", 9_500_000], 20: ["Other", 1_000] }));

  assert.equal(usage.get(10), 0, "same id, different program");
  assert.equal(usage.get(20), 0, "cpu time went backwards");
});

test("never reports more than 100 percent", () => {
  const tracker = createCpuTracker(1);
  tracker.update(sample(0, { 10: ["App", 0] }));
  assert.equal(tracker.update(sample(100, { 10: ["App", 50_000_000] })).get(10), 100);
});

test("tells a new process from the one that had its id before by creation time", () => {
  const tracker = createCpuTracker(1);
  tracker.update(sample(0, { 10: ["node", 1_000_000, "100"], 20: ["node", 1_000_000, "200"] }));
  // Same id and same name, but 10 was created later: it is another process and starts from zero.
  const usage = tracker.update(sample(1_000, { 10: ["node", 6_000_000, "900"], 20: ["node", 6_000_000, "200"] }));

  assert.equal(usage.get(10), 0);
  assert.equal(usage.get(20), 50);
});

test("cpu usage recovers on the reading after the clock was set back", () => {
  const tracker = createCpuTracker(1);
  tracker.update(sample(5_000, { 10: ["App", 0] }));
  assert.equal(tracker.update(sample(1_000, { 10: ["App", 5_000_000] })).size, 0);
  assert.equal(tracker.update(sample(2_000, { 10: ["App", 10_000_000] })).get(10), 50);
});
