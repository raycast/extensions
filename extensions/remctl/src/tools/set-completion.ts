import type { Tool } from "@raycast/api";
import { confirmWrite, titlesFor, write } from "../lib/tools";

type Input = {
  /** Numeric reminder ids (up to 50). */
  reminderIds: number[];
  /** true marks them done; false marks them not done. Defaults to true. */
  completed?: boolean;
  /** When it was done: "YYYY-MM-DD" or "YYYY-MM-DD HH:MM". Only with completed true; not for repeating reminders. */
  completionDate?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  input.reminderIds.length > 1
    ? {
        message: `${input.completed === false ? "Reopen" : "Complete"} ${input.reminderIds.length} reminders?`,
        info: [{ name: "Reminders", value: titlesFor(input.reminderIds).join("\n") }],
      }
    : confirmWrite(`${input.completed === false ? "Reopen" : "Complete"} “${titlesFor(input.reminderIds)[0]}”?`);

/**
 * Mark reminders done or not done. Completing a repeating reminder moves it to its next date.
 * The result lists succeeded, failed, and uncertain ids; check uncertain ones with get-reminder before retrying.
 */
export default async function tool(input: Input) {
  const done = input.completed !== false;
  const ids = input.reminderIds.map(String);
  return write([
    done ? "done" : "undone",
    ...ids,
    ...(ids.length > 1 ? ["--batch"] : []),
    ...(done && input.completionDate ? ["--date", input.completionDate] : []),
  ]);
}
