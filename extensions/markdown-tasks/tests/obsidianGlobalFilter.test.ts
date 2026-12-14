import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { captureTask } from "../src/api/captureTask.service";
import { saveDrafts } from "../src/api/ramble.service";
import * as tasks from "../src/api/tasks.service";

const project = { property: "type", value: "project" };
const note = "Inbox.md";
const configPath = ".obsidian/plugins/obsidian-tasks-plugin/data.json";
const settingsError =
  /Obsidian Tasks settings at ".+data\.json"\. (Check that Raycast has read access|Repair the Tasks settings in Obsidian), then try again\./;

async function fixture(t: TestContext) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "markdown-tasks-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

async function config(root: string, settings: unknown) {
  const file = path.join(root, configPath);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, typeof settings === "string" ? settings : JSON.stringify(settings));
}

async function writeNote(root: string, text: string) {
  const file = path.join(root, note);
  await fs.writeFile(file, text);
  return file;
}

for (const scenario of ["plain folder", "missing settings", "empty filter", "omitted filter"]) {
  test(`checkboxes still scan, capture and convert normally with ${scenario}`, async (t) => {
    const root = await fixture(t);
    if (scenario === "missing settings") await fs.mkdir(path.join(root, ".obsidian"));
    if (scenario === "empty filter") await config(root, { globalFilter: "" });
    if (scenario === "omitted filter") await config(root, {});
    const file = await writeNote(root, "## Tasks\n\n- [ ] Buy milk 📅 2026-12-15\n");

    await captureTask(root, note, { title: "Call Sam" }, "Tasks");
    assert.deepEqual(
      (await tasks.scanTasks(root, project)).map(({ title }) => title),
      ["Call Sam", "Buy milk"]
    );
    assert.deepEqual(await tasks.convertAllDates(root, "dataview", [], true), { tasks: 1, notes: 1 });
    assert.deepEqual(await tasks.convertAllDates(root, "dataview"), { tasks: 1, notes: 1 });
    assert.equal(await fs.readFile(file, "utf8"), "## Tasks\n\n- [ ] Call Sam\n- [ ] Buy milk [due:: 2026-12-15]\n");
  });
}

const invalidSettings = [
  ["invalid JSON", "{broken"],
  ["array instead of an object", []],
  ["invalid filter type", { globalFilter: true }],
  ["invalid hide type", { globalFilter: "#task", removeGlobalFilter: "yes" }],
  ["unreadable settings file", undefined],
] as const;

for (const [action, run] of [
  ["capture", (root: string) => captureTask(root, note, { title: "Call Sam" }, "Tasks")],
  ["conversion preview", (root: string) => tasks.convertAllDates(root, "dataview", [], true)],
  ["conversion", (root: string) => tasks.convertAllDates(root, "dataview")],
] as const) {
  for (const [scenario, settings] of invalidSettings) {
    test(`${action} refuses ${scenario} without changing the note`, async (t) => {
      const root = await fixture(t);
      // A directory in place of data.json forces a read error without depending on permissions.
      if (settings === undefined) await fs.mkdir(path.join(root, configPath), { recursive: true });
      else await config(root, settings);
      const source = "## Tasks\n\n- [ ] Checklist 📅 2026-12-15\n- [ ] #task Tracked 📅 2026-12-15\n";
      const file = await writeNote(root, source);

      await assert.rejects(() => run(root), settingsError);
      assert.equal(await fs.readFile(file, "utf8"), source);
    });
  }
}

test("Ramble does not create a missing inbox when Tasks settings are malformed", async (t) => {
  const root = await fixture(t);
  await config(root, "{broken");
  const result = await saveDrafts([{ id: "draft", title: "Call Sam", warnings: [] }], {
    rootPath: root,
    inboxNotePath: note,
    heading: "Tasks",
    position: "prepend",
    creationDate: false,
  });

  assert.deepEqual(await fs.readdir(root), [".obsidian"]);
  assert.deepEqual(result.savedIds, []);
  assert.match(result.error?.message ?? "", settingsError);
});

test("scan requires a case-sensitive literal substring in the checkbox body", async (t) => {
  const root = await fixture(t);
  await config(root, { globalFilter: "#task+", removeGlobalFilter: true });
  await writeNote(
    root,
    "- [ ] #task+ Act\n- [x] #task+/subtag Done\n- [ ] #TASK+ Wrong case\n- [ ] #task Missing plus\n  - #task+ Only in child notes\n"
  );
  assert.deepEqual(
    (await tasks.scanTasks(root, project)).map(({ title }) => title),
    ["#task+ Act", "#task+/subtag Done"]
  );
});

