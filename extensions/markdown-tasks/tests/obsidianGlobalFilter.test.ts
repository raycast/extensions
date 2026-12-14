import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { captureTask } from "../src/api/captureTask.service";
import { buildProjectContext, saveDrafts } from "../src/api/ramble.service";
import * as tasks from "../src/api/tasks.service";

const note = "Inbox.md";
const source = "## Tasks\n\n- [ ] Checklist 📅 2026-12-15\r\n";
const converted = "- [ ] Checklist [due:: 2026-12-15]\r\n";
const draft = { id: "draft", title: "Call Sam", warnings: [] };
const scan = (root: string) => tasks.scanTasks(root, { property: "type", value: "project" });
const convert = (root: string, preview = false) => tasks.convertAllDates(root, "dataview", [], preview);
const capture = (root: string) => captureTask(root, note, draft, "Tasks");
const ramble = (rootPath: string) =>
  saveDrafts([draft], { rootPath, inboxNotePath: note, heading: "Tasks", position: "prepend", creationDate: false });

async function fixture(t: TestContext) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "markdown-tasks-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

async function settings(root: string, json?: string) {
  const file = path.join(root, ".obsidian/plugins/obsidian-tasks-plugin/data.json");
  await fs.mkdir(path.dirname(file), { recursive: true });
  if (json !== undefined) await fs.writeFile(file, json);
  return file;
}

test("the selected subfolder and its symlink use the nearest vault's literal filter", async (t) => {
  const root = await fixture(t);
  const vault = path.join(root, "Vault");
  const notes = path.join(vault, "Notes");
  const link = path.join(root, "Link");
  const raw = "- [ ] #task+ #task+ Buy #task+/team #task+, today 📅 2026-12-15";
  const content = `${raw}\n- [ ] #TASK+ Wrong case\n- [ ] #task Missing plus\n\t- #task+ In child notes only\n`;
  await settings(root, '{"globalFilter":"#outer"}');
  const config = await settings(vault, '{"globalFilter":"#task+","removeGlobalFilter":true}');
  await fs.mkdir(notes);
  await fs.writeFile(path.join(notes, note), content);
  await fs.symlink(notes, link, "junction");
  for (const selected of [notes, link]) {
    const [task, ...other] = await scan(selected);
    assert.deepEqual(other, []);
    assert.equal(task.relativePath, note);
    assert.equal(task.raw, raw);
    assert.equal(tasks.displayTitle(task), "Buy #task+/team #task+, today");
  }
  await fs.writeFile(config, '{"globalFilter":"#task+"}');
  const [task] = await scan(link);
  assert.equal(tasks.taskTitle(task), "#task+ #task+ Buy #task+/team #task+, today");
  assert.equal(await fs.readFile(path.join(link, note), "utf8"), content);
  await fs.rm(config);
  assert.equal((await scan(link)).length, 3);
});

test("absent filters keep ordinary capture, scanning and date conversion", async (t) => {
  const root = await fixture(t);
  const file = path.join(root, note);
  for (const mode of ["plain", "missing", "empty"]) {
    if (mode === "missing") await settings(root);
    if (mode === "empty") await settings(root, '{"globalFilter":""}');
    await fs.writeFile(file, source);
    await capture(root);
    const found = await scan(root);
    assert.deepEqual(found.map(tasks.taskTitle), ["Call Sam", "Checklist"]);
    assert.deepEqual(await convert(root), { tasks: 1, notes: 1 });
    assert.equal(await fs.readFile(file, "utf8"), `## Tasks\r\n\r\n- [ ] Call Sam\r\n${converted}`);
  }
  assert.equal(tasks.convertNoteDates(source, "dataview").content, `## Tasks\r\n\r\n${converted}`);
});

test("bad settings fall back for scans but block writes, inbox creation and date previews", async (t) => {
  const root = await fixture(t);
  const file = path.join(root, note);
  const error = /Obsidian Tasks settings at ".+data\.json"/;
  for (const json of ["{broken", "[]", '{"globalFilter":true}', '{"removeGlobalFilter":"yes"}', undefined]) {
    const config = await settings(root, json);
    if (json === undefined) {
      // A directory is a deterministic read failure, regardless of permissions.
      await fs.rm(config);
      await fs.mkdir(config);
    }
    assert.match((await ramble(root)).error?.message ?? "", error);
    assert.deepEqual(await fs.readdir(root), [".obsidian"]);
    await fs.writeFile(file, source);
    assert.equal((await scan(root)).length, 1);
    for (const run of [capture, convert, (root: string) => convert(root, true)])
      await assert.rejects(() => run(root), error);
    assert.equal(await fs.readFile(file, "utf8"), source);
    await fs.rm(file);
  }
});

