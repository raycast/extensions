// node --test test/ (Node 23+ runs TypeScript directly).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CliError,
  clock,
  defaultCliPath,
  elapsed,
  errorFor,
  label,
  parse,
  resolveCliPath,
  run,
  type Status,
} from "../src/cli.ts";

test("finds nowish-cli where Nowish installs it", () => {
  assert.equal(
    defaultCliPath("win32", { LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local" }),
    "C:\\Users\\a\\AppData\\Local\\Nowish\\nowish-cli.exe",
  );
  assert.equal(
    defaultCliPath("win32", { USERPROFILE: "C:\\Users\\b" }),
    "C:\\Users\\b\\AppData\\Local\\Nowish\\nowish-cli.exe",
  );
  assert.equal(
    defaultCliPath("darwin", {}, () => false),
    "/Applications/Nowish.app/Contents/MacOS/nowish-cli",
  );
  assert.equal(resolveCliPath("  D:\\tools\\nowish-cli.exe ", "win32", {}), "D:\\tools\\nowish-cli.exe");
  assert.equal(
    resolveCliPath("  ", "darwin", {}, () => false),
    "/Applications/Nowish.app/Contents/MacOS/nowish-cli",
  );
});

test("formats activities and time", () => {
  assert.equal(label({ id: 1, text: "写代码", tags: ["工作", "急"], started_at: 0 }), "写代码 #工作 #急");
  assert.equal(label({ id: 1, text: "", tags: ["工作"], started_at: 0 }), "#工作");
  assert.equal(clock(3_723_000), "1:02:03");
  assert.equal(clock(-1), "0:00:00");
  const s: Status = { v: 1, now_ms: 10_000, current: { id: 1, text: "a", tags: [], started_at: 4_000 } };
  // 6 s on Nowish's clock, then 2 s more here since it arrived.
  assert.equal(elapsed(s, 500, 2_500), 8_000);
  assert.equal(elapsed({ v: 1, now_ms: 1, current: null }, 0, 0), null);
});

test("maps exit codes to problems", () => {
  assert.equal(errorFor(3, "", "x").problem, "turned-off");
  assert.equal(errorFor(2, "Nowish didn't answer in time\n", "x").message, "Nowish didn't answer in time");
  assert.equal(errorFor(1, "Nowish said: token", "x").problem, "failed");
  assert.equal(errorFor(null, "", "C:\\n.exe").message, "nowish-cli (C:\\n.exe) failed.");
  assert.throws(
    () => parse("not json"),
    (e: unknown) => e instanceof CliError && e.problem === "failed",
  );
  assert.deepEqual(parse<{ v: number }>('{"v":1}'), { v: 1 });
});

test("reports a missing nowish-cli without running anything", async () => {
  await assert.rejects(run(join(tmpdir(), "no-such-nowish-cli.exe"), ["status"]), (e: unknown) => {
    return e instanceof CliError && e.problem === "not-found";
  });
});

test("passes the activity as one argument after --json", { skip: process.platform === "win32" }, async () => {
  // A stand-in nowish-cli that echoes its arguments (POSIX only; Windows can't execFile a script).
  const dir = mkdtempSync(join(tmpdir(), "nowish-raycast-"));
  const fake = join(dir, "nowish-cli");
  writeFileSync(fake, "#!/bin/sh\nprintf '%s\\n' \"$@\"\n");
  chmodSync(fake, 0o755);
  try {
    assert.equal(await run(fake, ["start", "写代码 #工作; rm -rf /"]), "--json\nstart\n写代码 #工作; rm -rf /\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("macOS falls back to ~/Applications/Nowish.app", () => {
  const user = "/Users/a/Applications/Nowish.app/Contents/MacOS/nowish-cli";
  assert.equal(
    defaultCliPath("darwin", { HOME: "/Users/a" }, (p) => p === user),
    user,
  );
});
