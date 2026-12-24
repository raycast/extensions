import test from "node:test";
import assert from "node:assert/strict";
import { createTrashFinderSelection } from "../src/trashFinderSelection.ts";

function fixture(selection, confirm = true, fail = []) {
  const calls = [];
  const run = createTrashFinderSelection({
    getSelection: async () => {
      calls.push("selection");
      return selection.map((path) => ({ path }));
    },
    confirm: async (paths) => {
      calls.push(["confirm", paths]);
      return confirm;
    },
    trash: async (path) => {
      calls.push(["trash", path]);
      if (fail.includes(path)) throw new Error("denied");
    },
  });
  return { run, calls };
}
const destination = "/tmp/folder-search-test/destination";
test("empty selection does not prompt or trash", async () => {
  const { run, calls } = fixture([]);
  assert.equal((await run(destination)).kind, "empty");
  assert.deepEqual(calls, ["selection"]);
});
test("cancel leaves selection untouched", async () => {
  const { run, calls } = fixture(["/tmp/folder-search-test/a"], false);
  assert.equal((await run(destination)).kind, "cancelled");
  assert.equal(calls.length, 2);
});
test("confirmation precedes native trash of selected paths, not the destination", async () => {
  const paths = ["/tmp/folder-search-test/a", "/tmp/folder-search-test/b"];
  const { run, calls } = fixture(paths);
  assert.deepEqual(await run(destination), { kind: "done", moved: 2, failed: 0 });
  assert.deepEqual(calls, ["selection", ["confirm", paths], ...paths.map((path) => ["trash", path])]);
});
test("protects destination and its ancestor before confirming", async () => {
  for (const selected of [destination, `${destination}/../destination`, "/tmp/folder-search-test"]) {
    const { run, calls } = fixture([selected]);
    assert.equal((await run(destination)).kind, "protected");
    assert.deepEqual(calls, ["selection"]);
  }
});
test("same-prefix sibling is not a protected ancestor", async () => {
  const { run } = fixture([`${destination}-other`]);
  assert.deepEqual(await run(destination), { kind: "done", moved: 1, failed: 0 });
});
test("deduplicates exact selected paths and reports partial failures honestly", async () => {
  const a = "/tmp/folder-search-test/a",
    b = "/tmp/folder-search-test/b";
  const { run, calls } = fixture([a, a, b], true, [b]);
  assert.deepEqual(await run(destination), { kind: "done", moved: 1, failed: 1 });
  assert.deepEqual(calls, ["selection", ["confirm", [a, b]], ["trash", a], ["trash", b]]);
});
test("selection failure performs no destructive action", async () => {
  const run = createTrashFinderSelection({
    getSelection: async () => {
      throw Error("Finder unavailable");
    },
    confirm: async () => {
      assert.fail("confirmation");
    },
    trash: async () => {
      assert.fail("trash");
    },
  });
  assert.equal((await run(destination)).kind, "empty");
});
test("double invocation only reads and confirms once", async () => {
  let resolve;
  const pending = new Promise((r) => {
    resolve = r;
  });
  let selections = 0,
    trashes = 0;
  const run = createTrashFinderSelection({
    getSelection: async () => {
      selections++;
      return [{ path: "/tmp/folder-search-test/a" }];
    },
    confirm: async () => pending,
    trash: async () => {
      trashes++;
    },
  });
  const started = run(destination);
  assert.equal((await run(destination)).kind, "busy");
  resolve(true);
  assert.equal((await started).kind, "done");
  assert.equal(selections, 1);
  assert.equal(trashes, 1);
});

test("resolved aliases cannot bypass destination protection", async () => {
  const run = createTrashFinderSelection({
    getSelection: async () => [{ path: "/tmp/folder-search-test/alias" }],
    confirm: async () => {
      assert.fail("confirmation");
    },
    trash: async () => {
      assert.fail("trash");
    },
    resolvePath: async (p) => (p.endsWith("/alias") ? "/tmp/actual" : "/tmp/actual/destination"),
  });
  assert.equal((await run(destination)).kind, "protected");
});
test("unverifiable paths fail closed", async () => {
  const run = createTrashFinderSelection({
    getSelection: async () => [{ path: "/tmp/folder-search-test/a" }],
    confirm: async () => {
      assert.fail("confirmation");
    },
    trash: async () => {
      assert.fail("trash");
    },
    resolvePath: async () => {
      throw Error("unavailable");
    },
  });
  assert.equal((await run(destination)).kind, "protected");
});

test("real temporary directory symlink resolves to protected destination without touching files", async () => {
  const { mkdtemp, mkdir, symlink, realpath, stat, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = await mkdtemp(join(tmpdir(), "folder-search-trash-test-"));
  try {
    const parent = join(root, "parent");
    const target = join(parent, "destination");
    const alias = join(root, "alias");
    await mkdir(target, { recursive: true });
    await symlink(parent, alias);
    const run = createTrashFinderSelection({
      getSelection: async () => [{ path: alias }],
      confirm: async () => assert.fail("confirmation"),
      trash: async () => assert.fail("trash"),
      resolvePath: realpath,
    });
    assert.equal((await run(target)).kind, "protected");
    assert.equal((await stat(target)).isDirectory(), true);
  } finally {
    await rm(root, { recursive: true });
  }
});
