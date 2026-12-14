import assert from "node:assert/strict";
import { test } from "node:test";
import { composeText, countsFor } from "../src/helpers.ts";
import { createPaste, type ClipboardPort } from "../src/index.ts";

function fixture(items: readonly (string | undefined)[]) {
  const reads: number[] = [];
  const pastes: string[] = [];
  const clipboard: ClipboardPort = {
    async readText(offset) {
      reads.push(offset);
      return items[offset];
    },
    async pasteText(text) {
      pastes.push(text);
    },
  };
  return { clipboard, reads, pastes };
}

test("compose defaults to no separator and preserves original text", () => {
  const items = [" A ", "", "B\nC", " A "];
  assert.equal(composeText(items, { order: "newest-first" }), " A B\nC A ");
  assert.equal(composeText(items, { order: "oldest-first" }), " A B\nC A ");
  assert.equal(composeText(items, { order: "newest-first", separator: "" }), " A B\nC A ");
  assert.deepEqual(items, [" A ", "", "B\nC", " A "]);
});

test("the configured separator works in both orders without changing the operation interface", async () => {
  for (const separator of ["", " ", ", ", "\n", " • ", "\\n"]) {
    const { clipboard, reads, pastes } = fixture(["new", "", "old\ntext"]);
    const { pasteLast } = createPaste(clipboard, { max: 3, separator });
    assert.deepEqual(await pasteLast(3, "newest-first"), { ok: true });
    assert.deepEqual(await pasteLast(3, "oldest-first"), { ok: true });
    assert.deepEqual(pastes, [
      ["new", "", "old\ntext"].join(separator),
      ["old\ntext", "", "new"].join(separator),
    ]);
    assert.deepEqual(reads, [0, 1, 2, 0, 1, 2]);
  }
});

test("configuration is bound once and isolated between operations", async () => {
  const { clipboard, pastes } = fixture(["new", "old"]);
  const config = { separator: ", " };
  const first = createPaste(clipboard, config);
  config.separator = " ";
  const second = createPaste(clipboard, config);
  await first.pasteLast(2, "oldest-first");
  await second.pasteLast(2, "oldest-first");
  await createPaste(clipboard).pasteLast(2, "oldest-first");
  assert.deepEqual(pastes, ["old, new", "old new", "oldnew"]);
});

test("counts follow the configured API limit", () => {
  assert.deepEqual(countsFor(6), [2, 3, 4, 5, 6]);
  assert.deepEqual(countsFor(2), [2]);
  assert.deepEqual(countsFor(7), []);
});

test("the configured operation exposes exactly its supported counts", async () => {
  const { clipboard, reads, pastes } = fixture(["3", "2", "1"]);
  const operation = createPaste(clipboard, { max: 3 });
  assert.deepEqual(operation.counts, [2, 3]);
  assert.deepEqual(await operation.pasteLast(4, "newest-first"), {
    ok: false,
    reason: "invalid-count",
  });
  assert.deepEqual(reads, []);
  assert.deepEqual(pastes, []);
  assert.deepEqual(await operation.pasteLast(3, "oldest-first"), { ok: true });
  assert.deepEqual(pastes, ["123"]);
});

test("the default operation uses the Raycast history limit", () => {
  const { clipboard } = fixture([]);
  assert.deepEqual(createPaste(clipboard).counts, [2, 3, 4, 5, 6]);
});

test("the operation and its count list cannot be modified", () => {
  const { clipboard } = fixture([]);
  const operation = createPaste(clipboard);
  assert.equal(Reflect.set(operation.counts, 0, 99), false);
  assert.equal(Reflect.set(operation.counts, "length", 0), false);
  assert.equal(Reflect.set(operation, "counts", []), false);
  assert.equal(Reflect.set(operation, "pasteLast", () => Promise.resolve({ ok: true })), false);
  assert.deepEqual(operation.counts, [2, 3, 4, 5, 6]);
});

test("compose preserves whitespace, multiline text, duplicates and Unicode", () => {
  const items = ["  newest  ", "重复\ntext", "", "重复\ntext"];
  assert.equal(composeText(items, { order: "newest-first", separator: "\n" }), "  newest  \n重复\ntext\n\n重复\ntext");
  assert.deepEqual(items, ["  newest  ", "重复\ntext", "", "重复\ntext"]);
});

