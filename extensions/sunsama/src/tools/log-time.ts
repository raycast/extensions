import { Tool } from "@raycast/api";
import { addTrackedTime, getTask } from "../lib/sunsama-client";
import { dayOrToday, isAfterDay, todayString } from "../lib/date";
import { checkMinutes } from "../lib/time";

type Input = {
  /** The task id, from get-tasks. */
  taskId: string;
  /** Whole minutes to add to what is already tracked, from 1 to 1440. */
  minutes: number;
  /** The day the work was done, as YYYY-MM-DD. Leave empty for today. */
  day?: string;
  /**
   * A subtask id, from get-tasks. Required once any subtask has tracked time;
   * ask the user which one if it's unclear.
   */
  subtaskId?: string;
};

/** The day to log on, once it and the minutes make sense. */
function checkedDay(input: Input): string {
  checkMinutes(input.minutes, 1, 1440);
  const day = dayOrToday(input.day);
  if (isAfterDay(day, todayString())) {
    throw new Error("Time can't be logged on a future day.");
  }
  return day;
}

/**
 * Add time already worked to a task, without running a timer.
 *
 * Sunsama trims time past the present moment, so less than was asked for may
 * be kept. Its reply says how much was; tell the user that amount.
 */
export default async function tool(input: Input) {
  const day = checkedDay(input);
  const reply = await addTrackedTime(
    input.taskId,
    day,
    input.minutes,
    input.subtaskId?.trim() || undefined,
  );
  return { day, requestedMinutes: input.minutes, reply };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const day = checkedDay(input);
  const task = await getTask(input.taskId);
  const subtask = task?.subtasks.find((s) => s.id === input.subtaskId);
  return {
    message: "Add this tracked time?",
    info: [
      { name: "Task", value: task?.title ?? input.taskId },
      { name: "Subtask", value: subtask?.title ?? input.subtaskId },
      { name: "Time", value: `${input.minutes} minutes` },
      { name: "Day", value: day },
    ],
  };
};
