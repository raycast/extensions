import { afterEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { formatTask } from "../api/captureTask.service";
import { setDateFormat } from "../api/dateMarkers";
import { convertAllDates, convertNoteDates, lineEdits, parseTasks } from "../api/tasks.service";
import { clearUndo, undoLast, withUndo } from "../api/taskUndo";

vi.mock("@raycast/api");

const parse = (line: string) => parseTasks(line, "A.md", false)[0];
const day = (iso: string) => new Date(`${iso}T12:00:00`);

describe("Dataview dates", () => {
  afterEach(() => setDateFormat("emoji"));

  it("reads Dataview fields in brackets and parentheses", () => {
    const t = parse(
      "- [x] Ship [start:: 2026-12-01] (scheduled:: 2026-12-02) [due::2026-12-03] [completion:: 2026-12-04]"
    );
    expect(t.title).toBe("Ship");
    expect([t.start, t.scheduled, t.due, t.done]).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]);
  });

  it("leaves other inline fields and links in the title", () => {
    const t = parse("- [ ] Read [[Note]] [owner:: Sam] [due:: 2026-12-03]");
    expect(t.title).toBe("Read [[Note]] [owner:: Sam]");
    expect(t.due).toBe("2026-12-03");
  });

  it("writes Dataview fields when set as the format", () => {
    setDateFormat("dataview");
    expect(formatTask({ title: "Ship", when: day("2026-12-02"), due: day("2026-12-03") })).toBe(
      "- [ ] Ship [scheduled:: 2026-12-02] [due:: 2026-12-03]"
    );
    expect(lineEdits.complete("- [ ] Ship", "2026-12-04")).toBe("- [x] Ship [completion:: 2026-12-04]");
  });

  it("keeps the canonical order", () => {
    setDateFormat("dataview");
    expect(lineEdits.setWhen("- [ ] Ship [due:: 2026-12-03]", day("2026-12-02"))).toBe(
      "- [ ] Ship [scheduled:: 2026-12-02] [due:: 2026-12-03]"
    );
  });

  it("keeps a task's existing format when editing", () => {
    setDateFormat("dataview");
    expect(lineEdits.setDate("- [ ] Ship ⏳ 2026-12-02", "due", day("2026-12-03"))).toBe(
      "- [ ] Ship ⏳ 2026-12-02 📅 2026-12-03"
    );
    setDateFormat("emoji");
    expect(lineEdits.setDate("- [ ] Ship [scheduled:: 2026-12-02]", "due", day("2026-12-03"))).toBe(
      "- [ ] Ship [scheduled:: 2026-12-02] [due:: 2026-12-03]"
    );
  });

  it("replaces and clears dates in either format", () => {
    expect(lineEdits.setWhen("- [ ] Ship (scheduled:: 2026-12-02)", day("2026-12-05"))).toBe(
      "- [ ] Ship [scheduled:: 2026-12-05]"
    );
    expect(lineEdits.reopen("- [x] Ship [completion:: 2026-12-04]")).toBe("- [ ] Ship");
    expect(lineEdits.setTitle("- [ ] Old [due:: 2026-12-03]", "New")).toBe("- [ ] New [due:: 2026-12-03]");
  });
});

describe("convertNoteDates", () => {
  it("converts task lines both ways and skips code and plain text", () => {
    const note = [
      "Due 📅 2026-12-03 in prose",
      "- [ ] Ship ⏳ 2026-12-02 📅 2026-12-03",
      "```",
      "- [ ] Example 📅 2026-12-03",
      "```",
      "- [x] Done ✅ 2026-12-04",
      "- [ ] No dates",
    ].join("\n");
    const toDataview = convertNoteDates(note, "dataview");
    expect(toDataview.tasks).toBe(2);
    expect(toDataview.content.split("\n")).toEqual([
      "Due 📅 2026-12-03 in prose",
      "- [ ] Ship [scheduled:: 2026-12-02] [due:: 2026-12-03]",
      "```",
      "- [ ] Example 📅 2026-12-03",
      "```",
      "- [x] Done [completion:: 2026-12-04]",
      "- [ ] No dates",
    ]);
    expect(convertNoteDates(toDataview.content, "emoji").content).toBe(note);
    expect(convertNoteDates(note, "emoji").tasks).toBe(0);
  });
});

describe("convertAllDates", () => {
  it("counts on a dry run, then converts as one undoable change", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "convert-"));
    try {
      await fs.writeFile(path.join(root, "A.md"), "- [ ] One 📅 2026-12-03\n- [ ] Two 📅 2026-12-04\n");
      await fs.writeFile(path.join(root, "B.md"), "- [ ] Three [due:: 2026-12-05]\n");
      expect(await convertAllDates(root, "dataview", [], true)).toEqual({ tasks: 2, notes: 1 });
      expect(await fs.readFile(path.join(root, "A.md"), "utf8")).toContain("📅");
      await withUndo("Convert", async () => {
        await convertAllDates(root, "dataview");
      });
      expect(await fs.readFile(path.join(root, "A.md"), "utf8")).toBe(
        "- [ ] One [due:: 2026-12-03]\n- [ ] Two [due:: 2026-12-04]\n"
      );
      await undoLast();
      expect(await fs.readFile(path.join(root, "A.md"), "utf8")).toContain("📅 2026-12-03");
    } finally {
      clearUndo();
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
