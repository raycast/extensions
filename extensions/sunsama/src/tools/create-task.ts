import { createTask, rememberLastChannel } from "../lib/sunsama-client";
import { connectedSession } from "../lib/mcp";
import { dayOrToday, parseDay } from "../lib/date";
import { checkMinutes } from "../lib/time";

type Input = {
  /**
   * The task title. Optional when `url` is given — Sunsama then titles the
   * task from the linked item.
   */
  title?: string;
  /**
   * The day to add it to, as YYYY-MM-DD in the user's local timezone. Leave
   * empty for today.
   */
  day?: string;
  /** Notes for the task, in Markdown. */
  notes?: string;
  /**
   * The channel name to file it under. Use the exact name from get-channels.
   * Leave empty to let Sunsama pick (it does for linked items).
   */
  channel?: string;
  /** Planned time in whole minutes. */
  timeEstimate?: number;
  /** Subtask titles, one per line, in order. */
  // A string, not string[]: see add-subtasks.ts.
  subtasks?: string;
  /**
   * A link to attach natively — Trello, GitHub, Todoist, ClickUp, Jira,
   * Linear, Asana, Notion, Gmail, Slack, or any web page.
   */
  url?: string;
  /** Where the task lands in the day. Defaults to the top. */
  position?: "top" | "bottom";
  /**
   * true to run the task in Parallel, alongside other Parallel tasks. Only set
   * it when the user asks for that; tasks are Focused by default.
   */
  parallel?: boolean;
  /** Priority for the day. Only set it when the user gives one. */
  priority?: "urgent" | "important" | "normal" | "low";
  /** A deadline as YYYY-MM-DD, not the day the task is planned for. */
  dueDate?: string;
  /** The weekly objective to link it to, by id from get-objectives. */
  objectiveId?: string;
};

/**
 * Add a task to Sunsama.
 *
 * Give a title, a link, or both. A link becomes a proper linked task with the
 * provider's icon and a click-through to the original.
 */
export default async function tool(input: Input) {
  if (!input.title?.trim() && !input.url?.trim()) {
    throw new Error("Give a title or a url.");
  }

  const session = await connectedSession();
  const created = await createTask({
    title: input.title,
    day: dayOrToday(input.day),
    notes: input.notes,
    channel: input.channel,
    timeEstimate:
      typeof input.timeEstimate === "number"
        ? checkMinutes(input.timeEstimate)
        : undefined,
    subtasks: input.subtasks
      ?.split("\n")
      .map((title) => title.trim())
      .filter(Boolean)
      .map((title) => ({ title })),
    url: input.url,
    position: input.position,
    parallel: input.parallel,
    priority: input.priority,
    dueDate: input.dueDate?.trim() ? parseDay(input.dueDate) : undefined,
    objectiveId: input.objectiveId?.trim() || undefined,
  });

  await rememberLastChannel(input.channel || created.channel || "", session);
  return {
    id: created.id,
    title: created.title,
    channel: input.channel || created.channel,
  };
}
