import { Tool } from "@raycast/api";
import { call } from "../bearing";

type Input = {
  /** The task id, from find-tasks or get-today. */
  id: string;
  /** The task's title, shown when asking to confirm. */
  title?: string;
  /** Start as YYYY-MM-DDTHH:MM. Leave out for the next free slot. */
  start?: string;
  /** Length in minutes. Leave out for the user's usual block length. */
  minutes?: number;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Block calendar time for this task?",
  info: [
    { name: "Task", value: input.title ?? input.id },
    { name: "Start", value: input.start?.replace("T", " ") ?? "Next free slot" },
    { name: "Length", value: input.minutes ? `${input.minutes} min` : "Your usual block length" },
  ],
});

/** Blocks time on the calendar for a Bearing task. */
export default (input: Input) => call("time_block", { id: input.id, start: input.start, minutes: input.minutes });
