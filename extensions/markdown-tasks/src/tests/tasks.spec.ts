import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import {
  applyLineEdit,
  childNotes,
  closedToday,
  deleteTask,
  editTaskLine,
  groupOf,
  isActive,
  lineEdits,
  listTasks,
  moveTask,
  notesToChildren,
  parseTasks,
  scanTasks,
  taskUrls,
  MarkdownTask,
  withoutWaitingTag,
} from "../api/tasks.service";

vi.mock("@raycast/api");

describe("parseTasks", () => {
  const note = [
    "## Tasks",
    "- [ ] Ship PDU 🛫 2026-11-17 📅 2026-11-20 ➕ 2026-11-16",
    "\t- [x] Child done ✅ 2026-11-15",
    "* [ ] Star bullet",
    "1. [ ] Numbered",
    "```query",
    "- [ ] not a task",
    "```",
    "- [ ] ",
    "- plain bullet",
  ].join("\n");

  it("reads tasks, markers, nesting, and skips fences and empty tasks", () => {
    const tasks = parseTasks(note, "Projects/Configurator.md", true);
    expect(tasks.map((t) => t.title)).toEqual(["Ship PDU", "Child done", "Star bullet", "Numbered"]);
    expect(tasks[0]).toMatchObject({
      start: "2026-11-17",
      due: "2026-11-20",
      created: "2026-11-16",
      completed: false,
      note: "Configurator",
      line: 1,
      inProject: true,
    });
    expect(tasks[1]).toMatchObject({ completed: true, done: "2026-11-15", indent: 4 });
  });
});

describe("groupOf", () => {
  const base = { title: "x" } as MarkdownTask;
  const now = "2026-11-16";
  it("buckets like Things", () => {
    expect(groupOf({ ...base, due: "2026-11-15" }, now)).toBe("overdue");
    expect(groupOf({ ...base, due: now }, now)).toBe("today");
    expect(groupOf({ ...base, start: "2026-11-10", due: "2026-11-30" }, now)).toBe("today");
    expect(groupOf({ ...base, scheduled: now }, now)).toBe("today");
    expect(groupOf({ ...base, start: "2026-11-20" }, now)).toBe("upcoming");
    expect(groupOf(base, now)).toBe("anytime");
  });
});

describe("listTasks (widgets)", () => {
  const now = "2026-11-16";
  const t = (title: string, extra: Partial<MarkdownTask> = {}) =>
    ({ title, status: "open", waiting: false, relativePath: "Projects/A.md", ...extra } as MarkdownTask);
  const tasks = [
    t("later today", { scheduled: now, due: "2026-11-20" }),
    t("overdue", { due: "2026-11-14" }),
    t("earlier today", { scheduled: "2026-11-10" }),
    t("done", { status: "completed", scheduled: now }),
    t("future", { scheduled: "2026-11-30" }),
    t("inbox", { relativePath: "Inbox.md" }),
    t("inbox dated", { relativePath: "Inbox.md", scheduled: "2026-11-30" }),
    t("waiting", { waiting: true, relativePath: "Inbox.md" }),
  ];
  const titles = (list: Parameters<typeof listTasks>[1]) => listTasks(tasks, list, "Inbox.md", now).map((x) => x.title);

  it("puts overdue first, then sorts by earliest date, skipping closed tasks", () => {
    expect(titles("today")).toEqual(["overdue", "earlier today", "later today"]);
  });

  it("keeps undated, non-waiting inbox tasks in Inbox and #waiting tasks in Waiting For", () => {
    expect(titles("inbox")).toEqual(["inbox"]);
    expect(titles("waiting")).toEqual(["waiting"]);
  });
});

