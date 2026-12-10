import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { DateTime } from "luxon";
import { findProjects } from "../api/captureTask.service";
import {
  buildProjectContext,
  buildPrompt,
  DraftTask,
  parseAIResponse,
  ProjectContext,
  saveDrafts,
  saveOrder,
} from "../api/ramble.service";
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

describe("buildPrompt", () => {
  const now = DateTime.fromISO("2026-11-16");

  it("includes today, project context, and the input as JSON", () => {
    const prompt = buildPrompt({ text: 'fix "it"\nthen call', projects, now });
    expect(prompt).toContain("Today is Monday, 2026-11-16");
    expect(prompt).toContain("- Configurator (aliases: config) -- Product configurator app: PDU templates, costing");
    expect(prompt).toContain('recent tasks: "Fix PDU template"; "Draft costing designs"');
    expect(prompt).toContain('Input: "fix \\"it\\"\\nthen call"');
    expect(prompt).not.toContain("Current drafts:");
  });

  it("revise mode sends current drafts with ids and the instruction", () => {
    const drafts: DraftTask[] = [
      {
        id: "a1",
        title: "Fix PDU",
        projectPath: "Configurator.md",
        projectTitle: "Configurator",
        when: "2026-11-17",
        warnings: [],
      },
    ];
    const prompt = buildPrompt({ text: "move it to friday", projects, now, drafts });
    expect(prompt).toContain(
      'Current drafts:\n[{"id":"a1","title":"Fix PDU","project":"Configurator","when":"2026-11-17"}]'
    );
    expect(prompt).toContain('Instruction: "move it to friday"');
    expect(prompt).not.toContain("Input:");
  });
});

describe("parseAIResponse", () => {
  it("parses a task list, mapping projects by title or alias", () => {
    const r = parseAIResponse(
      '{"tasks":[{"title":"Fix PDU","project":"config","confidence":"high","when":"2026-11-17","due":"2026-11-20","changes":"date changed"},{"title":"Call mom","notes":"birthday\\nask about trip"}]}',
      projects
    );
    expect(r.ok).toBe(true);
    expect(r.tasks).toHaveLength(2);
    expect(r.tasks[0]).toMatchObject({
      title: "Fix PDU",
      projectPath: "Configurator.md",
      projectTitle: "Configurator",
      when: "2026-11-17",
      due: "2026-11-20",
      changes: "date changed",
      warnings: [],
    });
    expect(r.tasks[1]).toMatchObject({ title: "Call mom", notes: "birthday\nask about trip" });
    expect(r.tasks[1].projectPath).toBeUndefined();
  });

  it("keeps low-confidence projects as suggestions in Inbox", () => {
    const [t] = parseAIResponse('{"tasks":[{"title":"A","project":"SES","confidence":"low"}]}', projects).tasks;
    expect(t.projectPath).toBeUndefined();
    expect(t).toMatchObject({ suggestedProjectPath: "SES.md", suggestedProjectTitle: "SES" });
  });

  it("sends unknown projects to Inbox and drops bad dates with warnings", () => {
    const [t] = parseAIResponse(
      '{"tasks":[{"title":"A","project":"Nope","due":"friday","when":"2026-13-40"}]}',
      projects
    ).tasks;
    expect(t.projectPath).toBeUndefined();
    expect(t.due).toBeUndefined();
    expect(t.when).toBeUndefined();
    expect(t.warnings).toHaveLength(3);
  });

  it("accepts fences, chatter, bare arrays and single objects", () => {
    expect(parseAIResponse('```json\n{"tasks":[{"title":"A"}]}\n```', projects).tasks).toHaveLength(1);
    expect(
      parseAIResponse('Here you go:\n{"tasks":[{"title":"A"},{"title":"B"}]}\nDone.', projects).tasks
    ).toHaveLength(2);
    expect(parseAIResponse('[{"title":"A"}]', projects).tasks).toHaveLength(1);
    expect(parseAIResponse('{"title":"A","project":"SES"}', projects).tasks[0].projectTitle).toBe("SES");
  });

  it("distinguishes everything scratched from an unreadable response", () => {
    expect(parseAIResponse('{"tasks":[]}', projects)).toEqual({ ok: true, tasks: [] });
    expect(parseAIResponse("not json", projects).ok).toBe(false);
    expect(parseAIResponse('{"foo":1}', projects).ok).toBe(false);
  });

  it("skips items without a title", () => {
    expect(
      parseAIResponse('{"tasks":[{"title":" "},{"notes":"x"},"junk",{"title":"Ok"}]}', projects).tasks.map(
        (t) => t.title
      )
    ).toEqual(["Ok"]);
  });

  it("keeps known ids in revise mode and issues new ones otherwise", () => {
    const current: DraftTask[] = [{ id: "keep", title: "Old", warnings: [] }];
    const r = parseAIResponse(
      '{"tasks":[{"id":"keep","title":"Old renamed"},{"id":"keep","title":"Dup"},{"id":"made-up","title":"New"}]}',
      projects,
      current
    );
    expect(r.tasks[0].id).toBe("keep");
    expect(r.tasks[1].id).not.toBe("keep");
    expect(r.tasks[2].id).not.toBe("made-up");
    expect(new Set(r.tasks.map((t) => t.id)).size).toBe(3);
  });
});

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
    root = await fs.mkdtemp(path.join(os.tmpdir(), "ramble-"));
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
