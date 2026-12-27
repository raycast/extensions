// Tests for src/time-entries/obsidian.ts: the snapshot and refold around an edit, with the CLI replaced
import { test } from "node:test";
import assert from "node:assert/strict";
import { evalArgs, withFolds } from "../src/time-entries/obsidian.ts";

const recorder = () => {
  const calls: string[] = [];
  const run = async (_cli: string, args: string[]) => {
    calls.push(args.join(" "));
  };
  return { calls, run };
};

test("names the vault before eval, and reaches the class under Plainday or CustomJS", () => {
  assert.deepEqual(evalArgs("/vaults/My Vault", "RefoldDailyNotes"), [
    "vault=My Vault",
    "eval",
    "code=window.plainday?.RefoldDailyNotes?.invoke()",
  ]);
});

test("with Obsidian running: snapshot, then the edit, then refold", async () => {
  const { calls, run } = recorder();
  const result = await withFolds(
    "/vaults/Demo",
    () => {
      calls.push("write");
      return "done";
    },
    { running: () => true, run, clis: [process.execPath] },
  );
  assert.equal(result, "done");
  assert.deepEqual(calls, [
    "vault=Demo eval code=window.plainday?.SnapshotDailyNotes?.invoke()",
    "write",
    "vault=Demo eval code=window.plainday?.RefoldDailyNotes?.invoke()",
  ]);
});

test("with Obsidian closed, or no CLI: only the edit", async () => {
  for (const opts of [
    { running: () => false, clis: [process.execPath] },
    { running: () => true, clis: ["/no/such/obsidian"] },
  ]) {
    const { calls, run } = recorder();
    await withFolds("/vaults/Demo", () => calls.push("write"), { ...opts, run });
    assert.deepEqual(calls, ["write"]);
  }
});

test("a failed edit sends no refold, and the error comes through", async () => {
  const { calls, run } = recorder();
  await assert.rejects(
    withFolds(
      "/vaults/Demo",
      () => {
        throw new Error("changed");
      },
      { running: () => true, run, clis: [process.execPath] },
    ),
    /changed/,
  );
  assert.deepEqual(calls, ["vault=Demo eval code=window.plainday?.SnapshotDailyNotes?.invoke()"]);
});
