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
    await withUndo(root, ["A.md"], "Completed", () => editTaskLine(root, one, (l) => lineEdits.complete(l)));
    expect(await read("A.md")).not.toBe(before);
    expect((await undoLast())?.label).toBe("Completed");
    expect(await read("A.md")).toBe(before);
    expect(lastUndo()).toBeUndefined();
  });

  it("restores both notes after a move", async () => {
    const [a, b] = [await read("A.md"), await read("B.md")];
    const one = await task("One");
    await withUndo(root, ["A.md", "B.md"], "Moved", () => moveTask(root, one, "B.md", "Tasks", "prepend"));
    expect(await read("B.md")).toContain("- [ ] One");
    await undoLast();
    expect([await read("A.md"), await read("B.md")]).toEqual([a, b]);
  });

  it("undoes in reverse order", async () => {
    const before = await read("A.md");
    await withUndo(root, ["A.md"], "1", async () => editTaskLine(root, await task("One"), (l) => l + " x"));
    await withUndo(root, ["A.md"], "2", async () => editTaskLine(root, await task("Two"), (l) => l + " y"));
    expect((await undoLast())?.label).toBe("2");
    expect((await undoLast())?.label).toBe("1");
    expect(await read("A.md")).toBe(before);
  });

  it("refuses when the note changed since, and keeps the entry", async () => {
    await withUndo(root, ["A.md"], "Edit", async () => editTaskLine(root, await task("One"), (l) => l + " x"));
    await fs.appendFile(path.join(root, "A.md"), "- [ ] Typed in another app\n");
    await expect(undoLast()).rejects.toThrow("changed");
    expect(await read("A.md")).toContain("Typed in another app");
    expect(lastUndo()?.label).toBe("Edit");
  });

  it("records nothing when nothing changed", async () => {
    await withUndo(root, ["A.md"], "Noop", async () => undefined);
    expect(lastUndo()).toBeUndefined();
  });
});
