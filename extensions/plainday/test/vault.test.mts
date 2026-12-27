// Tests for src/time-entries/vault.ts against invented daily notes in a temporary vault, with the real
// timeReport.js: the extension's own copy in assets/, the file Raycast runs. Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import moment from "moment";
import { Vault, VaultError, elapsed, scriptOf } from "../src/time-entries/vault.ts";
import { COPY, SOURCE, mainLogic } from "../scripts/sync-logic.mts";

const DAYS = "Planner/days";

// A vault with only the Daily Notes settings and these notes ({ "2026-09-21": text }), no Obsidian
// PM scripts; the timer runs its own copy of timeReport.js. The clock reads `now` ("2026-09-21 3:42pm")
function vault(
  notes: Record<string, string>,
  now = "2026-09-21 3:42pm",
  opts: object | null = { folder: DAYS, format: "YYYY-MM-DD" },
) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "obsidian-pm-raycast-"));
  fs.mkdirSync(path.join(root, ".obsidian"));
  if (opts) fs.writeFileSync(path.join(root, ".obsidian/daily-notes.json"), JSON.stringify(opts));
  const folder = opts ? DAYS : "";
  if (folder) fs.mkdirSync(path.join(root, folder), { recursive: true });
  for (const [day, text] of Object.entries(notes)) fs.writeFileSync(path.join(root, folder, `${day}.md`), text);
  const v = new Vault(root, COPY, () => moment(now, "YYYY-MM-DD h:mma"));
  const note = (day: string) => fs.readFileSync(path.join(root, folder, `${day}.md`), "utf8");
  return { v, root, note };
}

const TODAY = [
  "- [<] 9:00am\tTeam standup",
  "\t- 9:30am",
  "- [ ] Draft the proposal [[Harbor Books|⭕]]",
  "\t- 9:40am - 11:05am: outline",
  "\t- [ ] Check the numbers",
  "- [/] Fix the header",
  "\t- 3:00pm - ",
  "- [x] Send the invoice",
  "- [>] Call the printer",
  "",
].join("\n");

test("elapsed reads as hours and minutes", () => {
  assert.equal(elapsed(0), "0:00");
  assert.equal(elapsed(42), "0:42");
  assert.equal(elapsed(65), "1:05");
});

test("finds today's running timer, with its task and time so far", () => {
  const { v } = vault({ "2026-09-21": TODAY });
  const t = v.running();
  assert.ok(t);
  assert.equal(t.path, `${DAYS}/2026-09-21.md`);
  assert.equal(t.line, 6);
  assert.equal(t.start, "3:00pm");
  assert.equal(t.task, "Fix the header");
  assert.equal(t.daysAgo, 0);
  assert.equal(t.minutes, 42);
});

test("no running timer", () => {
  const { v } = vault({ "2026-09-21": TODAY.replace("3:00pm - ", "3:00pm - 3:20pm") });
  assert.equal(v.running(), null);
});

test("lists today's open tasks and events, not done, forwarded or running ones, and not sub-tasks", () => {
  const { v } = vault({ "2026-09-21": TODAY });
  // A sub-task's clock is its task's (OBS-193), so "Check the numbers" isn't offered on its own
  assert.deepEqual(
    v.tasks().map((t) => t.label),
    ["9:00am Team standup", "Draft the proposal ⭕"],
  );
});

test("starts a timer on an open task: after its entries, above its sub-tasks, and marks it started", () => {
  const { v, note } = vault({ "2026-09-21": TODAY.replace("3:00pm - ", "3:00pm - 3:20pm") });
  const task = v.tasks().find((t) => t.label.startsWith("Draft"))!;
  assert.equal(v.start(task), "Started Draft the proposal ⭕");
  const lines = note("2026-09-21").split("\n");
  assert.equal(lines[2], "- [/] Draft the proposal [[Harbor Books|⭕]]");
  assert.equal(lines[4], "\t- 3:42pm - ");
  assert.equal(lines[5], "\t- [ ] Check the numbers");
});

