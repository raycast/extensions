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
  title?: string;
  description?: string;
  /** Due date YYYY-MM-DD (or empty string to clear) */
  dueDate?: string;
  /** Due time HH:MM */
  dueTime?: string;
  /** Hard deadline YYYY-MM-DD (or empty string to clear) */
  deadline?: string;
  /** Start date YYYY-MM-DD, "someday", or empty string to clear */
  start?: string;
  /** Priority 1 (highest) to 4 (none) */
  priority?: number;
  /** Day part: morning, afternoon, evening, or clear */
  dayPart?: "morning" | "afternoon" | "evening" | "clear";
  energy?: EnergyLevel | "clear";
  /** Time sector (YYYY-Www, YYYY-MM, YYYY-Qn) or empty string to clear */
  sector?: string;
  estimateMinutes?: number;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Update OpenTodo task ${input.taskId}?`,
});

export default async function updateTaskTool(input: Input) {
  const patch: TaskPatchInput = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.dueDate !== undefined) {
    patch.due = input.dueDate
      ? {
          date: input.dueDate,
          ...(input.dueTime ? { time: input.dueTime } : {}),
        }
      : null;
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
    patch.estimate_minutes = input.estimateMinutes;

  const updated = await getOpenTodoClient().updateTask(input.taskId, patch);
  return {
    id: updated.id,
    title: updated.title,
    priority: updated.priority,
    due: updated.due,
    deadline: updated.deadline,
  };
}