test("capture and Ramble prepend a missing filter but do not duplicate a literal match", async (t) => {
  const root = await fixture(t);
  await settings(root, '{"globalFilter":"#task"}');
  assert.deepEqual(await ramble(root), { savedIds: [draft.id] });
  await captureTask(root, note, { title: "Buy milk", notes: "Keep #task in notes" }, "Tasks");
  await captureTask(root, note, { title: "Book #task/travel" }, "Tasks");
  assert.equal(
    await fs.readFile(path.join(root, note), "utf8"),
    "## Tasks\n\n- [ ] Book #task/travel\n- [ ] #task Buy milk\n\t- Keep #task in notes\n- [ ] #task Call Sam\n"
  );
});

test("title edits keep the standalone marker, dates and notes in optimistic and persisted tasks", async (t) => {
  const root = await fixture(t);
  await settings(root, '{"globalFilter":"#task","removeGlobalFilter":true}');
  const file = path.join(root, note);
  await fs.writeFile(file, "- [ ] Buy #task milk 📅 2026-12-15\n\t- Notes\n- [ ] #task #task\n");
  const [task, hidden] = await scan(root);
  const edit = (line: string) => tasks.lineEdits.setTitle(line, "Book #task/travel", task.globalFilter);
  assert.equal(tasks.lineEdits.setTitle(task.raw, tasks.taskTitle(task), task.globalFilter), task.raw);
  assert.equal(tasks.displayTitle(hidden), "Untitled Task");
  assert.equal(tasks.canSaveTaskTitle(hidden, " "), true);
  assert.equal(tasks.canSaveTaskTitle(task, " "), false);
  assert.equal(tasks.canSaveTaskTitle(task, "#task 📅 2026-12-15"), false);
  await tasks.editTaskBlock(root, task, ([line, ...children]) => [edit(line), ...children]);
  const expected = "- [ ] #task Book #task/travel 📅 2026-12-15\n\t- Notes\n- [ ] #task #task\n";
  assert.equal(await fs.readFile(file, "utf8"), expected);
  assert.deepEqual(await tasks.refetchTask(root, task), tasks.applyLineEdit(task, edit));
});

test("filtered date conversion leaves nonmatching and fenced lines byte-for-byte unchanged", async (t) => {
  const root = await fixture(t);
  const config = await settings(root, '{"globalFilter":"#task"}');
  const file = path.join(root, note);
  const content = `${source}- [x] #task/team Review 📅 2026-12-15\n\`\`\`md\r\n- [ ] #task Example 📅 2026-12-15\n\`\`\``;
  await fs.writeFile(file, content);
  assert.deepEqual(await convert(root, true), { tasks: 1, notes: 1 });
  assert.equal(await fs.readFile(file, "utf8"), content);
  assert.deepEqual(await convert(root), { tasks: 1, notes: 1 });
  assert.equal(await fs.readFile(file, "utf8"), content.replace("Review 📅 2026-12-15", "Review [due:: 2026-12-15]"));
  await fs.writeFile(config, '{"globalFilter":"📅"}');
  assert.deepEqual(await convert(root), { tasks: 0, notes: 0 });
});

test("formatted task links label a hidden-only title without exposing the marker", () => {
  const url = "obsidian://open?vault=Work&file=Inbox";
  const [hidden, waiting] = tasks.parseTasks("- [ ] #task\n- [ ] #task Call Sam #waiting", note, true, {
    marker: "#task",
    hide: true,
  });
  assert.deepEqual(tasks.formattedTaskLink(waiting, url), {
    html: `<a href="${url}" title="Call Sam #waiting">Call Sam #waiting</a>`,
    text: "Call Sam #waiting",
  });
  assert.deepEqual(tasks.formattedTaskLink(hidden, url), {
    html: `<a href="${url}" title="Untitled Task">Untitled Task</a>`,
    text: "Untitled Task",
  });
});

test("Ramble's project examples use the original parsed titles", () => {
  const project = { title: "Inbox", relativePath: note, aliases: [], lastModified: 0 };
  const parsed = tasks.parseTasks("- [ ] #task Call Sam", note, true, { marker: "#task", hide: true });
  assert.deepEqual(buildProjectContext([project], parsed, "prepend")[0].recentTasks, ["#task Call Sam"]);
});
