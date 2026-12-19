import type { Tool } from "@raycast/api";
import { capture, changeInfo } from "../lib/ai";
import { preferences, writeItemResult } from "../lib/nirvana";

type Input = {
  /** The user's task title, in their language. */
  title: string;
  /** Exact existing Area from get-areas. Omit to use Default Capture Area. Empty string for explicitly unassigned. */
  area?: string;
  /** Defaults to Inbox. Omit when providing start. */
  list?: "inbox" | "next" | "later" | "someday";
  /** User-provided details. */
  note?: string;
  /** Planned day, YYYY-MM-DD. Schedules the task. */
  start?: string;
  /** Real deadline, YYYY-MM-DD. */
  deadline?: string;
  /** Future ISO 8601 instant with the user's UTC offset. */
  reminder?: string;
  /** Star the task for Focus. Do not combine with start. */
  focus?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const { changes } = capture(input, preferences().captureArea);
  return { message: `Create “${changes.name}” in Nirvana?`, info: changeInfo(changes) };
};

export default async function createTask(input: Input) {
  const { area, changes } = capture(input, preferences().captureArea);
  const result = await writeItemResult(changes, undefined, "task", area);
  return { created: true, ...result, title: changes.name };
}
