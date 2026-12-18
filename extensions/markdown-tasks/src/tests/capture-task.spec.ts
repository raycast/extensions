import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { captureTask, findProjects, formatTask, isOpenProject, insertTask } from "../api/captureTask.service";

vi.mock("@raycast/api");

describe("formatTask", () => {
  it("formats title, dates in local time, and indented notes", () => {
    const task = formatTask({
      title: " Ship PDU template ",
      notes: "line one\n\n  - line two",
      when: new Date(2026, 10, 17, 23, 30),
      due: new Date(2026, 10, 20),
      created: new Date(2026, 10, 16),
    });
    expect(task).toBe("- [ ] Ship PDU template ⏳ 2026-11-17 📅 2026-11-20 ➕ 2026-11-16\n\t- line one\n\t- line two");
  });

  it("omits empty dates and rejects empty titles", () => {
    expect(formatTask({ title: "A", when: null })).toBe("- [ ] A");
    expect(() => formatTask({ title: "  " })).toThrow();
  });
});

describe("insertTask (prepend)", () => {
  const task = "- [ ] New";

  it("puts the task right under the heading after one blank line, above existing tasks", () => {
    const note = "## Tasks\n\n- [ ] Old\n\t- child\n- [x] Done\n\n## Overview\n";
    expect(insertTask(note, task, "Tasks")).toBe(
      "## Tasks\n\n- [ ] New\n- [ ] Old\n\t- child\n- [x] Done\n\n## Overview\n"
    );
  });

  it("normalises spacing when the list hugs the heading or has extra blanks", () => {
    expect(insertTask("## Tasks\n- [ ] Old", task, "Tasks")).toBe("## Tasks\n\n- [ ] New\n- [ ] Old");
    expect(insertTask("## Tasks\n\n\n- [ ] Old", task, "Tasks")).toBe("## Tasks\n\n- [ ] New\n- [ ] Old");
  });

  it("handles an empty section at end of file and before another heading", () => {
    expect(insertTask("## Query\n\n## Tasks\n\n", task, "Tasks")).toBe("## Query\n\n## Tasks\n\n- [ ] New");
    expect(insertTask("## Tasks\n## Next", task, "Tasks")).toBe("## Tasks\n\n- [ ] New\n\n## Next");
  });

  it("ignores headings inside code fences", () => {
    const note = "```\n## Tasks\n```\n\n## Tasks\n\n- [ ] Old";
    expect(insertTask(note, task, "Tasks")).toBe("```\n## Tasks\n```\n\n## Tasks\n\n- [ ] New\n- [ ] Old");
  });

  it("creates the heading below frontmatter when missing", () => {
    const note = "---\ntype: project\n---\n\n## Overview\nText";
    expect(insertTask(note, task, "Tasks")).toBe("---\ntype: project\n---\n## Tasks\n\n- [ ] New\n\n## Overview\nText");
  });

  it("keeps multi-line tasks together", () => {
    expect(insertTask("## Tasks\n\n- [ ] Old", "- [ ] New\n\t- note", "Tasks")).toBe(
      "## Tasks\n\n- [ ] New\n\t- note\n- [ ] Old"
    );
  });
});

describe("insertTask (append)", () => {
  const task = "- [ ] New";

  it("adds after the last item and its children, before the next heading", () => {
    const note = "## Tasks\n\n- [ ] Old\n\t- child\n\n## Overview\n- not this";
    expect(insertTask(note, task, "Tasks", "append")).toBe(
      "## Tasks\n\n- [ ] Old\n\t- child\n- [ ] New\n\n## Overview\n- not this"
    );
  });

  it("keeps subheadings inside the section", () => {
    const note = "## Tasks\n### Later\n- [ ] A\n## Next";
    expect(insertTask(note, task, "Tasks", "append")).toBe("## Tasks\n### Later\n- [ ] A\n- [ ] New\n## Next");
  });

  it("uses the prepend layout for an empty section", () => {
    expect(insertTask("## Tasks\n\n## Next", task, "Tasks", "append")).toBe("## Tasks\n\n- [ ] New\n\n## Next");
  });
});

describe("isOpenProject", () => {
  const q = { property: "type", value: "project" };
  it("matches string, list, and tag-style values; hides closed statuses", () => {
    expect(isOpenProject({ type: "Project" }, q)).toBe(true);
    expect(isOpenProject({ tags: ["work", "#project"] }, { property: "tags", value: "project" })).toBe(true);
    expect(isOpenProject({ type: "project", status: "archived" }, q)).toBe(false);
    expect(isOpenProject({ type: "area" }, q)).toBe(false);
    expect(isOpenProject(undefined, q)).toBe(false);
  });
});

describe("captureTask + findProjects (fs)", () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "capture-task-"));
    await fs.mkdir(path.join(root, "Projects"));
    await fs.writeFile(
      path.join(root, "Projects", "SES.md"),
      "---\ntype: project\naliases: [Service]\n---\n## Tasks\n\n- [ ] Old\n"
    );
    await fs.writeFile(path.join(root, "Projects", "Old.md"), "---\ntype: project\nstatus: done\n---\n");
    await fs.writeFile(path.join(root, "Random.md"), "# Hi\n");
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("finds open projects with aliases", async () => {
    const projects = await findProjects(root, { property: "type", value: "project" });
    expect(projects.map((p) => [p.title, p.relativePath, p.aliases])).toEqual([
      ["SES", path.join("Projects", "SES.md"), ["Service"]],
    ]);
  });

  it("writes the task into the project note", async () => {
    await captureTask(root, "Projects/SES.md", { title: "New" }, "Tasks");
    expect(await fs.readFile(path.join(root, "Projects", "SES.md"), "utf8")).toBe(
      "---\ntype: project\naliases: [Service]\n---\n## Tasks\n\n- [ ] New\n- [ ] Old\n"
    );
  });

  it("refuses paths outside the tasks folder", async () => {
    await expect(captureTask(root, "../x.md", { title: "New" }, "Tasks")).rejects.toThrow();
  });
});
