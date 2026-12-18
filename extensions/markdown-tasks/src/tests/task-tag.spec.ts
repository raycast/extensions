import { afterEach, describe, expect, it, vi } from "vitest";
import { formatTask } from "../api/captureTask.service";
import { setTaskTag } from "../api/taskTag";
import { applyLineEdit, convertNoteDates, lineEdits, parseTasks } from "../api/tasks.service";

vi.mock("@raycast/api");

const note = [
  "- [ ] Buy milk",
  "- [ ] #task Ship the release 📅 2026-12-15",
  "- [ ] Plan trip #task/travel",
  "- [ ] Read #tasks list",
  "- [x] Done thing #task ✅ 2026-12-10",
].join("\n");

const titles = () => parseTasks(note, "A.md", false).map((t) => t.title);

describe("task tag", () => {
  afterEach(() => setTaskTag("", true));

  it("treats every checkbox as a task when no tag is set", () => {
    expect(titles()).toHaveLength(5);
  });

  it("keeps only tagged checkboxes, including nested tags", () => {
    setTaskTag("#task", false);
    expect(titles()).toEqual(["#task Ship the release", "Plan trip #task/travel", "Done thing #task"]);
  });

  it("hides the bare tag in titles but leaves nested tags", () => {
    setTaskTag("#task", true);
    expect(titles()).toEqual(["Ship the release", "Plan trip #task/travel", "Done thing"]);
  });

  it("adds the tag to captured tasks once", () => {
    setTaskTag("#task", true);
    expect(formatTask({ title: "Call Sam" })).toBe("- [ ] #task Call Sam");
    expect(formatTask({ title: "Call Sam #task" })).toBe("- [ ] Call Sam #task");
    setTaskTag("", true);
    expect(formatTask({ title: "Call Sam" })).toBe("- [ ] Call Sam");
  });

  it("keeps the tag when a title edit leaves it out", () => {
    setTaskTag("#task", true);
    const line = "- [ ] #task Ship the release 📅 2026-12-15";
    expect(lineEdits.setTitle(line, "Ship v2")).toBe("- [ ] #task Ship v2 📅 2026-12-15");
    const [task] = parseTasks(line, "A.md", false);
    const edited = applyLineEdit(task, (l) => lineEdits.setTitle(l, "Ship v2"));
    expect(edited.title).toBe("Ship v2");
    expect(lineEdits.complete(line, "2026-12-14")).toContain("#task");
  });

  it("converts dates only on tagged tasks", () => {
    setTaskTag("#task", true);
    const result = convertNoteDates("- [ ] Plain 📅 2026-12-15\n- [ ] #task Tagged 📅 2026-12-15", "dataview");
    expect(result.tasks).toBe(1);
    expect(result.content).toBe("- [ ] Plain 📅 2026-12-15\n- [ ] #task Tagged [due:: 2026-12-15]");
  });
});

describe("task tag and Waiting For", () => {
  afterEach(() => setTaskTag("", false));

  it("keeps waiting tasks waiting when the task tag is hidden", () => {
    setTaskTag("#task", true);
    const [t] = parseTasks("- [ ] #task Hear back from Sam #waiting", "A.md", false);
    expect(t.waiting).toBe(true);
    expect(t.title).toBe("Hear back from Sam #waiting");
  });

  it("ignores #waiting as the task tag", () => {
    setTaskTag("#Waiting", true);
    const tasks = parseTasks("- [ ] Plain\n- [ ] Hear back #waiting", "A.md", false);
    expect(tasks.map((t) => [t.title, t.waiting])).toEqual([
      ["Plain", false],
      ["Hear back #waiting", true],
    ]);
    expect(formatTask({ title: "Call Sam" })).toBe("- [ ] Call Sam");
  });
});
