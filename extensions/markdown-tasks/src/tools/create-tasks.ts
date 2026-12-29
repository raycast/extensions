import { Tool } from "@raycast/api";
import { createTasks, describeDraft, prepareDrafts, toolContext } from "../api/aiTools.service";

type Input = {
  /** One or more tasks to add. Send every task from one request in a single call. */
  tasks: {
    /** What to do, clear enough to act on without the notes, usually under 12 words, e.g. "Email Dan the NetSuite report". For waiting tasks, what you're waiting for and from whom, e.g. "Signed contract from Alex". */
    title: string;
    /** Detail that would make the title long, as short lines separated by \n: context, steps, who, why, links, where it came from. */
    notes?: string;
    /** Project title, alias or path from get-projects. Omit for the Inbox or when using area. */
    project?: string;
    /** Area name from get-projects, for a task in that area with no project. Omit when the task goes in a project. */
    area?: string;
    /** The day the user plans to do it, yyyy-mm-dd. For waiting tasks, the follow-up day. */
    when?: string;
    /** Deadline, yyyy-mm-dd. Only when the user gives a deadline. */
    due?: string;
    /** Only when the user states or clearly implies it ("urgent", "top priority", "low priority"). Omit otherwise. */
    priority?: "highest" | "high" | "medium" | "low" | "lowest";
    /** True when someone else has to act first. Adds #waiting and a default follow-up day. */
    waiting?: boolean;
  }[];
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const drafts = await prepareDrafts(await toolContext(), input.tasks);
  return {
    message: drafts.length === 1 ? "Add this task?" : `Add ${drafts.length} tasks?`,
    info: drafts.map((d) => ({ name: d.title, value: describeDraft(d) })),
  };
};

/**
 * Add tasks to the user's Markdown notes, under the tasks heading of a project note or the Inbox.
 * Returns each created task with its id and open link, plus warnings for anything that was adjusted.
 */
export default async function tool(input: Input) {
  return createTasks(await toolContext(), input.tasks);
}
