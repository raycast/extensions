import test from "node:test";
import assert from "node:assert/strict";
import { createTrashFinderSelection, inspectTrashPath } from "../src/trashFinderSelection.ts";

const identity = (resolved, ino = 1n) => ({ resolved, entryDev: 1n, entryIno: ino, targetDev: 1n, targetIno: ino });
const inspectPath = async (p) => identity(p);

function fixture(selection, confirm = true, fail = []) {
  const calls = [];
  const run = createTrashFinderSelection({
    inspectPath,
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
    inspectPath,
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
  const result = await run(destination);
  assert.equal(result.kind, "selectionError");
  assert.equal(result.error.message, "Finder unavailable");
});
test("double invocation only reads and confirms once", async () => {
  let resolve;
  const pending = new Promise((r) => {
    resolve = r;
  });
  let selections = 0,
    trashes = 0;
  const run = createTrashFinderSelection({
    inspectPath,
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
    inspectPath: async (p) => identity(p.endsWith("/alias") ? "/tmp/actual" : "/tmp/actual/destination"),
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
    inspectPath: async () => {
      throw Error("unavailable");
    },
  });
  assert.equal((await run(destination)).kind, "protected");
});

test("real temporary directory symlink resolves to protected destination without touching files", async () => {
  const { mkdtemp, mkdir, symlink, stat, rm } = await import("node:fs/promises");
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
      inspectPath: inspectTrashPath,
    });
    assert.equal((await run(target)).kind, "protected");
    assert.equal((await stat(target)).isDirectory(), true);
  } finally {
    await rm(root, { recursive: true });
  }
});

test("destination or source replacement during confirmation prevents all trash calls", async () => {
  for (const change of ["destination", "source", "ancestor"]) {
    let confirmed = false;
    const source = "/tmp/folder-search-test/a";
    const run = createTrashFinderSelection({
      getSelection: async () => [{ path: source }],
      confirm: async () => {
        confirmed = true;
        return true;
      },
      trash: async () => assert.fail("trash"),
      inspectPath: async (p) => {
        if (!confirmed) return identity(p);
        if (change === "destination" && p === destination) return identity(p, 2n);
        if (change === "source" && p === source) return identity(p, 2n);
        if (change === "ancestor" && p === source) return identity("/tmp/folder-search-test");
        return identity(p);
      },
    });
    assert.equal((await run(destination)).kind, "protected");
  }
});

test("replacement after first trash stops remainder and preserves honest partial receipt", async () => {
  const paths = ["/tmp/folder-search-test/a", "/tmp/folder-search-test/b", "/tmp/folder-search-test/c"];
  const trashed = [];
  const run = createTrashFinderSelection({
    getSelection: async () => paths.map((path) => ({ path })),
    confirm: async () => true,
    trash: async (p) => {
      trashed.push(p);
    },
    inspectPath: async (p) => identity(p, trashed.length && p === paths[1] ? 2n : 1n),
  });
  assert.deepEqual(await run(destination), { kind: "done", moved: 1, failed: 2 });
  assert.deepEqual(trashed, [paths[0]]);
});

test("authoritative outcome is reported before UI cleanup and a cleanup rejection never becomes a trash failure", async () => {
  const { presentTrashResult } = await import("../src/trashFinderSelection.ts");
  const calls = [];
  const receipt = await presentTrashResult(
    { moved: 1, failed: 1 },
    {
      showReport: async (report) => {
        calls.push(["report", report]);
      },
      showFallback: async () => assert.fail("fallback"),
      cleanup: async () => {
        calls.push(["cleanup"]);
        throw Error("Raycast unavailable");
      },
    },
  );
  assert.deepEqual(calls, [
    ["report", { title: "Some items could not be moved to Trash", message: "1 moved, 1 failed", failed: true }],
    ["cleanup"],
  ]);
  assert.deepEqual(receipt, { reported: true, cleanedUp: false });
});
test("all-failed result is explicit and does not close the window", async () => {
  const { presentTrashResult } = await import("../src/trashFinderSelection.ts");
  const receipt = await presentTrashResult(
    { moved: 0, failed: 2 },
    {
      showReport: async (report) =>
        assert.deepEqual(report, {
          title: "No items could be moved to Trash",
          message: "0 moved, 2 failed",
          failed: true,
        }),
      showFallback: async () => assert.fail("fallback"),
      cleanup: async () => assert.fail("cleanup"),
    },
  );
  assert.deepEqual(receipt, { reported: true, cleanedUp: true });
});
test("notification failure falls back to the same outcome, never a claim that trash failed", async () => {
  const { presentTrashResult } = await import("../src/trashFinderSelection.ts");
  const calls = [];
  const receipt = await presentTrashResult(
    { moved: 2, failed: 0 },
    {
      showReport: async () => {
        throw Error("toast transport unavailable");
      },
      showFallback: async (report) => {
        calls.push(report);
      },
      cleanup: async () => {
        calls.push("cleanup");
      },
    },
  );
  assert.deepEqual(calls, [{ title: "Moved to Trash", message: "2 moved", failed: false }, "cleanup"]);
  assert.deepEqual(receipt, { reported: true, cleanedUp: true });
});

test("unavailable receipt transports leave the window open instead of hiding the outcome", async () => {
  const { presentTrashResult } = await import("../src/trashFinderSelection.ts");
  const receipt = await presentTrashResult(
    { moved: 1, failed: 0 },
    {
      showReport: async () => {
        throw Error("toast unavailable");
      },
      showFallback: async () => {
        throw Error("HUD unavailable");
      },
      cleanup: async () => assert.fail("cleanup"),
    },
  );
  assert.deepEqual(receipt, { reported: false, cleanedUp: false });
});
