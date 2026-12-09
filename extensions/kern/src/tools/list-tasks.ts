import { call } from "../kern";
import type { Task } from "../model";

type Input = {
  /**
   * Which of Kern's lists: "today", "inbox" (tasks without a Space), "upcoming" (dated after today),
   * "todo" (To Do: everything that can be picked up now), "later", or "done" (recently completed)
   */
  view: "today" | "inbox" | "upcoming" | "todo" | "later" | "done";
  /**
   * Only the tasks in this Space, by its name. Leave out for all Spaces.
   */
  space?: string;
};

/** The tasks in one of Kern's lists, in the app's order. */
export default async function tool(input: Input) {
  const tasks = await call<Task[]>("list_tasks", { view: input.view, limit: 200 });
  const space = input.space?.trim().toLowerCase();
  return space ? tasks.filter((t) => (t.space ?? "inbox").toLowerCase() === space) : tasks;
}
