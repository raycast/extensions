import { afterEach, describe, expect, it } from "vitest";
import { setTaskTag } from "../api/taskTag";
import { parseTasks, taskMarkdown } from "../api/tasks.service";

afterEach(() => setTaskTag("", false));

describe("taskMarkdown", () => {
  it("copies title, full nested notes, project and deadline without markers", () => {
    setTaskTag("#task", true);
    const content = [
      "- [ ] #task Fix template #waiting ⏫ 📅 2026-12-30",
      "\t- See https://example.com/a",
      "\t\t- Nested detail",
      "\t- [x] Reproduce it",
      "\t1. Numbered step",
      "\tPlain line",
      "- [ ] #task Other",
    ].join("\n");
    expect(taskMarkdown(parseTasks(content, "Projects/Site.md", true)[0])).toBe(
      [
        "Fix template",
        "",
        "- See https://example.com/a",
        "    - Nested detail",
        "- [x] Reproduce it",
        "1. Numbered step",
        "Plain line",
        "",
        "Project: Site",
        "Deadline: 2026-12-30",
      ].join("\n")
    );
  });

  it("copies just the title of a bare inbox task", () => {
    expect(taskMarkdown(parseTasks("- [ ] Call Sam", "Inbox.md", false)[0])).toBe("Call Sam");
  });
});
