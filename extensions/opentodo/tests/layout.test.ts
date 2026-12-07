import { describe, expect, it } from "vitest";
import { askPrompt, taskContext } from "../src/ai-context";
import { dateAccessory, displayText, groupTasks, taskRows } from "../src/tasks";
import { type Task } from "../src/client";

const today = "2026-12-31";
const projects = [
  { id: "p", name: "Design" },
  { id: "hidden", name: "Hidden" },
];
const tasks: Task[] = [
  {
    id: "a",
    title: "Review [brief](https://example.test/a_(b))",
    description: "Private notes",
    project_id: "p",
    due: { date: today, time: "14:30" },
  },
  { id: "b", title: "Open package", due: { date: "2027-01-01" } },
  { id: "c", title: "Secret", project_id: "hidden" },
  { id: "d", title: "Unknown", project_id: "unknown" },
  { id: "e", title: "enc:v1:content" },
  { id: "f", title: "Past", due: { date: "2026-12-29" } },
];
const account = { encrypted: false, excludedProjects: ["hidden"] };
describe("task views", () => {
  it("uses link labels in task titles and preserves ordinary brackets", () => {
    expect(displayText(tasks[0].title!)).toBe("Review brief");
    expect(displayText("[FYI] file [here](https://example.test/doc)")).toBe(
      "[FYI] file here",
    );
  });
  it("groups sorted rows across the end of the year", () => {
    expect(
      Array.from(
        groupTasks(taskRows(tasks, projects, "all", today), today).keys(),
      ),
    ).toEqual(["Overdue", "Today", "Tomorrow", "No Due Date"]);
  });
  it("keeps all-day rows compact and retains times or overdue dates", () => {
    const [past, timed] = taskRows(tasks, projects, "due", today);
    expect(dateAccessory(timed, true, today)).toBe("14:30");
    expect(dateAccessory({ ...timed, due: { date: today } }, true, today)).toBe(
      "",
    );
    expect(dateAccessory(past, false, today)).toContain("29");
  });
  it("filters by upcoming date or exact project", () => {
    expect(
      taskRows(tasks, projects, "upcoming", today).map((r) => r.task.id),
    ).toEqual(["b"]);
    expect(
      taskRows(tasks, projects, "project:p", today).map((r) => r.task.id),
    ).toEqual(["a"]);
  });
});
describe("AI task context", () => {
  it("omits excluded and unknown projects, ciphertext, notes and IDs", () => {
    const result = taskContext(
      tasks,
      projects,
      account,
      { filter: "all" },
      today,
    );
    expect(result.tasks.map((t) => t.title)).toEqual([
      "Past",
      "Review brief",
      "Open package",
    ]);
    expect(result.tasks[1]).toEqual({
      title: "Review brief",
      project: "Design",
      priority: 4,
      due: "2026-12-31 14:30",
    });
    expect(askPrompt("Which one?", result)).not.toContain("Private notes");
  });
  it("rejects encrypted accounts and missing project policy", () => {
    expect(() =>
      taskContext(
        tasks,
        projects,
        { encrypted: true, excludedProjects: [] },
        {},
        today,
      ),
    ).toThrow(/encrypt/i);
    expect(() =>
      taskContext(tasks, projects, { encrypted: false }, {}, today),
    ).toThrow(/project settings/);
  });
  it("keeps task, project and search selections within the eligible view", () => {
    expect(
      taskContext(
        tasks,
        projects,
        account,
        { filter: "all", taskId: "c" },
        today,
      ).total,
    ).toBe(0);
    expect(
      taskContext(
        tasks,
        projects,
        account,
        { filter: "upcoming", query: "Design" },
        today,
      ).total,
    ).toBe(0);
    expect(
      taskContext(
        tasks,
        projects,
        account,
        { filter: "project:p", query: "BRIEF" },
        today,
      ).total,
    ).toBe(1);
  });
  it("reports the true match count when the context is truncated", () => {
    const many = Array.from({ length: 43 }, (_, i) => ({
      id: String(i),
      title: "Test",
    }));
    const result = taskContext(many, [], account, { filter: "all" }, today);
    expect(result.total).toBe(43);
    expect(result.tasks).toHaveLength(40);
  });
});

it("matches words across a title and its project in the AI view", () => {
  expect(
    taskContext(
      tasks,
      projects,
      account,
      { filter: "all", query: "design BRIEF" },
      today,
    ).total,
  ).toBe(1);
});
