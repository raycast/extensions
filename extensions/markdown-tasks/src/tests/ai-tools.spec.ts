import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { getPreferenceValues } from "@raycast/api";
import {
  createTasks,
  editBlock,
  filterTasks,
  findTaskById,
  queryTasks,
  removeTask,
  taskId,
  toDrafts,
  toolContext,
  updateTask,
} from "../api/aiTools.service";
import { Project } from "../api/captureTask.service";
import { parseTasks } from "../api/tasks.service";

vi.mock("@raycast/api");

const projects: Project[] = [
  { title: "Configurator", relativePath: "Projects/Configurator.md", aliases: ["config"], lastModified: 2 },
  { title: "SES", relativePath: "Projects/SES.md", aliases: [], lastModified: 1 },
];

describe("toDrafts", () => {
  it("routes by title or alias, sends unknown projects to Inbox with a warning, drops bad dates", () => {
    const drafts = toDrafts(
      [
        { title: "Fix PDU", project: "config", when: "2026-12-18" },
        { title: "Call Dan", project: "Nope", due: "friday" },
        { title: "File expenses", project: "Inbox" },
        { title: "  " },
      ],
      projects,
      "Inbox.md"
    );
    expect(drafts).toHaveLength(3);
    expect(drafts[0]).toMatchObject({ projectPath: "Projects/Configurator.md", when: "2026-12-18", warnings: [] });
    expect(drafts[1].projectPath).toBeUndefined();
    expect(drafts[1].due).toBeUndefined();
    expect(drafts[1].warnings).toEqual(['Ignored due "friday" (use yyyy-mm-dd)', 'No project "Nope"; added to Inbox']);
    expect(drafts[2].projectPath).toBeUndefined();
    expect(drafts[2].warnings).toEqual([]);
  });

  it("tags waiting tasks and gives them the default follow-up", () => {
    const [d] = toDrafts([{ title: "Contract from Alex", waiting: true }], projects, "Inbox.md", "2026-12-21");
    expect(d.title).toBe("Contract from Alex #waiting");
    expect(d.when).toBe("2026-12-21");
  });
});

describe("filterTasks", () => {
  const note = [
    "- [ ] Overdue thing 📅 2026-12-10",
    "- [ ] Today thing ⏳ 2026-12-17",
    "- [ ] Later thing ⏳ 2026-12-30",
    "- [ ] Someday thing",
    "\t- about netsuite",
    "- [x] Done thing ✅ 2026-12-16",
    "- [ ] Contract from Alex #waiting ⏳ 2026-12-21",
  ].join("\n");
  const tasks = [...parseTasks(note, "Projects/SES.md", true), ...parseTasks("- [ ] Inbox thing", "Inbox.md", false)];
  const titles = (q: Parameters<typeof filterTasks>[1]) =>
    filterTasks(tasks, q, projects, "Inbox.md", "2026-12-17").tasks.map((t) => t.title);

  it("filters by list, overdue first", () => {
    expect(titles({ list: "today" })).toEqual(["Overdue thing", "Today thing"]);
    expect(titles({ list: "overdue" })).toEqual(["Overdue thing"]);
    expect(titles({ list: "inbox" })).toEqual(["Inbox thing"]);
    expect(titles({ list: "waiting" })).toEqual(["Contract from Alex #waiting"]);
    expect(titles({ list: "completed" })).toEqual(["Done thing"]);
  });

  it("filters by date range, project and search words (notes included)", () => {
    expect(titles({ from: "2026-12-17", to: "2026-12-23" })).toEqual(["Today thing", "Contract from Alex #waiting"]);
    expect(titles({ project: "Inbox" })).toEqual(["Inbox thing"]);
    expect(titles({ search: "netsuite" })).toEqual(["Someday thing"]);
    expect(titles({ list: "completed", from: "2026-12-17" })).toEqual([]);
  });

  it("limits but reports the total", () => {
    const r = filterTasks(tasks, { limit: 2 }, projects, "Inbox.md", "2026-12-17");
    expect(r.tasks).toHaveLength(2);
    expect(r.total).toBe(6);
  });
});

describe("editBlock", () => {
  const block = ["- [ ] Fix PDU ⏳ 2026-12-18", "\t- old note"];

  it("sets and clears dates, keeps notes unless given", () => {
    expect(editBlock(block, { id: "x", when: "none", due: "2026-12-20" })).toEqual([
      "- [ ] Fix PDU 📅 2026-12-20",
      "\t- old note",
    ]);
  });

  it("replaces notes and completes", () => {
    expect(editBlock(block, { id: "x", notes: "a\nb", status: "completed" }, undefined, "2026-12-17")).toEqual([
      "- [x] Fix PDU ⏳ 2026-12-18 ✅ 2026-12-17",
      "\t- a",
      "\t- b",
    ]);
  });

  it("keeps #waiting through a rename and keeps an existing When when marking waiting", () => {
    expect(editBlock(["- [ ] Contract #waiting"], { id: "x", title: "Signed contract" })[0]).toBe(
      "- [ ] Signed contract #waiting"
    );
    expect(editBlock(block, { id: "x", waiting: true }, "2026-12-21")[0]).toBe("- [ ] Fix PDU #waiting ⏳ 2026-12-18");
    expect(editBlock(["- [ ] Fix PDU"], { id: "x", waiting: true }, "2026-12-21")[0]).toBe(
      "- [ ] Fix PDU #waiting ⏳ 2026-12-21"
    );
  });

  it("treats empty strings as no change; only none clears", () => {
    expect(editBlock(block, { id: "x", title: "", when: "", due: "", notes: "" })).toEqual(block);
    expect(editBlock(block, { id: "x", notes: "none" })).toEqual(["- [ ] Fix PDU ⏳ 2026-12-18"]);
  });

  it("adds notes below the existing ones", () => {
    expect(editBlock(block, { id: "x", addNotes: "new" })).toEqual([...block, "\t- new"]);
  });

  it("rejects bad dates", () => {
    expect(() => editBlock(block, { id: "x", due: "friday" })).toThrow("yyyy-mm-dd");
  });
});