for (const count of [2, 3, 4, 5, 6]) {
  test(`pastes exactly ${count} items in visible history order in one operation`, async () => {
    const items = ["6", "5", "4", "3", "2", "1"];
    const { clipboard, reads, pastes } = fixture(items);
    assert.deepEqual(await createPaste(clipboard, { max: 6 }).pasteLast(count, "newest-first"), { ok: true });
    assert.deepEqual(reads, Array.from({ length: count }, (_, offset) => offset));
    assert.deepEqual(pastes, [items.slice(0, count).join("")]);
  });
}

test("the first visible entry is pasted before the second", async () => {
  const { clipboard, pastes } = fixture(["top entry", "second entry\nwith a line break"]);
  assert.deepEqual(await createPaste(clipboard, { max: 6 }).pasteLast(2, "newest-first"), { ok: true });
  assert.deepEqual(pastes, ["top entrysecond entry\nwith a line break"]);
});

test("oldest first preserves text and does not mutate the input", () => {
  const items = ["  newest  ", "重复\ntext", "", "重复\ntext"];
  assert.equal(composeText(items, { order: "oldest-first", separator: "\n" }), "重复\ntext\n\n重复\ntext\n  newest  ");
  assert.deepEqual(items, ["  newest  ", "重复\ntext", "", "重复\ntext"]);
});

const oldestFirstExamples = ["56", "456", "3456", "23456", "123456"];

for (const count of [2, 3, 4, 5, 6]) {
  test(`pastes the selected ${count} items oldest first in one operation`, async () => {
    const { clipboard, reads, pastes } = fixture(["6", "5", "4", "3", "2", "1"]);
    assert.deepEqual(await createPaste(clipboard, { max: 6 }).pasteLast(count, "oldest-first"), { ok: true });
    assert.deepEqual(reads, Array.from({ length: count }, (_, offset) => offset));
    assert.deepEqual(pastes, [oldestFirstExamples[count - 2]]);
  });
}

test("invalid limits and counts cause no clipboard operations", async () => {
  const { clipboard, reads, pastes } = fixture([]);
  for (const limit of [0, 1, -1, 2.5, NaN, Infinity, 7, 8, 2 ** 32 + 1, Number.MAX_SAFE_INTEGER]) {
    const operation = createPaste(clipboard, { max: limit });
    assert.deepEqual(countsFor(limit), []);
    assert.deepEqual(operation.counts, []);
    assert.deepEqual(await operation.pasteLast(2, "newest-first"), {
      ok: false,
      reason: "invalid-count",
    });
  }
  assert.deepEqual(reads, []);
  assert.deepEqual(pastes, []);
});

test("all configured count lists agree with actual paste admission", async () => {
  for (const max of [0, 2, 3, 4, 5, 6, 7, NaN, 2 ** 32 + 1]) {
    const { clipboard, reads, pastes } = fixture(["6", "5", "4", "3", "2", "1"]);
    const operation = createPaste(clipboard, { max: max });
    const expected = Number.isInteger(max) && max >= 2 && max <= 6
      ? [2, 3, 4, 5, 6].filter((count) => count <= max)
      : [];
    assert.deepEqual(operation.counts, expected);
    for (const count of [1, 2, 3, 4, 5, 6, 7, 2.5, NaN]) {
      const readCount = reads.length;
      const pasteCount = pastes.length;
      const supported = expected.includes(count);
      const result = await operation.pasteLast(count, "newest-first");
      assert.deepEqual(result, supported ? { ok: true } : { ok: false, reason: "invalid-count" });
      assert.equal(reads.length - readCount, supported ? count : 0);
      assert.equal(pastes.length - pasteCount, supported ? 1 : 0);
    }
  }
});

test("invalid counts cause no clipboard operations", async () => {
  const { clipboard, reads, pastes } = fixture([]);
  for (const count of [0, 1, 7, -1, 2.5, NaN, Infinity]) {
    assert.deepEqual(await createPaste(clipboard, { max: 6 }).pasteLast(count, "newest-first"), {
      ok: false,
      reason: "invalid-count",
    });
  }
  assert.deepEqual(reads, []);
  assert.deepEqual(pastes, []);
});

test("a missing or non-text entry prevents partial paste", async () => {
  const { clipboard, pastes } = fixture(["newest", undefined, "oldest"]);
  assert.deepEqual(await createPaste(clipboard, { max: 6 }).pasteLast(3, "newest-first"), { ok: false, reason: "unavailable" });
  assert.deepEqual(pastes, []);
});

