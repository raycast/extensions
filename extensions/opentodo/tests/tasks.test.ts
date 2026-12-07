import { expect, it } from "vitest";
import { type Task } from "../src/client";
import { localDue, zonedInstant } from "../src/dates";
import { taskRows } from "../src/tasks";

const today = "2026-12-07";
const task = (id: string, fields: Partial<Task> = {}): Task => ({
  id,
  title: id,
  ...fields,
});
const tasks = [
  task("later", { due: { date: "2026-12-09" } }),
  task("today", { due: { date: today, time: "14:30" } }),
  task("old", { due: { date: "2026-12-01" }, project_id: "work" }),
  task("undated"),
  task("done", { completed_at: 123 }),
  task("deleted", { deleted_at: 123 }),
  task("skipped", { skipped: true }),
  task("archived", { project_id: "archive" }),
  task("parked", { start: "someday", due: { date: today } }),
  task("deferred", { start: "2027-01-01", due: { date: today } }),
];
const projects = [
  { id: "work", name: "Work" },
  { id: "archive", name: "Archive", archived: true },
];
it("places overdue tasks before today's tasks and omits parked, future, or closed work", () => {
  expect(taskRows(tasks, projects, "due", today).map((r) => r.task.id)).toEqual(
    ["old", "today"],
  );
});
it("includes undated and scheduled inbox tasks, with undated work last", () => {
  expect(
    taskRows(tasks, projects, "inbox", today).map((r) => r.task.id),
  ).toEqual(["deferred", "parked", "today", "later", "undated"]);
});
it("exposes encrypted titles as placeholders", () =>
  expect(
    taskRows([task("one", { title: "enc:v2:abc" })], [], "all")[0].title,
  ).toBe("Encrypted task"));
it("preserves floating days and converts fixed dates at midnight", () => {
  expect(localDue({ date: today }, "America/New_York")).toEqual({
    date: today,
  });
  expect(
    localDue(
      { date: "2026-10-12", time: "02:00", tz: "Asia/Tokyo" },
      "Europe/Berlin",
    ),
  ).toEqual({ date: "2026-10-11", time: "19:00" });
});
it("uses OpenTodo's first valid instant for a gap and earlier instant for an overlap", () => {
  expect(
    new Date(
      zonedInstant("2026-03-08", "02:30", "America/New_York"),
    ).toISOString(),
  ).toBe("2026-03-08T07:00:00.000Z");
  expect(
    new Date(
      zonedInstant("2026-11-01", "01:30", "America/New_York"),
    ).toISOString(),
  ).toBe("2026-11-01T05:30:00.000Z");
});