describe("tools against a folder", () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "ai-tools-")));
    await fs.mkdir(path.join(root, "Projects"));
    await fs.writeFile(
      path.join(root, "Projects/SES.md"),
      "---\ntype: project\n---\n\n## Tasks\n\n- [ ] Finish NetSuite report 📅 2026-12-16\n"
    );
    vi.mocked(getPreferenceValues).mockReturnValue({ tasksFolder: root, excludedFolders: "", waitingFollowUp: "none" });
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("creates, edits, moves and deletes by id", async () => {
    const ctx = await toolContext();
    const created = await createTasks(ctx, [
      { title: "Email Dan", project: "SES", due: "2026-12-18" },
      { title: "Call mom" },
    ]);
    expect(created.failed).toBeUndefined();
    const email = created.created[0] as { id: string; project: string };
    expect(email.project).toBe("SES");
    expect(await fs.readFile(path.join(root, "Inbox.md"), "utf8")).toContain("- [ ] Call mom");

    const updated = (await updateTask(ctx, { id: email.id, title: "Email Dan the report", project: "Inbox" })) as {
      id: string;
      project: string;
    };
    expect(updated.project).toBe("Inbox");
    expect(await fs.readFile(path.join(root, "Projects/SES.md"), "utf8")).not.toContain("Email Dan");
    expect(await fs.readFile(path.join(root, "Inbox.md"), "utf8")).toContain(
      "- [ ] Email Dan the report 📅 2026-12-18"
    );

    // The old id is gone once the line changed.
    await expect(findTaskById(ctx, email.id)).rejects.toThrow("not found");

    await removeTask(ctx, updated.id);
    expect(await fs.readFile(path.join(root, "Inbox.md"), "utf8")).not.toContain("Email Dan");
  });

  it("ids survive tasks added above", async () => {
    const ctx = await toolContext();
    const { tasks } = await queryTasks(ctx, { search: "netsuite" });
    await createTasks(ctx, [{ title: "New top task", project: "SES" }]);
    const found = await findTaskById(ctx, tasks[0].id);
    expect(found.title).toBe("Finish NetSuite report");
    expect(taskId(found)).toBe(tasks[0].id);
  });

  it("writes dates in the Date Format preference (inline fields)", async () => {
    vi.mocked(getPreferenceValues).mockReturnValue({
      tasksFolder: root,
      excludedFolders: "",
      waitingFollowUp: "3",
      dateFormat: "dataview",
    });
    const ctx = await toolContext();
    const { created } = await createTasks(ctx, [
      { title: "Send recording", when: "2026-12-18", due: "2026-12-19" },
      { title: "Contract from Alex", waiting: true },
    ]);
    const inbox = await fs.readFile(path.join(root, "Inbox.md"), "utf8");
    expect(inbox).toContain("- [ ] Send recording [scheduled:: 2026-12-18] [due:: 2026-12-19]");
    expect(inbox).toMatch(/- \[ \] Contract from Alex #waiting \[scheduled:: \d{4}-\d{2}-\d{2}\]/);
    expect(inbox).not.toMatch(/[⏳📅]/u);

    await updateTask(ctx, { id: (created[0] as { id: string }).id, due: "2026-12-22", status: "completed" });
    expect(await fs.readFile(path.join(root, "Inbox.md"), "utf8")).toMatch(
      /- \[x\] Send recording \[scheduled:: 2026-12-18\] \[due:: 2026-12-22\] \[completion:: \d{4}-\d{2}-\d{2}\]/
    );
    // An existing emoji task keeps its own format when edited.
    const { tasks } = await queryTasks(ctx, { search: "netsuite" });
    await updateTask(ctx, { id: tasks[0].id, when: "2026-12-18" });
    expect(await fs.readFile(path.join(root, "Projects/SES.md"), "utf8")).toContain(
      "- [ ] Finish NetSuite report ⏳ 2026-12-18 📅 2026-12-16"
    );
  });

  it("refuses unknown projects on move", async () => {
    const ctx = await toolContext();
    const { tasks } = await queryTasks(ctx, {});
    await expect(updateTask(ctx, { id: tasks[0].id, project: "Nope" })).rejects.toThrow('No project "Nope"');
  });
});
