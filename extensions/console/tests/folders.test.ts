import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { listFolders, resolveQuery, typedPath } from "../src/lib/folders.ts";

test("typed paths move, other text filters", () => {
  const resolve = (query: string) => Object.values(resolveQuery(query, "/Users/a/code", "/Users/a")).join(" | ");
  assert.equal(resolve(""), "/Users/a/code | ");
  assert.equal(resolve("web"), "/Users/a/code | web");
  assert.equal(resolve("web/src"), "/Users/a/code/web | src");
  assert.equal(resolve("~"), "/Users/a | ");
  assert.equal(resolve("~/Doc"), "/Users/a | Doc");
  assert.equal(resolve("~/Documents/"), "/Users/a/Documents | ");
  assert.equal(resolve(".."), "/Users/a | ");
  assert.equal(resolve("../x"), "/Users/a | x");
  assert.equal(resolve("/"), "/ | ");
  assert.equal(resolve("/us"), "/ | us");
});

test("only folders are listed, including links to folders", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "folders-"));
  try {
    for (const name of ["b 10", "b 2", ".git", "çalışma"]) await mkdir(path.join(root, name));
    await writeFile(path.join(root, "file.txt"), "");
    await symlink(path.join(root, "b 2"), path.join(root, "link"));
    await symlink(path.join(root, "missing"), path.join(root, "broken"));
    assert.deepEqual(await listFolders(root, false), ["b 2", "b 10", "çalışma", "link"]);
    assert.ok((await listFolders(root, true)).includes(".git"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("folders are suggested for cd and for plain paths only", () => {
  assert.equal(typedPath("cd ~/"), "~/");
  assert.equal(typedPath("cd web"), "web");
  assert.equal(typedPath("cd "), "");
  assert.equal(typedPath("cd 'my dir/"), "my dir/");
  assert.equal(typedPath("cd my\\ dir/"), "my dir/");
  assert.equal(typedPath("~/Doc"), "~/Doc");
  assert.equal(typedPath("../"), "../");
  for (const line of ["cd", "cd ~/x && ls", "ls ~/", "git status", "", "cdx ~/"])
    assert.equal(typedPath(line), undefined, line);
});
