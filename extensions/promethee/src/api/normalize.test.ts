import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  normalizeGuildReport,
  normalizeGuildStandings,
  normalizeLeaderboard,
  normalizeProfile,
  normalizeReport,
  normalizeTask,
  normalizeTaskList,
  normalizeTaskMutation,
} from "./normalize";

describe("normalize tasks", () => {
  it("reads a task list and its history window", () => {
    const list = normalizeTaskList({
      tasks: [
        {
          id: "1",
          text: "Write the brief",
          completed: false,
          project: { id: "p1", name: "Design" },
          scheduled_date: "2026-12-18",
          due_date: "2026-12-19",
          priority: 3,
          recurrence: { frequency: "weekly" },
          streak: 2,
        },
      ],
      next_cursor: "next",
      window_start_ms: 100,
      locked_before_window: true,
    });
    assert.equal(list?.tasks[0]?.projectName, "Design");
    assert.equal(list?.tasks[0]?.priority, 3);
    assert.equal(list?.nextCursor, "next");
    assert.equal(list?.history.lockedBeforeWindow, true);
  });

  it("accepts JSON-in-text shapes with camelCase aliases", () => {
    const task = normalizeTask({
      taskId: "2",
      title: "Review",
      status: "completed",
      projectName: "Ops",
      priority: "1",
    });
    assert.equal(task?.completed, true);
    assert.equal(task?.priority, 1);
    assert.equal(task?.projectName, "Ops");
  });

  it("rejects a tasks field that is not a list", () => {
    assert.equal(normalizeTaskList({ tasks: "nope" }), undefined);
  });

  it("reads create_task idempotency flags", () => {
    const created = normalizeTaskMutation({ created: false, task: { id: "1", text: "Same" } });
    assert.equal(created.created, false);
    assert.equal(created.task?.text, "Same");
  });
});

describe("normalize profile, report, leaderboard, and guilds", () => {
  it("reads the running session and today", () => {
    const profile = normalizeProfile({
      display_name: "Ada",
      handle: "ada",
      level: 3,
      total_xp: 40,
      current_streak: 1,
      best_streak: 4,
      timezone: "Europe/Paris",
      session: { id: "s1", task_text: "Concentré", elapsed_seconds: 120, paused: false, status: "running" },
      today: { focus_seconds: 0, sessions: 0, completed_tasks: 2 },
    });
    assert.equal(profile?.session?.taskText, "Concentré");
    assert.equal(profile?.today.completedTasks, 2);
    assert.equal(profile?.timezone, "Europe/Paris");
  });

  it("reads a 7-day report", () => {
    const report = normalizeReport({
      groups: [{ key: "2026-12-18", focus_seconds: 600, sessions: 1 }],
      locked_before_window: true,
      window_start_ms: 50,
    });
    assert.equal(report?.groups[0]?.focusSeconds, 600);
    assert.equal(report?.history.windowStartMs, 50);
  });

  it("reads league rank and points to the next league", () => {
    const board = normalizeLeaderboard(
      {
        me: { tier: "Silver", place: 4, score: 1200, points_to_next: 80, display_name: "Ada" },
        window: [{ place: 3, display_name: "Bea", score: 1300, tier: "Silver" }],
      },
      "league"
    );
    assert.equal(board?.rank, 4);
    assert.equal(board?.league, "Silver");
    assert.equal(board?.pointsToNext, 80);
    assert.equal(board?.entries[0]?.isYou, true);
  });

  it("reads guild standings and a weekly report", () => {
    const standings = normalizeGuildStandings({
      guilds: [{ guild_id: "g1", name: "Night Owls", weekly_rank: 3, user_rank: 1 }],
      locked_before_window: true,
    });
    assert.equal(standings?.guilds[0]?.weeklyRank, 3);
    assert.equal(standings?.history.lockedBeforeWindow, true);
    const report = normalizeGuildReport({
      name: "Night Owls",
      total_focus_seconds: 3600,
      active_members: 4,
      user_rank: 1,
      top_members: [{ rank: 1, name: "Ada", focus_seconds: 1800 }],
      top_apps: [{ name: "Cursor", seconds: 900 }],
    });
    assert.equal(report?.members[0]?.name, "Ada");
    assert.equal(report?.apps[0]?.name, "Cursor");
  });
});
