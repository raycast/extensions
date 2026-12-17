import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { findProjects } from "../api/captureTask.service";
import { buildProjectContext, DraftTask, ProjectContext, saveDrafts, saveOrder } from "../api/drafts.service";
import { parseTasks } from "../api/tasks.service";

vi.mock("@raycast/api");

const projects: ProjectContext[] = [
  {
    title: "Configurator",
    relativePath: "Configurator.md",
    aliases: ["config"],
    description: "Product configurator app: PDU templates, costing",
    lastModified: 2,
    recentTasks: ["Fix PDU template", "Draft costing designs"],
  },
  { title: "SES", relativePath: "SES.md", aliases: [], lastModified: 1, recentTasks: [] },
];

describe("buildProjectContext", () => {
  const note = "## Tasks\n\n- [ ] Newest\n\t- [ ] child\n- [ ] Middle\n- [x] Oldest\n";
  const tasks = parseTasks(note, "Configurator.md", true);
  const base = projects.map((p) => ({ ...p, recentTasks: undefined }));

  it("takes top-level tasks in file order, reversed for append", () => {
    expect(buildProjectContext(base, tasks, "prepend", 15, 2)[0].recentTasks).toEqual(["Newest", "Middle"]);
    expect(buildProjectContext(base, tasks, "append", 15, 2)[0].recentTasks).toEqual(["Oldest", "Middle"]);
  });

  it("only details the most recent projects", () => {
    const ctx = buildProjectContext(base, tasks, "prepend", 0);
    expect(ctx[0].recentTasks).toEqual([]);
    expect(ctx).toHaveLength(2);
  });
});

describe("saving drafts", () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "drafts-"));
    await fs.writeFile(
      path.join(root, "Configurator.md"),
      "---\ntype: project\ndescription: Configurator app\n---\n## Tasks\n\n- [ ] Old\n"
    );
    await fs.writeFile(path.join(root, "Tasks.md"), "## Tasks\n");
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const target = (position: "prepend" | "append") => ({
    rootPath: root,
    inboxNotePath: "Tasks.md",
    heading: "Tasks",
    position,
    creationDate: false,
  });

  const drafts: DraftTask[] = [
    { id: "1", title: "First", projectPath: "Configurator.md", when: "2026-11-17", warnings: [] },
    { id: "2", title: "Second", projectPath: "Configurator.md", notes: "detail", warnings: [] },
    { id: "3", title: "Inbox one", warnings: [] },
  ];

  it("reverses for prepend only", () => {
    expect(saveOrder([1, 2, 3], "prepend")).toEqual([3, 2, 1]);
    expect(saveOrder([1, 2, 3], "append")).toEqual([1, 2, 3]);
  });

  it("writes every draft, in dictated order, to the same note without losing any", async () => {
    const r = await saveDrafts(drafts, target("prepend"));
    expect(r.error).toBeUndefined();
    expect(r.savedIds.sort()).toEqual(["1", "2", "3"]);
    expect(await fs.readFile(path.join(root, "Configurator.md"), "utf8")).toContain(
      "## Tasks\n\n- [ ] First ⏳ 2026-11-17\n- [ ] Second\n\t- detail\n- [ ] Old\n"
    );
    expect(await fs.readFile(path.join(root, "Tasks.md"), "utf8")).toContain("- [ ] Inbox one");
  });

  it("keeps dictated order when appending", async () => {
    await saveDrafts(drafts.slice(0, 2), target("append"));
    expect(await fs.readFile(path.join(root, "Configurator.md"), "utf8")).toContain(
      "- [ ] Old\n- [ ] First ⏳ 2026-11-17\n- [ ] Second\n\t- detail"
    );
  });

  it("stops at the first failure and reports what was saved", async () => {
    const bad: DraftTask = { id: "x", title: "Bad", projectPath: "Missing.md", warnings: [] };
    const r = await saveDrafts([drafts[0], bad, drafts[2]], target("append"));
    expect(r.savedIds).toEqual(["1"]);
    expect(r.error?.draft.id).toBe("x");
  });

  it("creates a missing Inbox note, including folders", async () => {
    const r = await saveDrafts([{ id: "i", title: "Loose task", warnings: [] }], {
      ...target("prepend"),
      inboxNotePath: "Inbox/Inbox.md",
    });
    expect(r.error).toBeUndefined();
    expect(await fs.readFile(path.join(root, "Inbox", "Inbox.md"), "utf8")).toBe("## Tasks\n\n- [ ] Loose task\n");
  });

  it("won't create an Inbox outside the tasks folder", async () => {
    const r = await saveDrafts([{ id: "i", title: "x", warnings: [] }], {
      ...target("prepend"),
      inboxNotePath: "../Escape.md",
    });
    expect(r.error?.message).toMatch(/inside the tasks folder/);
    await expect(fs.access(path.join(root, "..", "Escape.md"))).rejects.toThrow();
  });

  it("reads project descriptions from frontmatter", async () => {
    const found = await findProjects(root, { property: "type", value: "project" });
    expect(found[0].description).toBe("Configurator app");
  });
});