describe("isActive (Things Anytime)", () => {
  const base = { title: "x" } as MarkdownTask;
  const now = "2026-11-16";
  it("includes undated, today, past, and deadline-only tasks; excludes future When", () => {
    expect(isActive(base, now)).toBe(true);
    expect(isActive({ ...base, scheduled: now }, now)).toBe(true);
    expect(isActive({ ...base, scheduled: "2026-11-10" }, now)).toBe(true);
    expect(isActive({ ...base, due: "2026-12-01" }, now)).toBe(true);
    expect(isActive({ ...base, scheduled: "2026-11-17" }, now)).toBe(false);
    expect(isActive({ ...base, start: "2026-11-20", due: "2026-11-18" }, now)).toBe(false);
  });
});

describe("lineEdits", () => {
  it("completes with a done date after other markers, and reopens", () => {
    const line = "- [ ] Ship 📅 2026-11-20 ➕ 2026-11-01";
    const done = lineEdits.complete(line, "2026-11-16");
    expect(done).toBe("- [x] Ship 📅 2026-11-20 ➕ 2026-11-01 ✅ 2026-11-16");
    expect(lineEdits.reopen(done)).toBe(line);
  });

  it("sets, replaces, and clears dates in canonical order", () => {
    const d = new Date(2026, 10, 18);
    expect(lineEdits.setDate("- [ ] A ➕ 2026-11-01", "start", d)).toBe("- [ ] A 🛫 2026-11-18 ➕ 2026-11-01");
    expect(lineEdits.setDate("- [ ] A 🛫 2026-11-01 📅 2026-11-30", "start", d)).toBe(
      "- [ ] A 🛫 2026-11-18 📅 2026-11-30"
    );
    expect(lineEdits.setDate("- [ ] A 🛫 2026-11-01", "due", d)).toBe("- [ ] A 🛫 2026-11-01 📅 2026-11-18");
    expect(lineEdits.setDate("- [ ] A 📅 2026-11-30 #tag", "due", null)).toBe("- [ ] A #tag");
  });
});

describe("folder scanning and editing (fs)", () => {
  let root: string;
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "tasks-"));
    await fs.writeFile(path.join(root, "SES.md"), "---\ntype: project\n---\n## Tasks\n\n- [ ] One\n- [ ] Two\n");
    await fs.writeFile(path.join(root, "Tasks.md"), "- [ ] Loose\n");
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("scans tasks with project flags", async () => {
    const tasks = await scanTasks(root, { property: "type", value: "project" });
    expect(tasks.map((t) => [t.title, t.inProject]).sort()).toEqual([
      ["Loose", false],
      ["One", true],
      ["Two", true],
    ]);
  });

  it("edits the task by exact line even if it moved, and refuses if it changed", async () => {
    const [one] = (await scanTasks(root, { property: "type", value: "project" })).filter((t) => t.title === "One");
    const file = path.join(root, "SES.md");
    await fs.writeFile(file, "---\ntype: project\n---\n## Tasks\n\n- [ ] New\n- [ ] One\n- [ ] Two\n");
    await editTaskLine(root, one, (l) => lineEdits.complete(l, "2026-11-16"));
    expect(await fs.readFile(file, "utf8")).toContain("- [x] One ✅ 2026-11-16\n- [ ] Two");
    await expect(editTaskLine(root, one, (l) => l)).rejects.toThrow("changed");
  });
});