test("starting while a timer runs switches: the running one ends at the same minute", () => {
  const { v, note } = vault({ "2026-09-21": TODAY });
  const task = v.tasks().find((t) => t.label.startsWith("Draft"))!;
  assert.equal(v.start(task), "Started Draft the proposal ⭕ · stopped Fix the header (0:42)");
  const text = note("2026-09-21");
  assert.match(text, /\t- 3:00pm - 3:42pm\n/);
  assert.match(text, /\t- 3:42pm - \n\t- \[ \] Check the numbers/);
  assert.equal(v.timers().length, 1);
  assert.equal(v.running()?.task, "Draft the proposal ⭕");
});

test("starting stops every timer running today, so only one is left", () => {
  const two = TODAY.replace("\t- 9:40am - 11:05am: outline", "\t- 9:40am - 11:05am: outline\n\t- 2:30pm - ");
  const { v, note } = vault({ "2026-09-21": two });
  assert.equal(v.timers().length, 2);
  const standup = v.tasks().find((t) => t.label.includes("standup"))!;
  v.start(standup);
  const timers = v.timers();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].task, "9:00am Team standup");
  assert.match(note("2026-09-21"), /2:30pm - 3:42pm/);
  assert.match(note("2026-09-21"), /3:00pm - 3:42pm/);
});

test("stops a running timer", () => {
  const { v, note } = vault({ "2026-09-21": TODAY });
  assert.equal(v.stop(v.running()!), "Stopped Fix the header · 0:42");
  assert.match(note("2026-09-21"), /\t- 3:00pm - 3:42pm\n/);
  assert.equal(v.running(), null);
});

test("a stop finds the entry again when lines moved since it was read", () => {
  const { v, root } = vault({ "2026-09-21": TODAY });
  const t = v.running()!;
  const file = path.join(root, DAYS, "2026-09-21.md");
  fs.writeFileSync(file, "- [ ] Added meanwhile\n" + fs.readFileSync(file, "utf8"));
  v.stop(t);
  assert.match(fs.readFileSync(file, "utf8"), /\t- 3:00pm - 3:42pm\n/);
});

test("a stop of a timer that's gone says so and writes nothing", () => {
  const { v, root } = vault({ "2026-09-21": TODAY });
  const t = v.running()!;
  const file = path.join(root, DAYS, "2026-09-21.md");
  const stopped = TODAY.replace("3:00pm - ", "3:00pm - 3:10pm");
  fs.writeFileSync(file, stopped);
  assert.throws(
    () => v.stop(t),
    (e: unknown) => e instanceof VaultError && e.kind === "changed",
  );
  assert.equal(fs.readFileSync(file, "utf8"), stopped);
});

test("a timer left running on an earlier day comes after today's, and can't be stopped from here", () => {
  const { v, note } = vault({
    "2026-09-19": "- [/] Old task\n\t- 3:00pm - \n",
    "2026-09-21": TODAY,
  });
  const timers = v.timers();
  assert.deepEqual(
    timers.map((t) => [t.task, t.daysAgo]),
    [
      ["Fix the header", 0],
      ["Old task", 2],
    ],
  );
  assert.throws(
    () => v.stop(timers[1]),
    (e: unknown) => e instanceof VaultError && e.kind === "long" && !!e.timer,
  );
  assert.equal(note("2026-09-19"), "- [/] Old task\n\t- 3:00pm - \n");
});

test("yesterday's timer started late in the evening stops if it's under 12 hours", () => {
  const { v, note } = vault(
    { "2026-09-20": "- [/] Late task\n\t- 11:00pm - \n", "2026-09-21": "" },
    "2026-09-21 1:15am",
  );
  const t = v.running()!;
  assert.equal(t.minutes, 135);
  assert.equal(v.stop(t), "Stopped Late task · 2:15");
  assert.equal(note("2026-09-20"), "- [/] Late task\n\t- 11:00pm - 1:15am\n");
});

test("a switch refuses when today's timer would run 12 hours or more", () => {
  const long = TODAY.replace("3:00pm - ", "2:00am - ");
  const { v, note } = vault({ "2026-09-21": long });
  const task = v.tasks().find((t) => t.label.startsWith("Draft"))!;
  assert.throws(
    () => v.start(task),
    (e: unknown) => e instanceof VaultError && e.kind === "long",
  );
  assert.equal(note("2026-09-21"), long);
});

