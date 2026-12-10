import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { captureTask, cleanProjectName, createProject, ensureNote, findProjects } from "../api/captureTask.service";
import { listTasks, moveTask, scanTasks } from "../api/tasks.service";
import { clearUndo, undoLast, withUndo } from "../api/taskUndo";

vi.mock("@raycast/api");

const query = { property: "type", value: "project" };
let root: string;
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "md-tasks-empty-")));
  clearUndo();
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("starting from an empty folder", () => {
  it("lists nothing, then captures into a new Inbox note", async () => {
    expect(await scanTasks(root, query)).toEqual([]);
    expect(await findProjects(root, query)).toEqual([]);

    // What Capture Task does for the Inbox.
    await ensureNote(root, "Inbox.md");
    await captureTask(root, "Inbox.md", { title: "First task", due: new Date(2026, 11, 12) }, "Tasks");

    const tasks = await scanTasks(root, query);
    expect(tasks.map((t) => t.title)).toEqual(["First task"]);
    expect(listTasks(tasks, "inbox", "Inbox.md", "2026-12-10").map((t) => t.title)).toEqual(["First task"]);
  });

  it("moves a task into an Inbox that doesn't exist yet, and undoes it", async () => {
    await fs.writeFile(path.join(root, "Work.md"), "---\ntype: project\n---\n## Tasks\n\n- [ ] Ship it\n");
    const [task] = await scanTasks(root, query);

    await ensureNote(root, "Inbox.md");
    await withUndo(root, ["Work.md", "Inbox.md"], "Moved", () => moveTask(root, task, "Inbox.md", "Tasks", "prepend"));
    expect(await fs.readFile(path.join(root, "Inbox.md"), "utf8")).toContain("- [ ] Ship it");
    expect(await fs.readFile(path.join(root, "Work.md"), "utf8")).not.toContain("Ship it");

    await undoLast();
    expect(await fs.readFile(path.join(root, "Work.md"), "utf8")).toContain("- [ ] Ship it");
  });

  it("creates the Inbox when moving without the caller creating it first (menu bar)", async () => {
    await fs.writeFile(path.join(root, "Work.md"), "## Tasks\n\n- [ ] Loose\n");
    const [task] = await scanTasks(root, query);
    await moveTask(root, task, "Inbox.md", "Tasks", "prepend");
    expect(await fs.readFile(path.join(root, "Inbox.md"), "utf8")).toContain("- [ ] Loose");
  });
});

describe("createProject", () => {
  it("creates a project note that findProjects picks up, and captures into it", async () => {
    const project = await createProject(root, " Kitchen Renovation ", query, "Tasks", "Projects");
    expect(project).toMatchObject({
      title: "Kitchen Renovation",
      relativePath: path.join("Projects", "Kitchen Renovation.md"),
    });
    expect(await fs.readFile(path.join(root, project.relativePath), "utf8")).toBe(
      "---\ntype: project\n---\n\n## Tasks\n"
    );
    expect((await findProjects(root, query)).map((p) => p.title)).toEqual(["Kitchen Renovation"]);

    await captureTask(root, project.relativePath, { title: "Pick tiles" }, "Tasks");
    const [task] = await scanTasks(root, query);
    expect(task).toMatchObject({ title: "Pick tiles", inProject: true });
  });

  it("works at the top level and with custom project properties", async () => {
    const project = await createProject(root, "Taxes.md", { property: "tags", value: "area" }, "Todo", "");
    expect(project.relativePath).toBe("Taxes.md");
    expect(await fs.readFile(path.join(root, "Taxes.md"), "utf8")).toBe("---\ntags: area\n---\n\n## Todo\n");
  });

  it("refuses duplicates, bad names and folders outside the tasks folder", async () => {
    await createProject(root, "Home", query, "Tasks");
    await expect(createProject(root, "Home", query, "Tasks")).rejects.toThrow(/already exists/);
    expect(() => cleanProjectName("  ")).toThrow(/Enter a project name/);
    expect(() => cleanProjectName("a/b")).toThrow(/can't contain/);
    expect(() => cleanProjectName(".hidden")).toThrow(/start with a dot/);
    await expect(createProject(root, "Escape", query, "Tasks", "../outside")).rejects.toThrow(
      /inside the tasks folder/
    );
  });
});
