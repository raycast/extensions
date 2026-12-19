import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { AttemptId } from "./attempt";
import { formatIsoDate, startOfZonedDay, timeZoneOffsetMs, todayIso } from "./dates";
import { priorityLabel, recurrenceLabel } from "./format";
import { emptyTaskTitle, groupTasksByProject, taskQuery } from "./tasks";
import type { Task } from "../api/types";

describe("dates", () => {
  it("uses the calendar day in the user's timezone", () => {
    const nearMidnight = new Date("2026-12-18T23:30:00.000Z");
    assert.equal(todayIso("Europe/Paris", nearMidnight), "2026-12-19");
    assert.equal(todayIso("America/New_York", nearMidnight), "2026-12-18");
    const start = startOfZonedDay("2026-12-18", "Europe/Paris");
    assert.equal(todayIso("Europe/Paris", new Date(start)), "2026-12-18");
    assert.equal(todayIso("Europe/Paris", new Date(start - 1)), "2026-12-17");
    assert.equal(timeZoneOffsetMs("UTC", Date.UTC(2026, 0, 1)), 0);
  });

  it("formats dates in US English", () => {
    assert.equal(formatIsoDate("2026-12-18"), "Dec 18, 2026");
  });
});

describe("tasks", () => {
  it("maps filters to Promethee queries", () => {
    assert.deepEqual(taskQuery("open", { showCompleted: false, today: "2026-12-18" }), {
      status: "open",
      scheduled_date: undefined,
      priority_min: undefined,
      limit: 100,
    });
    assert.equal(taskQuery("today", { showCompleted: true, today: "2026-12-18" }).status, "all");
    assert.equal(taskQuery("today", { showCompleted: true, today: "2026-12-18" }).scheduled_date, "2026-12-18");
    assert.equal(taskQuery("high", { showCompleted: false, today: "2026-12-18" }).priority_min, 3);
    assert.equal(taskQuery("open", { showCompleted: true, today: "2026-12-18" }).status, "all");
    assert.equal(emptyTaskTitle("open"), "No open tasks");
  });

  it("groups tasks by project and keeps tasks without a project last", () => {
    const tasks: Task[] = [
      { id: "1", text: "Loose", completed: false },
      { id: "2", text: "Mark", completed: false, projectName: "Brand" },
      { id: "3", text: "Type", completed: true, projectName: "Brand" },
    ];
    const groups = groupTasksByProject(tasks);
    assert.deepEqual(
      groups.map((group) => group.title),
      ["Brand", "No Project"]
    );
    assert.equal(groups[0]?.tasks.length, 2);
  });
});

describe("attempt ids", () => {
  it("reuses the id for the same payload and changes it when the payload changes", () => {
    const attempt = new AttemptId();
    const first = attempt.next({ text: "Ship" });
    assert.equal(attempt.next({ text: "Ship" }), first);
    assert.notEqual(attempt.next({ text: "Ship again" }), first);
  });
});

describe("labels", () => {
  it("names priorities and recurrence", () => {
    assert.deepEqual([priorityLabel(1), priorityLabel(2), priorityLabel(3)], ["Low", "Medium", "High"]);
    assert.equal(recurrenceLabel({ frequency: "weekly" }), "Weekly");
    assert.equal(recurrenceLabel(null), "Does not repeat");
  });
});

describe("extension package", () => {
  it("matches the v1 manifest and keeps secrets out of preferences", () => {
    const manifest = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
      name: string;
      title: string;
      author: string;
      license: string;
      platforms: string[];
      categories: string[];
      commands: { name: string; mode: string }[];
      preferences: { type: string; name: string }[];
      scripts: Record<string, string>;
    };
    assert.equal(manifest.name, "promethee");
    assert.equal(manifest.title, "Promethee");
    assert.equal(manifest.author, "baptiste-jn");
    assert.equal(manifest.license, "MIT");
    assert.deepEqual(manifest.platforms, ["macOS"]);
    assert.deepEqual(manifest.categories, ["Productivity"]);
    assert.deepEqual(
      manifest.commands.map((command) => command.name),
      [
        "my-tasks",
        "create-task",
        "focus-status",
        "add-daily-note",
        "add-session-note",
        "leaderboard",
        "my-guilds",
        "open-promethee",
      ]
    );
    assert.equal(manifest.commands.find((command) => command.name === "open-promethee")?.mode, "no-view");
    assert.ok(
      manifest.commands
        .filter((command) => command.name !== "open-promethee")
        .every((command) => command.mode === "view")
    );
    assert.ok(
      manifest.preferences.some(
        (preference) => preference.name === "defaultTaskFilter" && preference.type === "dropdown"
      )
    );
    assert.ok(
      manifest.preferences.some(
        (preference) => preference.name === "showCompletedTasks" && preference.type === "checkbox"
      )
    );
    assert.ok(manifest.preferences.every((preference) => preference.type !== "password"));
    for (const script of ["build", "dev", "lint", "publish", "test"]) {
      assert.ok(manifest.scripts[script]);
    }
  });

  it("uses a 512 by 512 icon", () => {
    const png = readFileSync(new URL("../../assets/extension-icon.png", import.meta.url));
    assert.equal(png.readUInt32BE(16), 512);
    assert.equal(png.readUInt32BE(20), 512);
  });

  it("keeps network calls in the API layer and does not invite guild members", () => {
    const files = [
      "../my-tasks.tsx",
      "../create-task.tsx",
      "../focus-status.tsx",
      "../add-daily-note.tsx",
      "../add-session-note.tsx",
      "../leaderboard.tsx",
      "../my-guilds.tsx",
      "../open-promethee.ts",
      "../components/task-form.tsx",
      "../components/task-detail.tsx",
      "../components/feedback.tsx",
      "../lib/open-promethee.ts",
    ];
    for (const file of files) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      assert.doesNotMatch(source, /\bfetch\s*\(/);
      assert.doesNotMatch(source, /invite_to_guild/);
      assert.doesNotMatch(source, /promethee\.db/);
    }
  });
});
