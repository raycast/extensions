import { Tool } from "@raycast/api";
import { requireBodyVersion } from "../api/compatibility";
import { getOpenTodoClient } from "../api/instance";
import type {
  DayPart,
  EnergyLevel,
  TaskPatchInput,
  TaskPriority,
} from "../api/types";
import { requireWritableText, safeText } from "../lib/e2ee";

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
  /** Start time in 24-hour HH:MM for a dated start. Pass an empty string to clear the time. */
  startTime?: string;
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

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const changes: string[] = [];
  if (input.title !== undefined)
    changes.push(`Replace title with “${safeText(input.title)}”`);
  if (input.description !== undefined)
    changes.push(
      input.description ? "Replace description" : "Clear description",
    );
  const field = (label: string, value?: string) => {
    if (value !== undefined)
      changes.push(
        value && value !== "clear"
          ? `Set ${label} to ${safeText(value)}`
          : `Clear ${label}`,
      );
  };
  if (input.dueDate === "") changes.push("Clear due date and time");
  else {
    field("due date", input.dueDate);
    field("due time", input.dueTime);
  }
  if (input.start === "") changes.push("Clear start date and time");
  else if (input.start === "someday")
    changes.push("Set start to Someday and clear start time");
  else {
    field("start date", input.start);
    field("start time", input.startTime);
  }
  field("deadline", input.deadline);
  if (input.priority !== undefined)
    changes.push(`Set priority to P${input.priority}`);
  field("day part", input.dayPart);
  field("energy", input.energy);
  field("time sector", input.sector);
  if (input.estimateMinutes !== undefined)
    changes.push(
      input.estimateMinutes > 0
        ? `Set estimate to ${input.estimateMinutes} minutes`
        : "Clear estimate",
    );
  return {
    message: [`Update OpenTodo task ${input.taskId}?`, ...changes].join("\n"),
  };
};

export default async function updateTaskTool(input: Input) {
  const client = getOpenTodoClient();
  const patch: TaskPatchInput = {};
  if (input.title !== undefined && !input.title.trim())
    throw new Error("Provide a task title.");
  if (input.dueDate === "" && input.dueTime)
    throw new Error("Provide a due date when setting a due time.");
  const editText = input.title !== undefined || input.description !== undefined;
  const editDue =
    input.dueDate !== "" &&
    (input.dueDate !== undefined || input.dueTime !== undefined);
  const current =
    editText || editDue || (input.startTime && input.start === undefined)
      ? await client.getTask(input.taskId)
      : undefined;
  if (editText) {
    requireWritableText(
      await client.getMe(),
      input.title !== undefined ? current?.title : undefined,
      input.description !== undefined ? current?.description : undefined,
    );
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description;
  }
  if (input.dueDate === "") {
    patch.due = null;
  } else if (editDue) {
    const date = input.dueDate ?? current?.due?.date;
    if (!date) throw new Error("Provide a due date when setting a due time.");
    const time = input.dueTime ?? current?.due?.time;
    const tz = current?.due?.tz;
    patch.due = {
      date,
      ...(time ? { time } : {}),
      ...(time && tz ? { tz } : {}),
    };
  }
  if (input.startTime !== undefined) {
    const start = input.start ?? current?.start;
    if (input.startTime && (!start || start === "someday")) {
      throw new Error("Provide a start date when setting a start time.");
    }
    patch.start_time = input.startTime || null;
  }
  if (input.deadline !== undefined) patch.deadline = input.deadline || null;
  if (input.start !== undefined) patch.start = input.start || null;
  if (input.priority !== undefined) {
    if (
      !Number.isInteger(input.priority) ||
      input.priority < 1 ||
      input.priority > 4
    ) {
      throw new Error("Priority must be a whole number from 1 to 4.");
    }
    patch.priority = input.priority as TaskPriority;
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

  if (!Object.keys(patch).length)
    throw new Error("Provide at least one task change.");
  const updated =
    patch.description !== undefined
      ? await client.updateTask(input.taskId, patch, {
          ifMatch: requireBodyVersion(current?.body_version),
        })
      : await client.updateTask(input.taskId, patch);
  return {
    id: updated.id,
    title: safeText(updated.title),
    priority: updated.priority,
    due: updated.due,
    deadline: updated.deadline,
    start: updated.start,
    start_time: updated.start_time,
  };
}