test("plain, empty, missing and malformed settings do not inherit another vault's filter", async (t) => {
  const root = await fixture(t);
  await config(root, { globalFilter: "#outer" });
  await writeNote(root, "- [ ] #outer A\n- [ ] B\n");
  assert.equal((await tasks.scanTasks(root, project)).length, 1);

  const scenarios = [
    undefined,
    "{broken",
    { globalFilter: "", removeGlobalFilter: true },
    { globalFilter: true },
    { globalFilter: "#outer", removeGlobalFilter: "yes" },
  ];
  for (const [index, settings] of scenarios.entries()) {
    const nested = path.join(root, `vault-${index}`);
    await fs.mkdir(path.join(nested, ".obsidian"), { recursive: true });
    if (settings !== undefined) await config(nested, settings);
    await writeNote(nested, "- [ ] A\n- [ ] B\n");
    assert.equal((await tasks.scanTasks(nested, project)).length, 2);
  }
  const plain = await fixture(t);
  await writeNote(plain, "- [ ] This is a plain folder\n");
  assert.equal((await tasks.scanTasks(plain, project)).length, 1);
});

test("a selected subfolder and its symlink both use the real vault's nearest settings", async (t) => {
  const root = await fixture(t);
  const vault = path.join(root, "vault");
  const subfolder = path.join(vault, "Notes");
  await fs.mkdir(subfolder, { recursive: true });
  await config(root, { globalFilter: "#other" });
  await config(vault, { globalFilter: "#task" });
  await writeNote(subfolder, "- [ ] #task In the vault\n- [ ] #other Checklist\n");
  const link = path.join(root, "link");
  await fs.symlink(subfolder, link, "junction");

  for (const selected of [subfolder, link]) {
    const found = await tasks.scanTasks(selected, project);
    assert.deepEqual(
      found.map((task) => [task.title, task.relativePath]),
      [["#task In the vault", note]]
    );
  }
});

test("hiding only removes standalone literal markers from the display title", async (t) => {
  const root = await fixture(t);
  await config(root, { globalFilter: "#task+", removeGlobalFilter: true });
  const raw = "  - [ ] #task+ #task+ Call #task+/team #task+, today\t#task+ 📅 2026-12-15";
  const source = `${raw}\n\t- Keep this note\n`;
  const file = await writeNote(root, source);
  const [task] = await tasks.scanTasks(root, project);

  assert.equal(tasks.taskTitle(task), "Call #task+/team #task+, today");
  assert.equal(task.raw, raw);
  assert.equal(task.title, "#task+ #task+ Call #task+/team #task+, today\t#task+");
  assert.equal(await fs.readFile(file, "utf8"), source);
});

test("an omitted hide setting keeps the standalone marker visible", async (t) => {
  const root = await fixture(t);
  await config(root, { globalFilter: "#task" });
  await writeNote(root, "- [ ] #task Do this\n");
  const [task] = await tasks.scanTasks(root, project);
  assert.equal(tasks.taskTitle(task), "#task Do this");
});

test("capture prepends a missing filter once, without duplicating a matching title", async (t) => {
  const root = await fixture(t);
  const subfolder = path.join(root, "Notes");
  await fs.mkdir(subfolder);
  await config(root, { globalFilter: "#task", removeGlobalFilter: true });
  const file = await writeNote(subfolder, "## Tasks\n\n- [ ] Checklist\n");

  await captureTask(subfolder, note, { title: "Buy milk", notes: "Mention #task in notes" }, "Tasks");
  await captureTask(subfolder, note, { title: "Call Sam #task" }, "Tasks");
  await captureTask(subfolder, note, { title: "Book #task/travel" }, "Tasks");

  assert.equal(
    await fs.readFile(file, "utf8"),
    "## Tasks\n\n- [ ] Book #task/travel\n- [ ] Call Sam #task\n- [ ] #task Buy milk\n\t- Mention #task in notes\n- [ ] Checklist\n"
  );
});

