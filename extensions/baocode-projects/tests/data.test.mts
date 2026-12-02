import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { checkDirectory, loadProjects, resolveDataDirectory } from "../src/lib/data.ts";

async function sandbox(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "baocode-raycast-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("Settings, environment, and pointer take precedence over the default directory", async (t) => {
  const home = await sandbox(t);
  const file = join(home, ".baocode/config-dir.json");
  const fallback = join(home, "Library/Application Support/baocode");
  assert.equal(await resolveDataDirectory(undefined, {}, home), fallback);
  await mkdir(join(home, ".baocode"));
  await writeFile(file, JSON.stringify({ previousDataDir: "/old" }));
  assert.equal(await resolveDataDirectory(undefined, {}, home), fallback);
  await writeFile(file, JSON.stringify({ dataDir: "~/my data" }));
  assert.equal(await resolveDataDirectory(undefined, { BAOCODE_DATA_DIR: "  " }, home), join(home, "my data"));
  await writeFile(file, "invalid json");
  const env = { BAOCODE_DATA_DIR: "  ~/env data  " };
  assert.equal(await resolveDataDirectory("/selected  ", env, home), "/selected  ");
  assert.equal(await resolveDataDirectory(undefined, env, home), join(home, "env data"));
  assert.equal(await resolveDataDirectory(undefined, { BAOCODE_DATA_DIR: "relative" }, home), resolve("relative"));
  await assert.rejects(resolveDataDirectory(undefined, {}, home), /config-dir.json.*JSON/);
});

test("An invalid pointer does not silently fall back to the default", async (t) => {
  const home = await sandbox(t);
  await mkdir(join(home, ".baocode"));
  for (const bad of [null, [], { dataDir: "relative" }, { dataDir: " " }, { dataDir: 3 }, { previousDataDir: 4 }]) {
    await writeFile(join(home, ".baocode/config-dir.json"), JSON.stringify(bad));
    await assert.rejects(resolveDataDirectory(undefined, {}, home), /config-dir.json/);
  }
});

test("Missing, unreadable, invalid, and empty state are distinguished", async (t) => {
  const directory = await sandbox(t);
  const file = join(directory, "state/state.json");
  await assert.rejects(loadProjects(directory), /state\.json was not found/);
  await mkdir(file, { recursive: true });
  await assert.rejects(loadProjects(directory), /Could not read .*state\.json/);
  await rm(file, { recursive: true });
  for (const bad of ["{", "null", "[]"]) {
    await writeFile(file, bad);
    await assert.rejects(loadProjects(directory), /state\.json.*JSON/);
  }
  await writeFile(file, "{}");
  assert.deepEqual(await loadProjects(directory), []);
  await writeFile(file, JSON.stringify({ ide: { recentFolders: ["/repo"] } }));
  assert.deepEqual(
    (await loadProjects(directory)).map((p) => p.path),
    ["/repo"],
  );
});

test("Missing folders and paths that are files are rejected when opening", async (t) => {
  const dir = await sandbox(t);
  const path = join(dir, "moved folder");
  await checkDirectory(dir);
  await assert.rejects(checkDirectory(path), /open the moved folder/);
  await writeFile(path, "not a directory");
  await assert.rejects(checkDirectory(path), /Folder not found/);
});