test("no daily note for today", () => {
  const { v } = vault({ "2026-09-20": TODAY });
  assert.equal(v.running()?.daysAgo, 1);
  assert.throws(
    () => v.tasks(),
    (e: unknown) => e instanceof VaultError && e.kind === "note",
  );
});

test("a folder that isn't a vault, or no folder chosen", () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "obsidian-pm-raycast-"));
  for (const root of [empty, ""]) {
    assert.throws(
      () => new Vault(root, COPY).running(),
      (e: unknown) => e instanceof VaultError && e.kind === "settings",
    );
  }
});

test("a vault with no Config/Scripts folder: finds the running timer, lists the tasks, starts one", () => {
  const { v, root, note } = vault({ "2026-09-21": TODAY });
  assert.deepEqual(fs.readdirSync(root).sort(), [".obsidian", "Planner"]);
  assert.equal(v.running()?.task, "Fix the header");
  const task = v.tasks().find((t) => t.label.startsWith("Draft"))!;
  assert.equal(v.start(task), "Started Draft the proposal ⭕ · stopped Fix the header (0:42)");
  assert.match(note("2026-09-21"), /\t- 9:40am - 11:05am: outline\n\t- 3:42pm - \n/);
});

test("the extension's copy missing says to install it again", () => {
  const { root } = vault({ "2026-09-21": TODAY });
  const v = new Vault(root, path.join(root, "no-such/timeReport.js"));
  assert.throws(
    () => v.running(),
    (e: unknown) =>
      e instanceof VaultError &&
      e.kind === "install" &&
      e.message === "The extension is missing its timeReport.js: install it again",
  );
});

test("the copy loads with a bare customJS read, which a later timeReport.js may have", () => {
  const { root } = vault({ "2026-09-21": TODAY });
  const logic = path.join(root, "timeReport.js");
  fs.writeFileSync(
    logic,
    fs.readFileSync(COPY, "utf8") +
      "\nTimeReport.prototype.lines = function (t) { return customJS?.x ?? t.split('\\n'); };\n",
  );
  const v = new Vault(root, logic, () => moment("2026-09-21 3:42pm", "YYYY-MM-DD h:mma"));
  assert.equal(v.running()?.task, "Fix the header");
});

// The copy in the shape obsidian-pm's class files have since its OBS-271: a module that imports
// what it uses, then `export default class`, with `plainday` for `customJS`
const moduleShape = (text: string) =>
  'import { getFrontMatterInfo, moment, Notice, parseYaml, Platform } from "obsidian";\n' +
  'import { app, plainday } from "../host.js";\n\n' +
  text.replace(/^class TimeReport\b/m, "export default class TimeReport").replace(/\bcustomJS\b/g, "plainday");

test("the copy loads as a script and as a module, the shape obsidian-pm's class files have since OBS-271, and both do the same", () => {
  const runs = [(t: string) => t, moduleShape].map((shape) => {
    const { root, note } = vault({ "2026-09-21": TODAY });
    const logic = path.join(root, "timeReport.js");
    fs.writeFileSync(logic, shape(fs.readFileSync(COPY, "utf8")));
    const v = new Vault(root, logic, () => moment("2026-09-21 3:42pm", "YYYY-MM-DD h:mma"));
    const running = v.running()?.task;
    const labels = v.tasks().map((t) => t.label);
    const started = v.start(v.tasks().find((t) => t.label.startsWith("Draft"))!);
    return { running, labels, started, note: note("2026-09-21") };
  });
  assert.equal(runs[0].running, "Fix the header");
  assert.deepEqual(runs[1], runs[0]);
});

test("a module line the timer can't read says which; a script comes back as it is", () => {
  assert.throws(
    () => scriptOf('import TimeReport from "./timeReport.js";\nexport default class TimeReport {}\n'),
    /timeReport\.js:1: a line the timer can't read/,
  );
  assert.equal(scriptOf("class TimeReport {}\n"), "class TimeReport {}\n");
  assert.equal(
    scriptOf('import { a, b } from "x";\nimport * as c from "y";\n\nexport default class TimeReport {}\n'),
    "var a = globalThis.a, b = globalThis.b;\nvar c = globalThis.c;\n\nclass TimeReport {}\n",
  );
});

