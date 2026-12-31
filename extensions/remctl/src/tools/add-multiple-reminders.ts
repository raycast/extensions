import type { Tool } from "@raycast/api";
import { confirmWrite, write } from "../lib/tools";

type Item = {
  title: string;
  /** List name; omit for the default list. */
  list?: string;
  notes?: string;
  /** "YYYY-MM-DD" or "YYYY-MM-DD HH:MM". */
  due?: string;
  priority?: "low" | "medium" | "high";
  url?: string;
  flagged?: boolean;
  /** Same syntax as create-reminder. */
  recurrence?: string;
  alarm?: string;
};

type Input = {
  /** The reminders to create, in order. Use create-reminder for tags, sections, or subtasks. */
  reminders: Item[];
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  confirmWrite(`Create ${input.reminders.length} reminders?`, [
    { name: "Reminders", value: input.reminders.map((item) => item.title).join(", ") },
  ]);

/** Create several plain reminders in one step. The whole batch is validated before anything is written. */
export default async function tool(input: Input) {
  return write(["import", "-"], JSON.stringify(input.reminders));
}