describe("task blocks", () => {
  it("captures children until a blank line or shallower indent", () => {
    const [a, b] = parseTasks(
      "- [ ] A\n\t- note\n\t\t- deeper\n- [ ] B\n\t- b note\n\n\t- not b",
      "n.md",
      false
    ).filter((t) => t.indent === 0);
    expect(a.children).toEqual(["\t- note", "\t\t- deeper"]);
    expect(b.children).toEqual(["\t- b note"]);
    expect(childNotes(a)).toEqual(["note", "    deeper"]);
  });

  it("parses cancelled tasks and finds URLs in notes", () => {
    const [t] = parseTasks("- [-] Dropped ❌ 2026-11-16\n\t- see https://example.com/x", "n.md", false);
    expect(t).toMatchObject({ status: "cancelled", cancelled: "2026-11-16", completed: true });
    expect(taskUrls(t)).toEqual(["https://example.com/x"]);
    expect(closedToday(t, "2026-11-16")).toBe(true);
  });

  it("cancel/complete/reopen swap status and dates", () => {
    const c = lineEdits.cancel("- [ ] A 📅 2026-11-20", "2026-11-16");
    expect(c).toBe("- [-] A 📅 2026-11-20 ❌ 2026-11-16");
    expect(lineEdits.complete(c, "2026-11-17")).toBe("- [x] A 📅 2026-11-20 ✅ 2026-11-17");
    expect(lineEdits.reopen(c)).toBe("- [ ] A 📅 2026-11-20");
  });

  it("setWhen writes scheduled and clears an older start", () => {
    const d = new Date(2026, 10, 18);
    expect(lineEdits.setWhen("- [ ] A 🛫 2026-11-01 📅 2026-11-30", d)).toBe("- [ ] A ⏳ 2026-11-18 📅 2026-11-30");
    expect(lineEdits.setWhen("- [ ] A ⏳ 2026-11-01", null)).toBe("- [ ] A");
    expect(groupOf({ title: "x", start: "2026-11-01", scheduled: "2026-11-20" } as MarkdownTask, "2026-11-16")).toBe(
      "upcoming"
    );
  });

  it("setTitle keeps indent, status and markers", () => {
    expect(lineEdits.setTitle("\t- [x] Old 📅 2026-11-20 ✅ 2026-11-16", "New")).toBe(
      "\t- [x] New 📅 2026-11-20 ✅ 2026-11-16"
    );
  });

  it("notesToChildren nests under the task", () => {
    expect(notesToChildren("one\n    two\n- three\n\n", "\t- [ ] T")).toEqual([
      "\t\t- one",
      "\t\t\t- two",
      "\t\t- three",
    ]);
  });
});

describe("move and delete (fs)", () => {
  let root: string;
  const read = (f: string) => fs.readFile(path.join(root, f), "utf8");
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "tasks-move-"));
    await fs.writeFile(
      path.join(root, "Tasks.md"),
      "## Tasks\n\n- [ ] Keep\n\t- [ ] Move me\n\t\t- child\n- [ ] Other\n"
    );
    await fs.writeFile(path.join(root, "SES.md"), "## Tasks\n\n- [ ] Existing\n");
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("moves a nested block, dedented, to the top of the target heading", async () => {
    const t = (await scanTasks(root, { property: "type", value: "project" })).find((x) => x.title === "Move me")!;
    await moveTask(root, t, "SES.md", "Tasks", "prepend");
    expect(await read("SES.md")).toBe("## Tasks\n\n- [ ] Move me\n\t- child\n- [ ] Existing\n");
    expect(await read("Tasks.md")).toBe("## Tasks\n\n- [ ] Keep\n- [ ] Other\n");
  });

  it("refuses moving into the same note and deletes with children", async () => {
    const t = (await scanTasks(root, { property: "type", value: "project" })).find((x) => x.title === "Keep")!;
    await expect(moveTask(root, t, "Tasks.md", "Tasks", "prepend")).rejects.toThrow("already");
    await deleteTask(root, t);
    expect(await read("Tasks.md")).toBe("## Tasks\n\n- [ ] Other\n");
  });
});

describe("applyLineEdit", () => {
  const [task] = parseTasks("## Tasks\n- [ ] Ship PDU 📅 2026-11-20\n\t- note", "SES.md", true);

  it("reflects status and date edits like a reload would", () => {
    const done = applyLineEdit(task, (l) => lineEdits.complete(l, "2026-11-17"));
    expect(done).toMatchObject({
      status: "completed",
      done: "2026-11-17",
      due: "2026-11-20",
      line: 1,
      title: "Ship PDU",
    });
    expect(done.children).toEqual(["\t- note"]);
    const when = applyLineEdit(task, (l) => lineEdits.setWhen(l, new Date(2026, 10, 18)));
    expect(when.scheduled).toBe("2026-11-18");
    expect(when.raw).toContain("⏳ 2026-11-18");
  });
});