test("without Daily Notes settings, notes are YYYY-MM-DD at the vault root", () => {
  const { v } = vault({ "2026-09-21": TODAY }, "2026-09-21 3:42pm", null);
  assert.equal(v.todayPath(), "2026-09-21.md");
  assert.equal(v.running()?.task, "Fix the header");
});

test("keeps a byte order mark and Windows line endings", () => {
  const crlf = "﻿" + TODAY.replace(/\n/g, "\r\n");
  const { v, note } = vault({ "2026-09-21": crlf });
  const task = v.tasks().find((t) => t.label.startsWith("Draft"))!;
  v.start(task);
  const text = note("2026-09-21");
  assert.ok(text.startsWith("﻿- [<]"));
  assert.ok(!/[^\r]\n/.test(text));
  assert.match(text, /3:00pm - 3:42pm\r\n/);
  assert.match(text, /\t- 3:42pm - \r\n/);
});

test("a start finds its task again by label when lines moved", () => {
  const { v, root, note } = vault({ "2026-09-21": TODAY });
  const task = v.tasks().find((t) => t.label.startsWith("Draft"))!;
  const file = path.join(root, DAYS, "2026-09-21.md");
  fs.writeFileSync(file, "- [ ] Added meanwhile\n" + fs.readFileSync(file, "utf8"));
  v.start(task);
  assert.match(
    note("2026-09-21"),
    /- \[\/\] Draft the proposal \[\[Harbor Books\|⭕\]\]\n\t- 9:40am - 11:05am: outline\n\t- 3:42pm - /,
  );
});

test("the obsidian:// link names the vault by its folder", () => {
  const v = new Vault("/vaults/My Vault", COPY);
  assert.equal(v.url("days/2026-09-21.md"), "obsidian://open?vault=My%20Vault&file=days%2F2026-09-21.md");
});

// Local only: the copy must match obsidian-pm's main, read through git, when there's a clone
const main = mainLogic();
test(
  "the copy of timeReport.js matches obsidian-pm's main (npm run sync-logic)",
  { skip: !main && "no obsidian-pm clone" },
  () => {
    assert.ok(
      fs.readFileSync(COPY).equals(main!.text),
      `behind ${SOURCE} at main ${main!.commit}: run npm run sync-logic`,
    );
  },
);

test("the note mark is the vault's Plainday settings': ⋯ when they hold none, 📝 with no settings", () => {
  const note = (mark: string) =>
    `- [/] Draft the proposal [[Harbor Books|⭕]] [[2026-09-20 Proposal|${mark}]]\n\t- 3:00pm - \n`;
  const read = (mark: string, settings?: string) => {
    const { v, root } = vault({ "2026-09-21": note(mark) });
    if (settings !== undefined) {
      fs.mkdirSync(path.join(root, ".obsidian/plugins/plainday"), { recursive: true });
      fs.writeFileSync(path.join(root, ".obsidian/plugins/plainday/data.json"), settings);
    }
    const timer = v.running();
    return `${timer?.title} / ${timer?.project}`;
  };
  const right = "Draft the proposal / Harbor Books";
  assert.equal(read("⋯", '{ "dates": {} }'), right, "settings from before the mark was one");
  assert.equal(read("📝"), right, "no settings");
  assert.equal(read("📝", "{ not JSON"), right, "settings that don't read");
  assert.equal(read("💬", '{ "marks": { "note": "💬" } }'), right, "the mark in the settings");
  assert.notEqual(read("⋯", '{ "marks": { "note": "📝" } }'), right, "only that one is read");
});

test("a change to the note mark is read without starting over", () => {
  const { v, root } = vault({
    "2026-09-21": "- [/] Fix the header [[Harbor Books|⭕]] [[Header|💬]]\n\t- 3:00pm - \n",
  });
  const project = () => v.running()?.project;
  assert.notEqual(project(), "Harbor Books");
  fs.mkdirSync(path.join(root, ".obsidian/plugins/plainday"), { recursive: true });
  fs.writeFileSync(path.join(root, ".obsidian/plugins/plainday/data.json"), '{ "marks": { "note": "💬" } }');
  assert.equal(project(), "Harbor Books");
});
