import {
  getActiveTimers,
  getTasksForDay,
  withActiveTimers,
} from "../lib/sunsama-client";
import { dayOrToday } from "../lib/date";

type Input = {
  /**
   * The day to list, as YYYY-MM-DD in the user's local timezone. Leave empty
   * for today.
   */
  day?: string;
};

/**
 * List the tasks on a day, in Sunsama's own order.
 *
 * Returns each task's id, title, completion state, planned minutes, tracked
 * minutes, channel, notes (Markdown), linked URL, whether it runs Parallel or
 * Focused, its priority, due date and weekly objective, whether a timer is
 * running, and its subtasks. Call this first to find the id every other tool needs.
 */
export default async function tool(input: Input) {
  const day = dayOrToday(input.day);
  const [{ tasks }, timers] = await Promise.all([
    getTasksForDay(day),
    getActiveTimers().catch(() => []),
  ]);

  return {
    day,
    tasks: withActiveTimers(tasks, timers).map((t) => ({
      id: t.id,
      title: t.title,
      completed: t.completed,
      plannedMinutes: t.timeEstimate,
      trackedMinutes: Math.round(t.trackedSeconds / 60),
      channel: t.channelName,
      notes: t.notes,
      url: t.integrationUrl,
      startTime: t.startTime,
      parallel: t.parallel ?? false,
      priority: t.priority,
      dueDate: t.dueDate,
      objectiveId: t.objectiveId,
      timerRunning: t.isRunning,
      subtasks: t.subtasks.map((s) => ({
        id: s.id,
        title: s.title,
        completed: s.completed,
        plannedMinutes: s.timeEstimate,
        timerRunning: s.isRunning,
      })),
    })),
  };
}
