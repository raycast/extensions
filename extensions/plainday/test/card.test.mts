// Tests for what the Timer widget's card says (src/time-entries/card.ts), against invented daily notes
// in a temporary vault, and for the folder watch that keeps a shown card current
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import moment from "moment";
import { clockTime, readCard } from "../src/time-entries/card.ts";
import { Vault } from "../src/time-entries/vault.ts";
import { everySecond, watchFolder } from "../src/time-entries/watch.ts";
import { COPY } from "../scripts/sync-logic.mts";

const AT = "YYYY-MM-DD h:mm:ssa";

// The card for a vault with these notes at its root, read at `now`
function card(notes: Record<string, string>, now = "2026-09-21 3:42:10pm") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "plainday-card-"));
  fs.mkdirSync(path.join(root, ".obsidian"));
  for (const [day, text] of Object.entries(notes)) fs.writeFileSync(path.join(root, `${day}.md`), text);
  return readCard(new Vault(root, COPY, () => moment(now, AT)));
}

const running = (line: string, start = "3:00pm") => `${line}\n\t- ${start} - \n`;
const at = (time: string) => moment(time, AT).valueOf();

test("a timer on a project's task: the task without its marks, the project, and the start", () => {
  const c = card({
    "2026-09-21": running(
      "- [/] Draft the proposal [[Projects/Harbor Books/Harbor Books|⭕]] 🆓 [[2026-09-20 Proposal|📝]] ^k3x9m2",
    ),
  });
  assert.ok(c.kind === "running");
  assert.equal(c.title, "Draft the proposal");
  assert.equal(c.subtitle, "Harbor Books");
  assert.equal(c.startedAt, at("2026-09-21 3:00:00pm"));
});

test("a timer on an area's task shows the area", () => {
  const c = card({ "2026-09-21": running("- [/] Water the plants [[Areas/Home/Home|🗃️]]") });
  assert.ok(c.kind === "running");
  assert.equal(c.title, "Water the plants");
  assert.equal(c.subtitle, "Home");
});

test("a timer on a task with no project; a link in its words stays", () => {
  const c = card({ "2026-09-21": running("- [/] Read [[Style guide|the guide]] again") });
  assert.ok(c.kind === "running");
  assert.equal(c.title, "Read the guide again");
  assert.equal(c.subtitle, undefined);
});

test("a due date and a forward date come off the title too", () => {
  const c = card({
    "2026-09-21": running(
      "- [/] Fix the header [[Harbor Books|⭕]] [[2026-10-08#^k3x9m2|10/8]] [[2026-09-30|🚩 9/30]]",
    ),
  });
  assert.ok(c.kind === "running");
  assert.equal(c.title, "Fix the header");
  assert.equal(c.subtitle, "Harbor Books");
});

test("a task that is only a mark keeps it", () => {
  const c = card({ "2026-09-21": running("- [/] [[Harbor Books|⭕]]") });
  assert.ok(c.kind === "running");
  assert.equal(c.title, "⭕");
});

test("in today's note, a start after now ran past midnight", () => {
  const c = card({ "2026-09-21": running("- [/] Late edits", "11:50pm") }, "2026-09-21 12:10:30am");
  assert.ok(c.kind === "running");
  assert.equal(c.startedAt, at("2026-09-20 11:50:00pm"));
});

test("a timer left running on an earlier day says since when", () => {
  const c = card({
    "2026-09-21": "- [ ] Something else\n",
    "2026-09-19": running("- [/] Fix the header [[Harbor Books|⭕]]"),
  });
  assert.ok(c.kind === "late");
  assert.equal(c.title, "⚠ Fix the header");
  assert.equal(c.subtitle, "Running since 9/19 3:00pm");
  assert.equal(c.startedAt, at("2026-09-19 3:00:00pm"));
});

test("no timer running, with or without a note for today", () => {
  assert.deepEqual(card({ "2026-09-21": "- [ ] Fix the header\n" }), { kind: "none", title: "No timer running" });
  assert.deepEqual(card({}), { kind: "none", title: "No timer running" });
});

test("a vault that can't be found, or none chosen, says so and points to the settings", () => {
  for (const root of ["", path.join(os.tmpdir(), "plainday-no-such-vault")]) {
    const c = readCard(new Vault(root, COPY));
    assert.ok(c.kind === "error");
    assert.ok(c.title);
    assert.equal(c.settings, true);
  }
});

test("the time reads as minutes and seconds, with hours from an hour on", () => {
  const s = (n: number) => clockTime(0, n * 1000);
  assert.deepEqual([0, 46, 2530, 3599, 3600, 3930, 172_805].map(s), [
    "0:00",
    "0:46",
    "42:10",
    "59:59",
    "1:00:00",
    "1:05:30",
    "48:00:05",
  ]);
  assert.equal(clockTime(5000, 0), "0:00");
});

test("the tick comes once a second, and not after it's stopped", async () => {
  const at: number[] = [];
  const stop = everySecond(() => at.push(Date.now()));
  await sleep(3100);
  stop();
  const count = at.length;
  assert.ok(count >= 3 && count <= 4, `${count} ticks`);
  assert.equal(new Set(at.map((t) => Math.round(t / 1000))).size, count);
  await sleep(1200);
  assert.equal(at.length, count);
});

test("the watch reports a burst of changes once, and nothing after it's stopped", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "plainday-watch-"));
  const file = path.join(folder, "2026-09-21.md");
  let calls = 0;
  const stop = watchFolder(folder, () => calls++, 100);
  await sleep(200);
  calls = 0;
  fs.writeFileSync(file, "one");
  fs.writeFileSync(file, "two");
  const deadline = Date.now() + 5000;
  while (calls === 0 && Date.now() < deadline) await sleep(20);
  await sleep(300);
  assert.equal(calls, 1);

  // Stopped with a change still settling, and another made after
  fs.writeFileSync(file, "three");
  await sleep(50);
  stop();
  fs.writeFileSync(file, "four");
  await sleep(400);
  assert.equal(calls, 1);
});

test("watching a folder that isn't there does nothing", () => {
  watchFolder(path.join(os.tmpdir(), "plainday-no-such-folder"), () => assert.fail())();
});
