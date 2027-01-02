import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { dayKey, daysBetween, historyView, rolledOverDays, Todo, todayView } from "../src/todos";

const at = (d: string) => new Date(`${d}T10:00:00`).toISOString();

function todo(id: string, day: string, completed?: string): Todo {
  return { id, title: id, day, createdAt: at(day), completedAt: completed && at(completed), comments: [] };
}
const ids = (todos: Todo[]) => todos.map((t) => t.id);

test("an open todo rolls over to the next day and keeps its comments", () => {
  const item = { ...todo("a", "2026-12-30"), comments: [{ id: "c", text: "hi", createdAt: "" }] };
  assert.deepEqual(ids(todayView([item], "2026-12-30").added), ["a"]);
  const next = todayView([item], "2026-12-31");
  assert.deepEqual(ids(next.added), []);
  assert.deepEqual(ids(next.rolledOver), ["a"]);
  assert.equal(next.rolledOver[0].comments.length, 1);
});

test("rollover survives skipped days and a year change", () => {
  const item = todo("a", "2026-12-30");
  assert.equal(rolledOverDays(item, "2027-01-04"), 5);
  assert.deepEqual(ids(todayView([item], "2027-01-04").rolledOver), ["a"]);
});

test("a done todo does not roll over and moves to history", () => {
  const item = todo("a", "2026-12-29", "2026-12-30");
  assert.deepEqual(ids(todayView([item], "2026-12-30").done), ["a"]);
  const next = todayView([item], "2026-12-31");
  assert.deepEqual([...next.added, ...next.rolledOver, ...next.done], []);
  assert.deepEqual(historyView([item], "2026-12-31"), [{ day: "2026-12-30", todos: [item] }]);
});

test("history is grouped by day, newest first, without open todos", () => {
  const items = [todo("a", "2026-12-01", "2026-12-01"), todo("b", "2026-12-02", "2026-12-03"), todo("c", "2026-12-01")];
  assert.deepEqual(
    historyView(items, "2026-12-30").map((g) => g.day),
    ["2026-12-03", "2026-12-01"],
  );
});

test("days use the local calendar and ignore clock changes", () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  assert.equal(dayKey(new Date(2026, 0, 6, 0, 0)), "2026-01-06");
  assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2);
  assert.equal(daysBetween("2026-10-24", "2026-10-26"), 2);
});
