import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import test from "node:test";
import { launchProfile } from "../src/utils/launch.ts";

// Use Node as a cross-platform stand-in for Tabby. Its first argument selects the script.
function fakeTabby(t, script) {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "tabby-test-"));
  process.chdir(dir);
  t.after(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  writeFileSync("profile", script);
  return process.execPath;
}

test("passes the exact profile name as a single argument", async (t) => {
  const cli = fakeTabby(t, 'require("node:fs").writeFileSync("args", JSON.stringify(process.argv.slice(2)))');
  const name = "SSH & $HOME 'work' (dev)";
  await launchProfile(cli, name);
  assert.deepEqual(JSON.parse(readFileSync("args", "utf8")), [name]);
});

test("rejects a missing executable", async () => {
  await assert.rejects(launchProfile("missing-tabby-test-executable", "Test"), { code: "ENOENT" });
});

test("rejects an immediate CLI failure", async (t) => {
  const cli = fakeTabby(t, "process.exit(7)");
  await assert.rejects(launchProfile(cli, "Test"), /code 7/);
});

test("returns while a cold-started terminal is still running", async (t) => {
  const cli = fakeTabby(t, 'process.chdir(require("node:os").tmpdir()); setTimeout(() => process.exit(1), 2000)');
  await launchProfile(cli, "Test");
});
