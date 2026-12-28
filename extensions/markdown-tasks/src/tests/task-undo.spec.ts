import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { lineEdits, editTaskLine, moveTask, parseTasks } from "../api/tasks.service";
import { clearUndo, lastUndo, undoLast, withUndo } from "../api/taskUndo";

vi.mock("@raycast/api");

describe("task undo", () => {
  let root: string;
  const read = (n: string) => fs.readFile(path.join(root, n), "utf8");

  beforeEach(async () => {
    clearUndo();
    root = await fs.mkdtemp(path.join(os.tmpdir(), "undo-"));
    await fs.writeFile(path.join(root, "A.md"), "## Tasks\n\n- [ ] One\n\t- note\n- [ ] Two\n");
    await fs.writeFile(path.join(root, "B.md"), "## Tasks\n");
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const task = async (title: string) => parseTasks(await read("A.md"), "A.md", true).find((t) => t.title === title)!;

  it("restores a line edit", async () => {
    const before = await read("A.md");
    const one = await task("One");
    await withUndo("Completed", () => editTaskLine(root, one, (l) => lineEdits.complete(l)));
    expect(await read("A.md")).not.toBe(before);
    expect((await undoLast())?.label).toBe("Completed");
    expect(await read("A.md")).toBe(before);
    expect(lastUndo()).toBeUndefined();
  });

  it("restores both notes after a move", async () => {
    const [a, b] = [await read("A.md"), await read("B.md")];
    const one = await task("One");
    await withUndo("Moved", () => moveTask(root, one, "B.md", "Tasks", "prepend"));
    expect(await read("B.md")).toContain("- [ ] One");
    await undoLast();
    expect([await read("A.md"), await read("B.md")]).toEqual([a, b]);
  });

  it("never loses a moved task when restoring the source fails", async () => {
    const one = await task("One");
    await withUndo("Moved", () => moveTask(root, one, "B.md", "Tasks", "prepend"));
    const movedB = await read("B.md");
    await fs.chmod(path.join(root, "A.md"), 0o444);
    try {
      await expect(undoLast()).rejects.toThrow();
    } finally {
      await fs.chmod(path.join(root, "A.md"), 0o644);
    }
    expect(await read("B.md")).toBe(movedB);
    expect(lastUndo()?.label).toBe("Moved");
  });

  it("puts back restored notes when a later restore fails", async () => {
    const one = await task("One");
    await withUndo("Moved", () => moveTask(root, one, "B.md", "Tasks", "prepend"));
    const [movedA, movedB] = [await read("A.md"), await read("B.md")];
    await fs.chmod(path.join(root, "B.md"), 0o444);
    try {
      await expect(undoLast()).rejects.toThrow();
    } finally {
      await fs.chmod(path.join(root, "B.md"), 0o644);
    }
    expect([await read("A.md"), await read("B.md")]).toEqual([movedA, movedB]);
  });

  it("undoes in reverse order", async () => {
    const before = await read("A.md");
    await withUndo("1", async () => editTaskLine(root, await task("One"), (l) => l + " x"));
    await withUndo("2", async () => editTaskLine(root, await task("Two"), (l) => l + " y"));
    expect((await undoLast())?.label).toBe("2");
    expect((await undoLast())?.label).toBe("1");
    expect(await read("A.md")).toBe(before);
  });

  it("refuses when the note changed since, and keeps the entry", async () => {
    await withUndo("Edit", async () => editTaskLine(root, await task("One"), (l) => l + " x"));
    await fs.appendFile(path.join(root, "A.md"), "- [ ] Typed in another app\n");
    await expect(undoLast()).rejects.toThrow("changed");
    expect(await read("A.md")).toContain("Typed in another app");
    expect(lastUndo()?.label).toBe("Edit");
  });

  it("records nothing when nothing changed", async () => {
    await withUndo("Noop", async () => undefined);
    expect(lastUndo()).toBeUndefined();
  });

  it("undoes only its own edit when two edits to one note overlap", async () => {
    const [one, two] = [await task("One"), await task("Two")];
    await Promise.all([
      withUndo("1", () => editTaskLine(root, one, (l) => lineEdits.complete(l, "2026-01-01"))),
      withUndo("2", () => editTaskLine(root, two, (l) => lineEdits.complete(l, "2026-01-01"))),
    ]);
    // Either edit may finish last; undo must revert exactly that one.
    const undone = await undoLast();
    const statuses = parseTasks(await read("A.md"), "A.md", true).map((t) => t.status);
    expect(statuses).toEqual(undone?.label === "2" ? ["completed", "open"] : ["open", "completed"]);
  });
});