describe("waiting tasks", () => {
  const parse = (line: string) => parseTasks(line, "Inbox.md", false)[0];

  it("detects a standalone #waiting tag only", () => {
    expect(parse("- [ ] Contract from Alex #waiting").waiting).toBe(true);
    expect(parse("- [ ] #Waiting contract").waiting).toBe(true);
    expect(parse("- [ ] Contract #waiting-room").waiting).toBe(false);
    expect(parse("- [ ] Contract #waiting/alex").waiting).toBe(false);
    expect(parse("- [ ] Contract #notwaiting").waiting).toBe(false);
    expect(withoutWaitingTag("Contract #waiting from Alex")).toBe("Contract from Alex");
  });

  it("is only active once its follow-up date arrives", () => {
    const now = "2026-11-23";
    expect(isActive(parse("- [ ] A #waiting"), now)).toBe(false);
    expect(isActive(parse("- [ ] A #waiting ⏳ 2026-11-25"), now)).toBe(false);
    expect(isActive(parse("- [ ] A #waiting ⏳ 2026-11-23"), now)).toBe(true);
    expect(groupOf(parse("- [ ] A #waiting ⏳ 2026-11-23"), now)).toBe("today");
  });

  it("setWaiting adds the tag and follow-up, and removing clears both", () => {
    const line = "- [ ] Contract from Alex 📅 2026-12-01";
    const on = lineEdits.setWaiting(line, true, new Date(2026, 10, 26));
    expect(on).toBe("- [ ] Contract from Alex #waiting ⏳ 2026-11-26 📅 2026-12-01");
    expect(lineEdits.setWaiting(on, true)).toBe(on);
    expect(lineEdits.setWaiting(on, false)).toBe("- [ ] Contract from Alex 📅 2026-12-01");
    expect(lineEdits.setWaiting("- [ ] A ⏳ 2026-11-20", true, null)).toBe("- [ ] A #waiting");
  });
});

describe("waiting tasks from Ramble", () => {
  it("keeps the #waiting tag from AI output through to the saved line", async () => {
    const { parseAIResponse } = await import("../api/ramble.service");
    const { formatTask } = await import("../api/captureTask.service");
    const result = parseAIResponse(
      '{"tasks":[{"title":"Signed contract from Alex #waiting","when":"2026-11-26"}]}',
      []
    );
    const draft = result.tasks[0];
    const line = formatTask({ title: draft.title, when: new Date(2026, 10, 26) } as never);
    const task = parseTasks(line, "Inbox.md", false)[0];
    expect(task.waiting).toBe(true);
    expect(task.scheduled).toBe("2026-11-26");
  });
});

describe("waiting follow-up defaults", () => {
  it("followUpDate adds days and moves weekends to Monday", async () => {
    const { followUpDate, toISO } = await import("../api/tasks.service");
    expect(toISO(followUpDate(3, new Date(2026, 10, 23)))).toBe("2026-11-26"); // Mon -> Thu
    expect(toISO(followUpDate(2, new Date(2026, 10, 26)))).toBe("2026-11-30"); // Thu -> Sat -> Mon
    expect(toISO(followUpDate(3, new Date(2026, 10, 27)))).toBe("2026-11-30"); // Fri -> Mon
    expect(toISO(followUpDate(7, new Date(2026, 10, 23)))).toBe("2026-11-30");
  });

  it("applyWaitingDefault fills only new undated waiting drafts", async () => {
    const { applyWaitingDefault } = await import("../api/ramble.service");
    const d = (id: string, title: string, when?: string) => ({ id, title, when, warnings: [] });
    const out = applyWaitingDefault(
      [
        d("a", "Contract #waiting"),
        d("b", "Numbers #waiting", "2026-12-01"),
        d("c", "Call mom"),
        d("e", "Old #waiting"),
      ],
      "2026-11-26",
      [d("e", "Old #waiting")]
    );
    expect(out.map((x) => x.when)).toEqual(["2026-11-26", "2026-12-01", undefined, undefined]);
    expect(applyWaitingDefault([d("a", "X #waiting")], undefined)[0].when).toBeUndefined();
  });
});
