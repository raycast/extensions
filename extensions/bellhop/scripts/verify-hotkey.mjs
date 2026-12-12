// Execute the production CommonJS entry point on a throwaway home. SQLite,
// file locking and the panel are real. No launchd or process-control command
// is ever executed. Raycast's APIs are replaced at the module boundary.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  archivePath,
  count,
  createFixtureHome,
  sql,
  SQLITE3,
} from "../tests/helpers/fixture.mjs";
import { readStatistics } from "../src/lib/statistics.ts";

if (process.platform !== "darwin" || !SQLITE3)
  throw new Error("Requires macOS and sqlite3.");
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const require = createRequire(import.meta.url);
const apps = [
  {
    bundleId: "com.apple.MobileSMS",
    name: "Messages · sample",
    notifications: 12,
  },
  { bundleId: "com.apple.mail", name: "Mail · sample", notifications: 7 },
  { bundleId: "com.apple.iCal", name: "Calendar · sample", notifications: 2 },
];
const protectedId = apps[2].bundleId;
const fixture = createFixtureHome({
  apps: Object.fromEntries(apps.map((a) => [a.bundleId, a.notifications])),
  archives: Object.fromEntries(apps.map((a) => [a.bundleId, 600])),
});
const local = new Map([
  ["kept-apps", JSON.stringify([protectedId])],
  ["clear-disclosure-v1", true],
]);
const cache = new Map();
const prefs = {
  feedback: "detailed",
  statistics: true,
  archiveBackups: true,
  duration: "quick",
  placement: "bottomRight",
};
const assetsPath = path.join(dist, "assets");
const events = [],
  feedback = [],
  services = [],
  panels = [],
  children = [];
const raycast = {
  environment: {
    supportPath: path.join(fixture.root, "support"),
    assetsPath,
    isDevelopment: true,
  },
  getPreferenceValues: () => prefs,
  getApplications: async () => apps,
  LocalStorage: {
    async getItem(key) {
      return local.get(key);
    },
    async setItem(key, value) {
      local.set(key, value);
    },
  },
  Cache: class {
    get(key) {
      return cache.get(key);
    }
    set(key, value) {
      cache.set(key, value);
    }
    remove(key) {
      cache.delete(key);
    }
  },
  PopToRootType: { Immediate: "immediate" },
  Toast: { Style: { Failure: "error", Success: "success" } },
  showHUD: async (title) => feedback.push({ type: "hud", title }),
  showToast: async (data) =>
    feedback.push({ type: "toast", title: data.title }),
  closeMainWindow: async () => feedback.push({ type: "closed" }),
};
const commands = {
  execFile(file, args, options, callback) {
    if (file === SQLITE3) {
      assert.equal(args.at(-2), fixture.dbPath);
      return execFile(file, args, options, callback);
    }
    assert.equal(file, "/bin/launchctl");
    services.push(args.at(-1));
    // Force the delayed path on exactly one step, then immediately repeat.
    setTimeout(() => callback(null, "", ""), services.length === 2 ? 650 : 1);
  },
  spawn(file, args, options) {
    if (file === "/usr/bin/lockf") {
      assert.deepEqual([...args], ["-s", "-t", "0", "3"]);
      return spawn(file, args, options);
    }
    assert.equal(
      file,
      path.join(assetsPath, "compiled_raycast_swift", "BellhopPanel"),
    );
    const child = spawn(file, args, { ...options, timeout: 8500 });
    child.stdout.on("data", (bytes) =>
      panels.push(...String(bytes).trim().split("\n")),
    );
    children.push({ child, exited: once(child, "exit") });
    return child;
  },
};
const injected = new Map([
  ["@raycast/api", raycast],
  ["node:os", { homedir: () => fixture.home }],
  ["node:child_process", commands],
]);
const modules = new Set([
  "react",
  "dequal/lite",
  "react/jsx-runtime",
  "node:path",
  "node:crypto",
  "node:events",
  "node:fs",
  "node:fs/promises",
]);
/**
 * Run our checked-in build in a fresh module context. Only the explicit import
 * set is available, and the process runner refuses SQL outside the fixture.
 */
function load(command) {
  const source = readFileSync(path.join(dist, command + ".js"), "utf8");
  const module = { exports: {} };
  runInNewContext(
    source,
    {
      module,
      Buffer,
      performance,
      setTimeout,
      clearTimeout,
      process: { env: {}, pid: process.pid, getuid: () => process.getuid() },
      console: { log: (line) => events.push(JSON.parse(line)) },
      require(name) {
        if (injected.has(name)) return injected.get(name);
        assert.ok(modules.has(name), "Unexpected module " + name);
        return require(name);
      },
    },
    { filename: command + ".js" },
  );
  return module.exports.default;
}

try {
  const clear = load("clear-notifications");
  await clear();
  assert.deepEqual(feedback, [{ type: "closed" }]);
  assert.deepEqual(panels, ["pending", "ready"]);
  assert.equal(count(fixture.dbPath, "record"), 2);
  assert.equal(count(fixture.dbPath, "record", "WHERE app_id=3"), 2);
  assert.equal(
    readFileSync(archivePath(fixture.home, protectedId)).length,
    600,
  );
  for (const a of apps.slice(0, 2))
    assert.equal(
      readFileSync(archivePath(fixture.home, a.bundleId)).length,
      135,
    );
  assert.ok(existsSync(path.join(fixture.root, "support", "backups")));
  assert.equal(services.length, 3);
  const first = readStatistics(local.get("notification-statistics-v1"));
  assert.equal(first.last.kept, 2);
  assert.equal(first.trace.refresh, "full");
  assert.equal(first.last.apps.length, 2);
  assert.ok(first.trace.services[1].ms >= 620);

  prefs.feedback = "compact";
  sql(
    fixture.dbPath,
    "INSERT INTO record(app_id,delivered_date) VALUES(1,800000000)",
  );
  await clear();
  assert.equal(count(fixture.dbPath, "record"), 2);
  assert.equal(services.length, 4);
  assert.match(services[3], /notificationcenterui\.agent/);
  assert.equal(feedback.at(-1).title, "Cleared 1 notification · kept 2");
  await clear();
  assert.equal(services.length, 4);
  assert.equal(feedback.at(-1).title, "No notifications to clear · kept 2");
  const last = readStatistics(local.get("notification-statistics-v1"));
  assert.equal(last.last.apps[0].notifications, 1);
  assert.equal(last.runs, 3);
  assert.equal(
    last.counts.reduce((n, a) => n + a.notifications, 0),
    20,
  );
  assert.equal(children.length, 1);
  for (const { child, exited } of children) {
    child.ref();
    assert.deepEqual(await exited, [0, null]);
  }
  const runs = events.filter((e) => e.refresh);
  assert.deepEqual(
    runs.map((e) => e.refresh),
    ["full", "interface", "skipped"],
  );
  console.log(
    "Bundled command preserved both protected stores. Simulated refresh counts 3, 1, 0.",
  );
  console.log(
    "Real native progress and final frame acknowledged, then dismissed.",
  );
  console.log(
    "Engine times with simulated services (ms)",
    runs.map((e) => e.engineMs),
  );
} finally {
  for (const { child } of children)
    if (child.exitCode === null && child.signalCode === null) child.kill();
  fixture.cleanup();
}
