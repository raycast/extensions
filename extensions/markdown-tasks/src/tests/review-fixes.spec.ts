import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { insertTask } from "../api/captureTask.service";
import { parsedYAMLFrontmatter } from "../api/frontmatter";
import { editTaskLine, lineEdits, moveTask, parseTasks } from "../api/tasks.service";

vi.mock("@raycast/api");

describe("code fences", () => {
  it("keeps a ``` example inside a ```` block out of the task list", () => {
    const content = [
      "````md",
      "```",
      "- [ ] example inside",
      "```",
      "- [ ] still example",
      "````",
      "- [ ] Real task",
    ].join("\n");
    expect(parseTasks(content, "A.md", false).map((t) => t.title)).toEqual(["Real task"]);
  });

  it("does not close a backtick fence with tildes", () => {
    const content = ["```", "~~~", "- [ ] example", "```", "- [ ] Real"].join("\n");
    expect(parseTasks(content, "A.md", false).map((t) => t.title)).toEqual(["Real"]);
  });

  it("ignores headings inside nested fences when inserting", () => {
    const content = ["````", "```", "## Tasks", "```", "````", "", "## Tasks", "", "- [ ] Old"].join("\n");
    const out = insertTask(content, "- [ ] New", "Tasks", "prepend").split("\n");
    expect(out.indexOf("- [ ] New")).toBeGreaterThan(6);
  });
});

describe("parsedYAMLFrontmatter", () => {
  it("keeps --- inside values", () => {
    expect(parsedYAMLFrontmatter('---\ntype: project\naliases: ["a---b"]\n---\nBody')).toEqual({
      type: "project",
      aliases: ["a---b"],
    });
  });
});

describe("note writes", () => {
  let root: string;
  const read = (n: string) => fs.readFile(path.join(root, n), "utf8");

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "fixes-"));
    await fs.writeFile(path.join(root, "A.md"), "## Tasks\n\n- [ ] One\n\t- note\n- [ ] Two\n");
    await fs.writeFile(path.join(root, "B.md"), "## Tasks\n");
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("keeps both of two concurrent edits to one note", async () => {
    const tasks = parseTasks(await read("A.md"), "A.md", false);
    await Promise.all(tasks.map((t) => editTaskLine(root, t, (l) => lineEdits.complete(l, "2026-01-01"))));
    const after = parseTasks(await read("A.md"), "A.md", false);
    expect(after.map((t) => t.status)).toEqual(["completed", "completed"]);
  });

  it("refuses to delete a moved task's source when its children changed", async () => {
    const [one] = parseTasks(await read("A.md"), "A.md", false);
    // An editor changes the child note while the destination is being written.
    const realOpen = fs.open.bind(fs);
    const spy = vi.spyOn(fs, "open").mockImplementationOnce(async (...args: Parameters<typeof fs.open>) => {
      const handle = await realOpen(...args);
      await fs.writeFile(path.join(root, "A.md"), "## Tasks\n\n- [ ] One\n\t- newer note\n- [ ] Two\n");
      return handle;
    });
    await expect(moveTask(root, one, "B.md", "Tasks", "prepend")).rejects.toThrow(/both notes/);
    spy.mockRestore();
    expect(await read("A.md")).toContain("newer note");
    expect(await read("B.md")).toContain("- [ ] One");
  });
});