test("a read failure prevents paste and does not expose clipboard data", async () => {
  const { clipboard, pastes } = fixture(["newest"]);
  const failing: ClipboardPort = {
    ...clipboard,
    async readText() {
      throw new Error("private data");
    },
  };
  assert.deepEqual(await createPaste(failing, { max: 6 }).pasteLast(2, "newest-first"), { ok: false, reason: "read-failed" });
  assert.deepEqual(pastes, []);
});

test("a failed paste is reported without retry", async () => {
  const { clipboard, pastes } = fixture(["newest", "oldest"]);
  const failing: ClipboardPort = {
    ...clipboard,
    async pasteText(text) {
      pastes.push(text);
      throw new Error("private data");
    },
  };
  assert.deepEqual(await createPaste(failing, { max: 6 }).pasteLast(2, "newest-first"), { ok: false, reason: "paste-failed" });
  assert.deepEqual(pastes, ["newestoldest"]);
});

test("all reads must finish before paste when newest completes first", async () => {
  let resolveOldest: (text: string) => void = () => assert.fail("reader not started");
  const oldest = new Promise<string>((resolve) => {
    resolveOldest = resolve;
  });
  const pastes: string[] = [];
  const clipboard: ClipboardPort = {
    readText: (offset) => (offset === 0 ? Promise.resolve("newest") : oldest),
    async pasteText(text) {
      pastes.push(text);
    },
  };
  const pending = createPaste(clipboard, { max: 6 }).pasteLast(2, "newest-first");
  assert.deepEqual(pastes, []);
  resolveOldest("oldest");
  assert.deepEqual(await pending, { ok: true });
  assert.deepEqual(pastes, ["newestoldest"]);
});

test("oldest can complete first without changing the paste order", async () => {
  let finishNewest: (text: string) => void = () => assert.fail("reader not started");
  const newest = new Promise<string>((resolve) => {
    finishNewest = resolve;
  });
  const pastes: string[] = [];
  const clipboard: ClipboardPort = {
    readText: (offset) => (offset === 0 ? newest : Promise.resolve("oldest")),
    async pasteText(text) {
      pastes.push(text);
    },
  };
  const pending = createPaste(clipboard).pasteLast(2, "newest-first");
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(pastes, []);
  finishNewest("newest");
  assert.deepEqual(await pending, { ok: true });
  assert.deepEqual(pastes, ["newestoldest"]);
});

test("read failure takes precedence over a missing entry in either offset order", async () => {
  for (const rejectedOffset of [0, 1]) {
    const { clipboard, pastes } = fixture([]);
    const failing: ClipboardPort = {
      ...clipboard,
      readText: (offset) =>
        offset === rejectedOffset ? Promise.reject(new Error("private")) : Promise.resolve(undefined),
    };
    assert.deepEqual(await createPaste(failing).pasteLast(2, "oldest-first"), {
      ok: false,
      reason: "read-failed",
    });
    assert.deepEqual(pastes, []);
  }
});

test("a rejected read does not release the operation while another read is pending", async () => {
  let finish: (value: string) => void = () => assert.fail("reader not started");
  const delayed = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const { clipboard, pastes } = fixture([]);
  const failing: ClipboardPort = {
    ...clipboard,
    readText: (offset) => (offset === 0 ? Promise.reject(new Error("private")) : delayed),
  };
  const pending = createPaste(failing, { max: 6 }).pasteLast(2, "newest-first");
  let settled = false;
  void pending.then(() => {
    settled = true;
  });

  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(settled, false);
  assert.deepEqual(pastes, []);
  finish("oldest");
  assert.deepEqual(await pending, { ok: false, reason: "read-failed" });
  assert.deepEqual(pastes, []);
});

test("a synchronous read throw is contained and every selected read is attempted", async () => {
  const { clipboard, pastes } = fixture([]);
  const offsets: number[] = [];
  const failing: ClipboardPort = {
    ...clipboard,
    readText(offset) {
      offsets.push(offset);
      if (offset === 0) throw new Error("private");
      return Promise.resolve("oldest");
    },
  };
  assert.deepEqual(await createPaste(failing, { max: 6 }).pasteLast(2, "oldest-first"), {
    ok: false,
    reason: "read-failed",
  });
  assert.deepEqual(offsets, [0, 1]);
  assert.deepEqual(pastes, []);
});