test("title edits retain the marker on disk and in optimistic and refetched tasks", async (t) => {
  const root = await fixture(t);
  await config(root, { globalFilter: "#task", removeGlobalFilter: true });
  const file = await writeNote(root, "- [ ] Old #task 📅 2026-12-15\n\t- Notes\n");
  const [task] = await tasks.scanTasks(root, project);
  const edit = (line: string) => tasks.lineEdits.setTitle(line, "New", task.globalFilter);
  const optimistic = tasks.applyLineEdit(task, edit);
  assert.match(optimistic.raw, /#task/);
  assert.equal(tasks.taskTitle(optimistic), "New");

  await tasks.editTaskBlock(root, task, ([line, ...children]) => [edit(line), ...children]);
  assert.equal(await fs.readFile(file, "utf8"), "- [ ] #task New 📅 2026-12-15\n\t- Notes\n");
  assert.deepEqual(await tasks.refetchTask(root, task), optimistic);
});

test("saving the unchanged display title keeps the marker where it was", async (t) => {
  const root = await fixture(t);
  await config(root, { globalFilter: "#task", removeGlobalFilter: true });
  const raw = "  - [ ] Buy #task milk 📅 2026-12-15";
  await writeNote(root, `${raw}\n`);
  const [task] = await tasks.scanTasks(root, project);
  assert.equal(tasks.lineEdits.setTitle(task.raw, "Buy milk", task.globalFilter), raw);
});

test("without a filter, date conversion keeps the legacy CRLF normalization for mixed line endings", async (t) => {
  const root = await fixture(t);
  const file = await writeNote(root, "# Tasks\n- [ ] Checklist 📅 2026-12-15\r\n\nLast line");

  assert.deepEqual(await tasks.convertAllDates(root, "dataview"), { tasks: 1, notes: 1 });
  assert.equal(await fs.readFile(file, "utf8"), "# Tasks\r\n- [ ] Checklist [due:: 2026-12-15]\r\n\r\nLast line");
});

test("filtered date conversion preserves mixed line endings on all lines", async (t) => {
  const root = await fixture(t);
  await config(root, { globalFilter: "#task" });
  const source =
    "- [ ] Checklist 📅 2026-12-15\n- [x] #task/team Review 📅 2026-12-15\r\n```md\r\n- [ ] #task Example 📅 2026-12-15\r\n```\r\n";
  const file = await writeNote(root, source);

  assert.deepEqual(await tasks.convertAllDates(root, "dataview", [], true), { tasks: 1, notes: 1 });
  assert.equal(await fs.readFile(file, "utf8"), source);
  assert.deepEqual(await tasks.convertAllDates(root, "dataview"), { tasks: 1, notes: 1 });
  assert.equal(await fs.readFile(file, "utf8"), source.replace("Review 📅 2026-12-15", "Review [due:: 2026-12-15]"));
});

test("the display fallback applies only when the filter hides the entire title", () => {
  const filter = { marker: "#task", hide: true };
  const [task, subtag] = tasks.parseTasks("- [ ] #task #task\n- [ ] #task/team", note, false, filter);

  assert.equal(tasks.taskTitle(task), "");
  assert.equal(tasks.taskDisplayTitle(task), "Untitled Task");
  assert.equal(tasks.taskDisplayTitle(subtag), "#task/team");
  assert.equal(tasks.taskDisplayTitle({ title: "" }), "");
});

test("a blank edit is allowed only for a title already hidden by the filter", () => {
  const filter = { marker: "#task", hide: true };
  const [hidden, visible] = tasks.parseTasks("- [ ] #task\n- [ ] #task Buy milk", note, false, filter);
  const [plain] = tasks.parseTasks("- [ ] Buy milk", note, false);

  assert.equal(tasks.canSaveTaskTitle(hidden, " "), true);
  assert.equal(tasks.lineEdits.setTitle(hidden.raw, " ", filter), hidden.raw);
  assert.equal(tasks.canSaveTaskTitle(visible, " "), false);
  assert.equal(tasks.canSaveTaskTitle(visible, "#task #task 📅 2026-12-15"), false);
  assert.equal(tasks.canSaveTaskTitle(visible, "#task/team"), true);
  assert.equal(tasks.canSaveTaskTitle(plain, " "), false);
});

test("date conversion leaves a task alone if it would remove the literal filter", async (t) => {
  const root = await fixture(t);
  await config(root, { globalFilter: "📅" });
  const source = "- [ ] Review 📅 2026-12-15\n";
  const file = await writeNote(root, source);
  assert.deepEqual(await tasks.convertAllDates(root, "dataview"), { tasks: 0, notes: 0 });
  assert.equal(await fs.readFile(file, "utf8"), source);
});

test("editing a title keeps a hidden standalone marker even when the new title contains a subtag", async (t) => {
  const root = await fixture(t);
  await config(root, { globalFilter: "#task", removeGlobalFilter: true });
  await writeNote(root, "- [ ] #task Old #task/team\n");
  const [task] = await tasks.scanTasks(root, project);
  const optimistic = tasks.applyLineEdit(task, (line) =>
    tasks.lineEdits.setTitle(line, "New #task/team", task.globalFilter)
  );
  assert.equal(optimistic.raw, "- [ ] #task New #task/team");
});
