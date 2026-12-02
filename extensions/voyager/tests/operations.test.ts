import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstat, mkdir, mkdtemp, readFile, readdir, readlink, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { observeSelection, runEntryOperation } from "../src/lib/voyager/operations.ts";

const darwinOnly = { skip: process.platform !== "darwin" };
const unexpectedTrash = async () => {
  throw new Error("Trash was not requested");
};

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "voyager-operation-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, "Source");
  const destination = join(root, "Destination");
  await Promise.all([mkdir(source), mkdir(destination)]);
  return { root, source, destination };
}

async function selection(path: string) {
  const entry = await observeSelection(path);
  assert.ok(entry);
  return entry;
}

test("copies a folder with its macOS extended attributes and preserves symbolic links", darwinOnly, async (t) => {
  const { source, destination } = await fixture(t);
  const folder = join(source, "A folder");
  await mkdir(folder);
  const item = join(folder, "report%20copy.txt");
  await writeFile(item, "original");
  await symlink("report%20copy.txt", join(folder, "link"));
  execFileSync("/usr/bin/xattr", ["-w", "com.voyager.test", "fixture", item]);

  assert.equal(
    await runEntryOperation(
      await selection(folder),
      {
        kind: "copy",
        directory: await selection(destination),
      },
      unexpectedTrash,
    ),
    "done",
  );

  const copied = join(destination, "A folder");
  assert.equal(await readFile(join(copied, "report%20copy.txt"), "utf8"), "original");
  assert.equal(await readlink(join(copied, "link")), "report%20copy.txt");
  assert.equal(
    execFileSync("/usr/bin/xattr", ["-p", "com.voyager.test", join(copied, "report%20copy.txt")], {
      encoding: "utf8",
    }).trim(),
    "fixture",
  );
  assert.equal(await readFile(item, "utf8"), "original");
});

test("moves a file without changing its identity or overwriting a destination", darwinOnly, async (t) => {
  const { source, destination } = await fixture(t);
  const item = join(source, "report%20copy 한.txt");
  const target = join(destination, "report%20copy 한.txt");
  await writeFile(item, "original");
  const selected = await selection(item);
  const directory = await selection(destination);
  await writeFile(target, "existing");
  assert.equal(await runEntryOperation(selected, { kind: "move", directory }, unexpectedTrash), "destination_exists");
  assert.equal(await readFile(target, "utf8"), "existing");
  assert.equal(await readFile(item, "utf8"), "original");

  await rename(target, join(destination, "kept.txt"));
  assert.equal(await runEntryOperation(selected, { kind: "move", directory }, unexpectedTrash), "done");
  assert.equal((await lstat(target, { bigint: true })).ino, selected.stat.ino);
  await assert.rejects(lstat(item), { code: "ENOENT" });
});

test("concurrent moves cannot clobber a destination created by the other action", darwinOnly, async (t) => {
  const { root, source, destination } = await fixture(t);
  const other = join(root, "Other");
  await mkdir(other);
  const first = join(source, "same.txt");
  const second = join(other, "same.txt");
  await Promise.all([writeFile(first, "first"), writeFile(second, "second")]);
  const directory = await selection(destination);
  const selected = await Promise.all([selection(first), selection(second)]);
  const results = await Promise.all(
    selected.map((entry) => runEntryOperation(entry, { kind: "move", directory }, unexpectedTrash)),
  );
  assert.deepEqual(results.slice().sort(), ["destination_exists", "done"]);
  const winner = results[0] === "done" ? "first" : "second";
  assert.equal(await readFile(join(destination, "same.txt"), "utf8"), winner);
  assert.equal(await readFile(winner === "first" ? second : first, "utf8"), winner === "first" ? "second" : "first");
});

test("refuses a stale source or destination instead of acting on the replacement", async (t) => {
  const { root, source, destination } = await fixture(t);
  const item = join(source, "report.txt");
  await writeFile(item, "original");
  const original = await selection(item);
  const directory = await selection(destination);
  await rename(item, join(source, "old.txt"));
  await writeFile(item, "replacement");
  let trashed = false;
  assert.equal(
    await runEntryOperation(original, { kind: "trash" }, async () => {
      trashed = true;
    }),
    "target_missing",
  );
  assert.equal(trashed, false);
  await rename(destination, join(root, "Old Destination"));
  await mkdir(destination);
  assert.equal(
    await runEntryOperation(await selection(item), { kind: "copy", directory }, unexpectedTrash),
    "target_missing",
  );
  assert.equal(await readFile(item, "utf8"), "replacement");
  await assert.rejects(lstat(join(destination, "report.txt")), { code: "ENOENT" });
});

test("sends the staged selection to Trash while keeping a new item at the original path", darwinOnly, async (t) => {
  const { source, destination } = await fixture(t);
  const item = join(source, "report.txt");
  await writeFile(item, "selected document");
  const selected = await selection(item);
  let stagedPath: string | undefined;
  const result = await runEntryOperation(selected, { kind: "trash" }, async (path) => {
    stagedPath = path;
    assert.notEqual(path, item, "Trash must receive the staged path");
    assert.equal((await lstat(path, { bigint: true })).ino, selected.stat.ino);
    await writeFile(item, "new document", { flag: "wx" });
    await rename(path, join(destination, "report.txt"));
  });
  assert.notEqual(stagedPath, item, "Trash must receive the staged path");
  assert.equal(result, "done");
  assert.equal(await readFile(item, "utf8"), "new document");
  assert.equal(await readFile(join(destination, "report.txt"), "utf8"), "selected document");
  assert.deepEqual(await readdir(source), ["report.txt"]);
});

test("keeps the staged item recoverable when rollback would overwrite another item", darwinOnly, async (t) => {
  const { source } = await fixture(t);
  const item = join(source, "report.txt");
  await writeFile(item, "original document");
  let stagedPath: string | undefined;
  const result = await runEntryOperation(await selection(item), { kind: "trash" }, async (path) => {
    stagedPath = path;
    await writeFile(item, "new document", { flag: "wx" });
    throw new Error("Trash failed");
  });
  assert.equal(result, "recovery_required");
  assert.ok(stagedPath);
  assert.match(stagedPath, /\/Voyager Recovery /);
  assert.equal(await readFile(stagedPath, "utf8"), "original document");
  assert.equal(await readFile(item, "utf8"), "new document");
});

test("reports denied or unconfirmed Trash requests and only succeeds when the item is gone", darwinOnly, async (t) => {
  const { source, destination } = await fixture(t);
  const item = join(source, "report.txt");
  await writeFile(item, "original");
  assert.equal(
    await runEntryOperation(await selection(item), { kind: "trash" }, async () => {
      throw Object.assign(new Error("permission denied"), { code: "EACCES" });
    }),
    "permission_denied",
  );
  assert.equal(await readFile(item, "utf8"), "original");
  assert.equal(await runEntryOperation(await selection(item), { kind: "trash" }, async () => {}), "unconfirmed");
  assert.equal(await readFile(item, "utf8"), "original");
  assert.equal(
    await runEntryOperation(await selection(item), { kind: "trash" }, (path) =>
      rename(path, join(destination, "report.txt")),
    ),
    "done",
  );
  assert.equal(await readFile(join(destination, "report.txt"), "utf8"), "original");
});
