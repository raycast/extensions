import assert from "node:assert/strict";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { terminalDirectory } from "../src/lib/terminal-directory.ts";

test("opens folders directly and files in their parent", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "Ray's 測試 "));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'a "file".txt');
  await writeFile(file, "");
  assert.equal(await terminalDirectory(dir), dir);
  assert.equal(await terminalDirectory(file), dir);
  const alias = join(dir, "alias");
  await symlink(dir, alias);
  assert.equal(await terminalDirectory(alias), alias);
  await assert.rejects(terminalDirectory(join(dir, "missing")), { code: "ENOENT" });
});
