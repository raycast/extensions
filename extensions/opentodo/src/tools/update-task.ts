import { Tool } from "@raycast/api";
import { getOpenTodoClient } from "../api/instance";
import type {
  DayPart,
  EnergyLevel,
  TaskPatchInput,
  TaskPriority,
} from "../api/types";

type Input = {
  /** ID of the task to update */
  taskId: string;
  /** Updated task title */
  title?: string;
  /** Updated Markdown description or notes (pass empty string "" to clear) */
  description?: string;
  /** Due date in YYYY-MM-DD format (pass empty string "" to clear the due date) */
  dueDate?: string;
  /** Due time in 24-hour HH:MM format (pass empty string "" to clear the time while preserving the due date) */
  dueTime?: string;
  /** Hard deadline in YYYY-MM-DD format (pass empty string "" to clear) */
  deadline?: string;
  /** Start date in YYYY-MM-DD format, "someday", or empty string "" to clear */
  start?: string;
  /** Priority from 1 (P1 highest) to 4 (P4 none/default) */
  priority?: number;
  /** Day part: "morning", "afternoon", "evening", or "clear" to remove */
  dayPart?: "morning" | "afternoon" | "evening" | "clear";
  /** Required energy level: "deep", "medium", "low", or "clear" to remove */
  energy?: EnergyLevel | "clear";
  /** Time sector (YYYY-Www, YYYY-MM, or YYYY-Qn) or empty string "" to clear */
  sector?: string;
  /** Time estimate in minutes (pass 0 to clear) */
  estimateMinutes?: number;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Update OpenTodo task ${input.taskId}?`,
});

export default async function updateTaskTool(input: Input) {
  const client = getOpenTodoClient();
  const patch: TaskPatchInput = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.dueDate !== undefined || input.dueTime !== undefined) {
    if (input.dueDate === "") {
      patch.due = null;
    } else if (input.dueDate !== undefined) {
      let existingTz: string | undefined;
      try {
        const current = await client.getTask(input.taskId);
        existingTz = current.due?.tz ?? undefined;
      } catch {
        // Ignore if existing task lookup fails; proceed with supplied date
      }
      patch.due = {
        date: input.dueDate,
        ...(input.dueTime ? { time: input.dueTime } : {}),
        ...(existingTz ? { tz: existingTz } : {}),
      };
    } else if (input.dueTime !== undefined) {
      const current = await client.getTask(input.taskId);
      if (!current.due?.date) {
        throw new Error(
          "Cannot set dueTime on a task without an existing dueDate. Provide dueDate along with dueTime.",
        );
      }
      patch.due = {
        date: current.due.date,
        ...(input.dueTime ? { time: input.dueTime } : {}),
        ...(current.due.tz ? { tz: current.due.tz } : {}),
      };
    }
  }
  if (input.deadline !== undefined) patch.deadline = input.deadline || null;
  if (input.start !== undefined) patch.start = input.start || null;
  if (
    input.priority !== undefined &&
    input.priority >= 1 &&
    input.priority <= 4
  ) {
    patch.priority = Math.round(input.priority) as TaskPriority;
  }
  if (input.dayPart === "evening") {
    patch.evening = true;
    patch.day_part = null;
  } else if (input.dayPart === "morning" || input.dayPart === "afternoon") {
    patch.evening = false;
    patch.day_part = input.dayPart as DayPart;
  } else if (input.dayPart === "clear") {
    patch.evening = false;
    patch.day_part = null;
  }
  if (input.energy !== undefined) {
    patch.energy = input.energy === "clear" ? null : input.energy;
  }
  if (input.sector !== undefined) patch.sector = input.sector || null;
  if (input.estimateMinutes !== undefined)
    patch.estimate_minutes =
      input.estimateMinutes > 0 ? input.estimateMinutes : null;

  const updated = await client.updateTask(input.taskId, patch);
  return {
    id: updated.id,
    title: updated.title,
    priority: updated.priority,
    due: updated.due,
    deadline: updated.deadline,
  };
}
