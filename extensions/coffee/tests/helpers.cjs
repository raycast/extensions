const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { readFileSync, mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { after, mock } = require("node:test");
const { runInNewContext } = require("node:vm");
const ts = require("typescript");

function loadSource(filename, dependencies, context = {}, cache = new Map()) {
  if (cache.has(filename)) return cache.get(filename);
  const source = readFileSync(path.join(__dirname, "..", "src", filename), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, jsx: ts.JsxEmit.React },
  });
  const exports = {};
  cache.set(filename, exports);
  runInNewContext(outputText, {
    exports,
    process,
    console,
    React: dependencies.react,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    ...context,
    require(name) {
      if (name in dependencies) return dependencies[name];
      if (name.startsWith("node:")) return require(name);
      if (name.startsWith(".")) {
        const stem = path.join(path.dirname(filename), name);
        return loadSource(`${stem}.ts`, dependencies, context, cache);
      }
      assert.fail(`Unexpected dependency: ${name}`);
    },
  });
  return exports;
}

function makeTempDir(prefix) {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function createHarness(options = {}) {
  const supportPath = makeTempDir("coffee-test-");
  const storage = options.storage ?? new Map();
  const table = new Map();
  // What `pmset -g assertions` prints, or the error it fails with, and how an app answers a request to quit.
  const power = { assertions: "", error: undefined, quit: mock.fn(() => "requested") };
  // Tests can freeze the wall clock or offset it and the monotonic clock independently.
  const clock = { now: options.now, wallMs: 0, monotonicMs: 0 };
  class ShiftedDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [(clock.now ?? Date.now()) + clock.wallMs]));
    }
    static now() {
      return (clock.now ?? Date.now()) + clock.wallMs;
    }
  }
  const createdAt = "Wed Oct 21 10:00:00 2026";
  const addProcess = (pid, values = {}) => {
    const row = { pid, uid: 501, createdAt, executable: "/usr/bin/caffeinate", ...values };
    table.set(pid, row);
    return row;
  };
  addProcess(100, { executable: "/usr/bin/node" });
  const fakeProcess = {
    ...process,
    platform: options.platform ?? "darwin",
    pid: 100,
    ppid: 99,
    getuid: () => 501,
    hrtime: { bigint: () => process.hrtime.bigint() + BigInt(clock.monotonicMs) * 1_000_000n },
    kill: mock.fn((pid) => {
      if (!table.delete(pid)) throw Object.assign(new Error("Process exited"), { code: "ESRCH" });
    }),
  };
  let nextPid = 200;
  const makeChild = () => {
    const child = new EventEmitter();
    child.pid = nextPid++;
    addProcess(child.pid);
    child.unref = mock.fn();
    child.kill = mock.fn(() => table.delete(child.pid));
    queueMicrotask(() => child.emit("spawn"));
    return child;
  };
  const ps = (executable, args, options, callback) => {
    if (executable === "/usr/bin/pmset") {
      assert.deepEqual([...args], ["-g", "assertions"]);
      queueMicrotask(() => (power.error ? callback(power.error, "", "") : callback(null, power.assertions, "")));
      return;
    }
    assert.equal(executable, "/bin/ps");
    const pidIndex = args.indexOf("-p");
    // exitedAfterScan rows appear in full scans but are gone when inspected by PID.
    const rows = [...table.values()].filter(
      (p) => pidIndex < 0 || (p.pid === Number(args[pidIndex + 1]) && !p.exitedAfterScan),
    );
    const output = args.includes("args=")
      ? rows.map((p) => p.args ?? p.executable).join("\n")
      : args.includes("pid=,ppid=,uid=,lstart=,comm=")
        ? rows.map((p) => `${p.pid} ${p.ppid ?? 1} ${p.uid} ${p.createdAt} ${p.executable}`).join("\n")
        : rows.map((p) => `${p.pid} ${p.uid} ${p.createdAt} ${p.executable}`).join("\n");
    queueMicrotask(() =>
      callback(rows.length ? null : Object.assign(new Error("No process"), { code: 1 }), output, ""),
    );
  };
  const processes = {
    spawn: mock.fn(makeChild),
    execFileSync: mock.fn((executable) => {
      if (executable === "/usr/bin/lsappinfo") return "pid=99";
      assert.fail(`Unexpected synchronous process query: ${executable}`);
    }),
    execFile: mock.fn(ps),
  };
  const preferences = {
    preventDisplay: true,
    allowScreenSaver: false,
    preventSystem: true,
    preventDisk: true,
    ...options.preferences,
  };
  const api = {
    environment: { supportPath, launchType: "background" },
    showHUD: mock.fn(async () => {}),
    showToast: mock.fn(async () => {}),
    popToRoot: mock.fn(async () => {}),
    closeMainWindow: mock.fn(async () => {}),
    PopToRootType: { Immediate: "immediate" },
    updateCommandMetadata: mock.fn(async () => {}),
    Toast: { Style: { Failure: "failure", Animated: "animated" } },
    Alert: { ActionStyle: { Destructive: "destructive" } },
    confirmAlert: mock.fn(async () => true),
    getPreferenceValues: () => preferences,
    launchCommand: mock.fn(async () => {}),
    LaunchType: { Background: "background", UserInitiated: "user" },
    LocalStorage: {
      allItems: mock.fn(async () => Object.fromEntries(storage)),
      getItem: mock.fn(async (key) => storage.get(key)),
      removeItem: mock.fn(async (key) => storage.delete(key)),
      setItem: mock.fn(async (key, value) => storage.set(key, value)),
    },
  };
  const windows = {
    windowsGetCaffeinationState: mock.fn(async () => ({
      isRunning: false,
      sessionId: null,
      isManaged: false,
      externalCount: null,
      totalSeconds: null,
      startTime: null,
    })),
    windowsStartCaffeinate: mock.fn(async () => ({
      sessionId: "200:123456789012345678",
      prevention: { display: preferences.preventDisplay, system: preferences.preventSystem, systemOnAC: false },
    })),
    windowsStopCaffeinate: mock.fn(async () => {}),
    windowsStopCaffeinateIfMatches: mock.fn(async () => false),
  };
  const raycastUtils = {
    runAppleScript: async (script, args, { language }) => {
      assert.match(script, /NSRunningApplication/);
      assert.equal(language, "JavaScript");
      return power.quit(...args);
    },
  };
  const dependencies = {
    "@raycast/api": api,
    "@raycast/utils": raycastUtils,
    "node:child_process": processes,
    "./windowsApi": windows,
  };
  const context = { process: fakeProcess, Date: ShiftedDate };
  const load = (filename, extra = {}) => loadSource(filename, { ...dependencies, ...extra }, context);
  return {
    api,
    raycastUtils,
    processes,
    ps,
    clock,
    fakeProcess,
    storage,
    table,
    power,
    addProcess,
    makeChild,
    load,
    windows,
    preferences,
    supportPath,
  };
}

module.exports = { createHarness, loadSource, makeTempDir };
