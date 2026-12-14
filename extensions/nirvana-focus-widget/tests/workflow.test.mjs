import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  filterTasks,
  taskArgs,
  widgetPreview,
  buildChanges,
  captureArea,
  quickCapture,
  ownTags,
  localDate,
  dateString,
  UNASSIGNED,
  subtitle,
} from "../src/lib/model.ts";

const task = {
  id: "a",
  name: "Review",
  type: "task",
  list: "next",
  areas: ["Work"],
  contexts: ["Design", "Desk"],
  people: ["Alex"],
  inherited: ["Work", "Design"],
  project: { id: "p" },
  note: { present: true, text: "Keep me" },
  done: false,
  in_focus: true,
  focus_reason: "due",
  due: "2026-12-14",
};
const draft = {
  title: "Review",
  tags: ["Alex", "Desk"],
  project: "p",
  list: "next",
  note: "Keep me",
  due: localDate(task.due),
  focus: false,
};
test("new tasks respect explicit area, including Unassigned", () => {
  assert.equal(captureArea(defaults(), " Kuma "), "Kuma");
  assert.equal(captureArea({ ...defaults(), area: "Work" }, "Kuma"), "Work");
  assert.equal(captureArea({ ...defaults(), area: UNASSIGNED }, "Kuma"), "");
});
test("quick add accepts plain titles and rejects whitespace", () => {
  assert.deepEqual(quickCapture(" #1 买纸 "), { name: "#1 买纸", state: "inbox" });
  assert.deepEqual(quickCapture("Todo", "Kuma").tags, ["Kuma"]);
  assert.throws(() => quickCapture("  "));
});
test("hidden project tags are excluded from replacement tags", () => {
  assert.deepEqual(ownTags(task), ["Desk", "Alex"]);
  assert.deepEqual(buildChanges({ ...draft, tags: ["Alex"] }, task), { tags: ["Alex"] });
});
test("rename preserves inherited tags, automatic Focus, notes, schedule and deadline", () => {
  assert.deepEqual(buildChanges({ ...draft, title: "Review 2" }, task), { name: "Review 2" });
  assert.deepEqual(buildChanges(draft, task), {});
});
test("clear only fields explicitly changed", () => {
  assert.deepEqual(buildChanges({ ...draft, tags: [], note: "", due: null, project: "" }, task), {
    tags: [],
    note: "",
    duedate: "",
    parentid: "",
  });
});
test("a calendar date survives time zone conversion", () => {
  assert.equal(dateString(localDate("2026-03-08")), "2026-03-08");
  assert.equal(dateString(new Date(2026, 11, 14, 0, 1)), "2026-12-14");
});
test("scheduling preserves the deadline and clears the manual star", () => {
  assert.throws(() => buildChanges({ ...draft, list: "scheduled" }, task));
  assert.deepEqual(buildChanges({ ...draft, list: "scheduled", start: localDate("2026-12-15") }, task), {
    state: "scheduled",
    startdate: "2026-12-15",
    starred: false,
  });
});
test("project creation omits task-only fields", () => {
  assert.deepEqual(buildChanges({ ...draft, focus: true }, undefined, true), {
    name: "Review",
    tags: ["Alex", "Desk"],
    note: "Keep me",
    duedate: "2026-12-14",
  });
});
test("project tasks go to Next and waiting tasks retain the person", () => {
  assert.equal(buildChanges({ ...draft, list: "inbox" }).state, "next");
  assert.equal(buildChanges({ ...draft, list: "waiting", waiting: " Alex " }).waitingfor, "Alex");
});
test("Quick Find includes parked work and Completed excludes cancelled tasks", () => {
  assert.equal(taskArgs("search").query, "is:open OR is:inactive");
  assert.equal(taskArgs("completed").query, "is:task is:completed");
  const closed = { ...task, done: true };
  assert.deepEqual(filterTasks([task, closed, { ...closed, cancelled: true }], defaults("completed")), [closed]);
});
test("inclusive mode marks unassigned rows in a filtered list", () => {
  assert.equal(subtitle({ ...task, areas: [] }, { ...defaults(), area: "Work" }, {}), "Unassigned");
});
test("every preview fits, including summary and overflow, with no skipped rows", () => {
  for (const limit of [3, 6, 9, 12])
    for (const summary of [true, false])
      for (let count = 0; count <= 28; count++) {
        const rows = Array.from({ length: count }, (_, i) => ({ ...task, id: String(i) }));
        const { visibleTasks, remaining, hasSummary } = widgetPreview(rows, {
          maxItems: String(limit),
          showSummary: summary,
        });
        assert.equal(remaining + visibleTasks.length, count);
        assert.equal(
          visibleTasks.length + Number(hasSummary) + Number(remaining > 0),
          Math.min(limit, count + Number(summary && count > 0)),
        );
        assert.deepEqual(visibleTasks, rows.slice(0, visibleTasks.length));
      }
});
