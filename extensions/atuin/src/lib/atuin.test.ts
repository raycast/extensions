// Runs the real atuin binary against a throwaway ATUIN_HOME, so a release that
// changes `atuin search` output breaks these tests rather than the extension.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { findAtuin, parseEntries, search, searchArgs, shellQuote, tildify } from "./atuin.ts";

const atuinPath = findAtuin();
let home: string;
let projectA: string;
let projectB: string;

function record(cwd: string, command: string, exit: number, durationNs = 0) {
  // atuin records the folder from $PWD, as a shell would set it.
  const env = { ...process.env, ATUIN_HOME: home, ATUIN_SESSION: "0".repeat(32), PWD: cwd };
  const id = execFileSync(atuinPath, ["history", "start", "--", command], { cwd, env }).toString().trim();
  execFileSync(atuinPath, ["history", "end", "--exit", String(exit), "--duration", String(durationNs), id], {
    cwd,
    env,
  });
}

before(() => {
  home = mkdtempSync(join(tmpdir(), "raycast-atuin-"));
  projectA = join(home, "work", "project a");
  projectB = join(home, "work", "project-b");
  mkdirSync(projectA, { recursive: true });
  mkdirSync(projectB, { recursive: true });
  // Every search below reads this history, never the user's own.
  process.env.ATUIN_HOME = home;
  delete process.env.ATUIN_SESSION;

  record(projectA, "git status", 0, 15_000_000);
  record(projectA, "npm test", 1, 2_500_000_000);
  record(projectB, 'echo "a\tb"\necho two', 0);
  record(projectB, "--weird-command --flag", 127);
  record(projectB, "git status", 0);
});

after(() => {
  delete process.env.ATUIN_HOME;
  rmSync(home, { recursive: true, force: true });
});

test("returns every command, deduplicated, newest first", async () => {
  const entries = await search(atuinPath, { query: "", limit: 100 });
  assert.deepEqual(
    entries.map((e) => e.command),
    ["git status", "--weird-command --flag", 'echo "a\tb"\necho two', "npm test"],
  );
  const times = entries.map((e) => e.time.getTime());
  assert.deepEqual(
    times,
    [...times].sort((a, b) => b - a),
  );
  assert.ok(
    entries.every((e) => Math.abs(Date.now() - e.time.getTime()) < 5 * 60_000),
    "times parse as UTC",
  );
});

test("parses exit status, duration and folder", async () => {
  const entries = await search(atuinPath, { query: "npm", limit: 10 });
  assert.equal(entries.length, 1);
  const [npm] = entries;
  assert.equal(npm.exit, 1);
  assert.match(npm.duration ?? "", /^2(\.\d+)?s$|^2s/);
  assert.equal(npm.directory, projectA);
  assert.equal(npm.user.length > 0, true);
});

test("keeps tabs and newlines inside commands", async () => {
  const [entry] = await search(atuinPath, { query: "echo", limit: 10 });
  assert.equal(entry.command, 'echo "a\tb"\necho two');
});

test("filters by exit status and folder", async () => {
  const failed = await search(atuinPath, { query: "", limit: 100, exit: "failure" });
  assert.deepEqual(failed.map((e) => e.command).sort(), ["--weird-command --flag", "npm test"]);
  const succeeded = await search(atuinPath, { query: "", limit: 100, exit: "success" });
  assert.ok(succeeded.every((e) => e.exit === 0));
  const inA = await search(atuinPath, { query: "", limit: 100, cwd: projectA });
  assert.deepEqual(inA.map((e) => e.command).sort(), ["git status", "npm test"]);
});

test("a query starting with a dash is a search, not an option", async () => {
  const entries = await search(atuinPath, { query: "--weird", limit: 10 });
  assert.deepEqual(
    entries.map((e) => e.command),
    ["--weird-command --flag"],
  );
});

test("no match gives an empty list, not an error", async () => {
  assert.deepEqual(await search(atuinPath, { query: "zzzz-nothing-matches", limit: 10 }), []);
});

test("unknown fields from imported history become null", () => {
  const [entry] = parseEntries("2026-01-02 03:04:05\x1f-1\x1f0s\x1funknown\x1fhost\x1fme\x1fls -la\n\0");
  assert.equal(entry.exit, null);
  assert.equal(entry.duration, null);
  assert.equal(entry.directory, null);
  assert.equal(entry.command, "ls -la");
  assert.equal(entry.time.toISOString(), "2026-01-02T03:04:05.000Z");
});

test("helpers", () => {
  assert.deepEqual(searchArgs({ query: " x ", limit: 5, exit: "success", cwd: "/a" }).slice(-6), [
    "--exit",
    "0",
    "--cwd",
    "/a",
    "--",
    "x",
  ]);
  assert.equal(shellQuote("/Users/me/Code/app"), "/Users/me/Code/app");
  assert.equal(shellQuote("/tmp/project a"), "'/tmp/project a'");
  assert.equal(shellQuote("/tmp/it's"), "'/tmp/it'\\''s'");
  assert.equal(tildify(join(homedir(), "Code")), "~/Code");
  assert.equal(tildify("/opt/x"), "/opt/x");
});

test("statistics count every run", async () => {
  const { computeStats } = await import("./stats.ts");
  const all = await search(atuinPath, { query: "", includeDuplicates: true });
  assert.equal(all.length, 5);
  const stats = computeStats(all, null);
  assert.equal(stats.total, 5);
  assert.equal(stats.unique, 4);
  assert.deepEqual(stats.topCommands[0], { name: "git status", count: 2 });
  assert.equal(stats.withExit, 5);
  assert.equal(stats.failed, 2);
  assert.deepEqual(stats.topFolders, [
    { name: projectB, count: 3 },
    { name: projectA, count: 2 },
  ]);
  assert.equal(computeStats(all, new Date(Date.now() + 60_000)).total, 0);
});

test("this-host filter keeps commands from this machine", async () => {
  const all = await search(atuinPath, { query: "", limit: 100 });
  const local = await search(atuinPath, { query: "", limit: 100, thisHostOnly: true });
  assert.equal(local.length, all.length);
});

test("sync status and sync without an account", async () => {
  const { syncNow, syncStatus, parseSyncStatus } = await import("./atuin.ts");
  assert.deepEqual(await syncStatus(atuinPath), { state: "logged-out" });
  await assert.rejects(syncNow(atuinPath), /log/i);

  const status = parseSyncStatus(
    [
      "Atuin v18.25.1 - Build rev abc",
      "",
      "[Local]",
      "Sync mode: records",
      "Sync frequency: 10m",
      "Last sync: 2026-12-02 21:30:00.123456 +01:00",
      "[Remote]",
      "Address: https://api.atuin.sh",
      "Username: ada",
    ].join("\n"),
  );
  assert.deepEqual(status, {
    state: "logged-in",
    username: "ada",
    address: "https://api.atuin.sh",
    lastSync: new Date("2026-12-02T20:30:00Z"),
  });
});

test("command names group by tool and subcommand", async () => {
  const { commandName, bar } = await import("./stats.ts");
  assert.equal(commandName("git push -f origin main"), "git push");
  assert.equal(commandName("sudo git status"), "git status");
  assert.equal(commandName("FOO=1 BAR=2 npm run dev"), "npm run");
  assert.equal(commandName("git --version"), "git");
  assert.equal(commandName("ls -la"), "ls");
  assert.equal(commandName("  cd ~/Code  "), "cd");
  assert.equal(bar(5, 10, 10), "█████");
  assert.equal(bar(1, 1000, 10), "█");
  assert.equal(bar(0, 10, 10), "");
});
