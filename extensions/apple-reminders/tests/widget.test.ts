import assert from "node:assert";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { Color } from "@raycast/api";

import { filterAndSortWidgetReminders, formatWidgetSubtitle } from "../src/helpers/widget";
import type { Reminder } from "../src/hooks/useData";

const FIXED_MIDDAY = new Date(2026, 11, 5, 12, 0, 0);

function makeReminder(id: string, overrides: Partial<Reminder> = {}): Reminder {
  return {
    id,
    openUrl: `x-apple-reminderkit://REMCDReminder/${id}`,
    title: id,
    notes: "",
    dueDate: null,
    isCompleted: false,
    priority: null,
    completionDate: "",
    isRecurring: "",
    recurrenceRule: "",
    list: { id: "work", title: "Work", color: "#00f" },
    ...overrides,
  };
}

function isoOffsetMinutes(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: FIXED_MIDDAY });
});

afterEach(() => {
  mock.timers.reset();
});

describe("filterAndSortWidgetReminders", () => {
  it("excludes completed reminders and sorts overdue before upcoming", () => {
    const items = [
      makeReminder("completed", { isCompleted: true, dueDate: isoOffsetMinutes(-60) }),
      makeReminder("later", { dueDate: isoOffsetMinutes(60) }),
      makeReminder("overdue", { dueDate: isoOffsetMinutes(-30) }),
      makeReminder("soon", { dueDate: isoOffsetMinutes(10) }),
    ];

    const result = filterAndSortWidgetReminders(items, { filter: "today" });
    assert.deepStrictEqual(
      result.map((r) => r.id),
      ["overdue", "soon", "later"],
    );
  });

  it("filters by listName case-insensitively", () => {
    const items = [
      makeReminder("a", { list: { id: "1", title: "Work", color: "#00f" } }),
      makeReminder("b", { list: { id: "2", title: "Personal", color: "#0f0" } }),
    ];

    const result = filterAndSortWidgetReminders(items, { filter: "all", listName: "  personal " });
    assert.deepStrictEqual(
      result.map((r) => r.id),
      ["b"],
    );
  });

  it("filters high-priority and caps at limit", () => {
    const items = [
      makeReminder("low", { priority: "low" }),
      makeReminder("high1", { priority: "high" }),
      makeReminder("high2", { priority: "high" }),
    ];

    const result = filterAndSortWidgetReminders(items, { filter: "high-priority", limit: 1 });
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].id, "high1");
  });
});

describe("formatWidgetSubtitle", () => {
  it("highlights overdue reminders in red and appends list title when enabled", () => {
    const r = makeReminder("late", { dueDate: isoOffsetMinutes(-120) });
    const subtitle = formatWidgetSubtitle(r, true);
    assert.strictEqual(typeof subtitle, "object");
    if (typeof subtitle === "object" && subtitle !== null) {
      assert.ok(subtitle.value.includes("Work"));
      assert.strictEqual(subtitle.color, Color.Red);
    }
  });

  it("falls back to list title or notes when there is no due date", () => {
    const r = makeReminder("undated", { notes: "Buy milk and eggs" });
    assert.strictEqual(formatWidgetSubtitle(r, true), "Work");
    assert.strictEqual(formatWidgetSubtitle(r, false), "Buy milk and eggs");
  });
});
