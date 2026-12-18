import { afterEach, describe, expect, it, vi } from "vitest";
import { setDateFormat } from "../api/dateMarkers";
import { priorityRank, readPriority, setPriorityFormat } from "../api/priority";
import { compareTasks, lineEdits, listTasks, parseTasks } from "../api/tasks.service";
import { formatTask } from "../api/captureTask.service";
import { editBlock, toDrafts } from "../api/aiTools.service";
import { setTaskTag } from "../api/taskTag";

vi.mock("@raycast/api");

const parse = (line: string) => parseTasks(line, "Inbox.md", false)[0];

describe("priority", () => {
  afterEach(() => {
    setPriorityFormat("emoji");
    setDateFormat("emoji");
    setTaskTag("", false);
  });

  it("reads all three formats and strips them from the title", () => {
    expect(parse("- [ ] Call mom ⏫ 📅 2026-12-20")).toMatchObject({ title: "Call mom", priority: "high" });
    expect(parse("- [ ] Call mom 🔺️")).toMatchObject({ title: "Call mom", priority: "highest" });
    expect(parse("- [ ] Call mom [priority:: low] [due:: 2026-12-20]")).toMatchObject({
      title: "Call mom",
      priority: "low",
      due: "2026-12-20",
    });
    expect(parse("- [ ] (A) Call mom")).toMatchObject({ title: "Call mom", priority: "highest" });
    expect(parse("- [ ] (C) Call mom")?.priority).toBe("medium");
    expect(parse("- [ ] (Q) Call mom")?.priority).toBe("lowest");
    expect(parse("- [ ] Call mom")?.priority).toBeUndefined();
  });

  it("ignores todo.txt look-alikes that aren't first, lowercase, or missing the space", () => {
    expect(readPriority("Call mom (A) later")).toBeUndefined();
    expect(readPriority("(a) Call mom")).toBeUndefined();
    expect(readPriority("(B)->Submit report")).toBeUndefined();
    expect(parse("- [ ] Call mom (A) later")?.title).toBe("Call mom (A) later");
  });

  it("writes in the preferred format, before the dates", () => {
    const line = "- [ ] Call mom 📅 2026-12-20";
    expect(lineEdits.setPriority(line, "high")).toBe("- [ ] Call mom ⏫ 📅 2026-12-20");
    setPriorityFormat("dataview");
    expect(lineEdits.setPriority(line, "high")).toBe("- [ ] Call mom [priority:: high] 📅 2026-12-20");
    setPriorityFormat("todotxt");
    expect(lineEdits.setPriority(line, "high")).toBe("- [ ] (B) Call mom 📅 2026-12-20");
    expect(lineEdits.setPriority("- [ ] Call mom", "medium")).toBe("- [ ] (C) Call mom");
  });

  it("keeps a task's existing format when changing or clearing it", () => {
    setPriorityFormat("emoji");
    expect(lineEdits.setPriority("- [ ] (B) Call mom", "low")).toBe("- [ ] (D) Call mom");
    expect(lineEdits.setPriority("- [ ] Call mom [priority:: low]", "high")).toBe("- [ ] Call mom [priority:: high]");
    setPriorityFormat("todotxt");
    expect(lineEdits.setPriority("- [ ] Call mom ⏫ 📅 2026-12-20", "low")).toBe("- [ ] Call mom 🔽 📅 2026-12-20");
    expect(lineEdits.setPriority("- [ ] (B) Call mom 📅 2026-12-20", null)).toBe("- [ ] Call mom 📅 2026-12-20");
    expect(lineEdits.setPriority("- [ ] Call mom ⏫ 📅 2026-12-20", null)).toBe("- [ ] Call mom 📅 2026-12-20");
  });

  it("survives rename, dates, waiting, complete and reopen", () => {
    let line = "- [ ] (B) Call mom 📅 2026-12-20";
    line = lineEdits.setTitle(line, "Call mom about the trip");
    expect(line).toBe("- [ ] (B) Call mom about the trip 📅 2026-12-20");
    line = lineEdits.setWaiting(line, true, null);
    line = lineEdits.complete(line, "2026-12-18");
    line = lineEdits.reopen(line);
    expect(parse(line)).toMatchObject({ priority: "high", waiting: true, due: "2026-12-20", status: "open" });

    const emoji = lineEdits.setTitle("- [ ] Call mom 🔼 ⏳ 2026-12-19", "Call dad");
    expect(emoji).toBe("- [ ] Call dad 🔼 ⏳ 2026-12-19");
  });

  it("keeps an unchanged priority exactly as written through edits", () => {
    for (const line of ["- [ ] (Q) Call mom 📅 2026-12-20", "- [ ] Call mom (priority:: HIGH) 📅 2026-12-20"]) {
      const renamed = lineEdits.setTitle(line, "Call mom");
      expect(renamed).toBe(line);
      expect(lineEdits.setPriority(renamed, parse(line)!.priority!)).toBe(line);
      const waiting = lineEdits.setWaiting(line, true, null);
      expect(lineEdits.setWaiting(waiting, false)).toBe(line);
    }
  });

  it("puts todo.txt priority before the task tag", () => {
    setTaskTag("#task", false);
    setPriorityFormat("todotxt");
    const line = lineEdits.setPriority("- [ ] #task Call mom", "highest");
    expect(line).toBe("- [ ] (A) #task Call mom");
    expect(parse(line)).toMatchObject({ priority: "highest", title: "#task Call mom" });
    expect(lineEdits.setTitle(line, "#task Call dad")).toBe("- [ ] (A) #task Call dad");
  });

  it("new tasks get the priority in the preferred format", () => {
    const when = new Date(2026, 11, 19);
    expect(formatTask({ title: "Call mom", when, priority: "high" })).toBe("- [ ] Call mom ⏫ ⏳ 2026-12-19");
    setPriorityFormat("todotxt");
    expect(formatTask({ title: "Call mom", priority: "low" })).toBe("- [ ] (D) Call mom");
    setPriorityFormat("dataview");
    setDateFormat("dataview");
    expect(formatTask({ title: "Call mom", when, priority: "lowest" })).toBe(
      "- [ ] Call mom [priority:: lowest] [scheduled:: 2026-12-19]"
    );
  });

  it("sorts by date, then priority; no priority sits between medium and low", () => {
    expect(priorityRank("medium")).toBeLessThan(priorityRank(undefined));
    expect(priorityRank(undefined)).toBeLessThan(priorityRank("low"));
    const tasks = [
      parse("- [ ] A 🔽"),
      parse("- [ ] B"),
      parse("- [ ] C 🔺"),
      parse("- [ ] D 📅 2026-12-01"),
      parse("- [ ] E ⏫"),
    ];
    expect(tasks.sort(compareTasks).map((t) => t.title)).toEqual(["D", "C", "E", "B", "A"]);
  });

  it("Today, Anytime and Inbox put higher priority first; Upcoming stays in date order", () => {
    const tasks = [
      parse("- [ ] Low today 🔽 ⏳ 2026-12-10"),
      parse("- [ ] Plain today ⏳ 2026-12-12"),
      parse("- [ ] High today ⏫ ⏳ 2026-12-18"),
      parse("- [ ] Overdue 📅 2026-12-01"),
    ];
    expect(listTasks(tasks, "today", "Inbox.md", "2026-12-18").map((t) => t.title)).toEqual([
      "Overdue",
      "High today",
      "Plain today",
      "Low today",
    ]);
    const later = [parse("- [ ] B ⏫ ⏳ 2026-12-25"), parse("- [ ] A ⏳ 2026-12-20")];
    expect(listTasks(later, "upcoming", "Inbox.md", "2026-12-18").map((t) => t.title)).toEqual(["A", "B"]);
  });

  it("AI tools: create validates priority, update sets and clears it", () => {
    const [ok, bad] = toDrafts(
      [
        { title: "Renew passport", priority: "High" },
        { title: "Water plants", priority: "urgent" },
      ],
      [],
      "Inbox.md"
    );
    expect(ok.priority).toBe("high");
    expect(bad.priority).toBeUndefined();
    expect(bad.warnings).toContain('Ignored priority "urgent"');

    const block = ["- [ ] Call mom ⏫", "\t- notes"];
    expect(editBlock(block, { id: "x", priority: "" })).toEqual(block);
    expect(editBlock(block, { id: "x", priority: "lowest" })[0]).toBe("- [ ] Call mom ⏬");
    expect(editBlock(block, { id: "x", priority: "none" })[0]).toBe("- [ ] Call mom");
    expect(() => editBlock(block, { id: "x", priority: "urgent" })).toThrow(/priority must be/);
  });
});
