import { mkdir, readdir, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createFile, createFolder } from "../../src/lib/filesystem/create";
import { fingerprint } from "../../src/lib/filesystem/stat";
import { createJournal } from "../../src/lib/operations/journal";
import type { OperationType } from "../../src/lib/operations/types";
import { undoOperation } from "../../src/lib/operations/undo";
import { createMemoryStore } from "../../src/lib/storage/versioned";
import { fakeTrash, handlers, tempDir } from "../helpers";

async function recordCreate(path: string, type: OperationType) {
  const journal = createJournal(createMemoryStore(), { enabled: true, maxEntries: 100 });
  const print = await fingerprint(path);
  const op = await journal.record({ type, label: "Created", items: [{ path, fingerprint: print! }] });
  return { journal, op: op! };
}

describe("undo", () => {
  it("trashes an unchanged file", async () => {
    const dir = await tempDir();
    const { path } = await createFile({ dir, name: "a.txt", content: "hi" }, handlers().handlers);
    const { op } = await recordCreate(path, "create-file");
    const t = fakeTrash();
    const result = await undoOperation(op, t.trash);
    expect(result.status).toBe("undone");
    expect(t.trashed).toEqual([path]);
  });

  it("refuses a file edited after creation, even with the same size and mtime", async () => {
    const dir = await tempDir();
    const { path } = await createFile({ dir, name: "a.txt", content: "aaaa" }, handlers().handlers);
    const { op } = await recordCreate(path, "create-file");
    const before = op.items[0].fingerprint;
    await writeFile(path, "bbbb");
    await utimes(path, before.mtimeMs / 1000, before.mtimeMs / 1000);
    const t = fakeTrash();
    const result = await undoOperation(op, t.trash);
    expect(result.status).toBe("failed");
    expect(result.summary).toMatch(/changed/);
    expect(t.trashed).toEqual([]);
  });

  it("refuses a folder that is no longer empty but ignores .DS_Store", async () => {
    const dir = await tempDir();
    const { path } = await createFolder(dir, "f", handlers().handlers);
    const { op } = await recordCreate(path, "create-folder");
    await writeFile(join(path, ".DS_Store"), "");
    expect((await undoOperation(op, fakeTrash().trash)).status).toBe("undone");

    await mkdir(path);
    const second = await recordCreate(path, "create-folder");
    await writeFile(join(path, "work.txt"), "important");
    const t = fakeTrash();
    expect((await undoOperation(second.op, t.trash)).status).toBe("failed");
    expect(await readdir(path)).toEqual(["work.txt"]);
  });

  it("handles a file that was already removed", async () => {
    const dir = await tempDir();
    const { path } = await createFile({ dir, name: "a.txt" }, handlers().handlers);
    const { op } = await recordCreate(path, "create-file");
    await fakeTrash().trash(path);
    const result = await undoOperation(op, fakeTrash().trash);
    expect(result.status).toBe("undone");
    expect(result.summary).toMatch(/already removed/);
  });
});

describe("journal", () => {
  it("caps history, finds the latest undoable entry and marks it undone", async () => {
    const journal = createJournal(createMemoryStore(), { enabled: true, maxEntries: 10 });
    const print = { size: 0, mtimeMs: 1, ino: 1, dev: 1, isDirectory: false };
    for (let i = 0; i < 15; i += 1) {
      await journal.record({ type: "create-file", label: `op ${i}`, items: [{ path: `/x/${i}`, fingerprint: print }] });
    }
    expect((await journal.list()).length).toBe(10);
    const latest = await journal.latestUndoable();
    expect(latest?.label).toBe("op 14");
    await journal.setStatus(latest!.id, "undone");
    expect((await journal.latestUndoable())?.label).toBe("op 13");
  });

  it("records nothing when history is off", async () => {
    const journal = createJournal(createMemoryStore(), { enabled: false, maxEntries: 100 });
    expect(await journal.record({ type: "create-file", label: "x", items: [] })).toBeUndefined();
    expect(await journal.list()).toEqual([]);
  });

  it("never stores file contents", async () => {
    const storage = createMemoryStore();
    const dir = await tempDir();
    const { path } = await createFile({ dir, name: "secret.txt", content: "TOP-SECRET-VALUE" }, handlers().handlers);
    const journal = createJournal(storage, { enabled: true, maxEntries: 100 });
    await journal.record({
      type: "create-file",
      label: "Created secret.txt",
      items: [{ path, fingerprint: (await fingerprint(path))! }],
    });
    expect(JSON.stringify(storage.dump())).not.toContain("TOP-SECRET-VALUE");
  });
});
