import { queryTasks, toolContext } from "../api/aiTools.service";

type Input = {
  /**
   * Which tasks to return. Defaults to "open".
   * - today: due or planned today, plus overdue
   * - overdue: due date passed
   * - upcoming: planned or due on a future day
   * - anytime: available now (no future When date), outside the Inbox
   * - inbox: undated tasks in the inbox note
   * - waiting: tagged #waiting (someone else has the ball)
   * - doing: tagged #doing, the one task the user is working on now
   * - open: every open task
   * - completed: completed or cancelled tasks, newest first; from/to filter the completion date
   * - all: open and closed
   */
  list?: "today" | "overdue" | "upcoming" | "anytime" | "inbox" | "waiting" | "doing" | "open" | "completed" | "all";
  /** Words that must all appear in the title, notes or note name. */
  search?: string;
  /** Project title, alias or path from get-projects, a note name, or "Inbox". */
  project?: string;
  /** Area name from get-projects, e.g. "Work". Includes its projects and its tasks with no project. */
  area?: string;
  /** Earliest date, yyyy-mm-dd. Matches the When or due date (completion date for list "completed"). */
  from?: string;
  /** Latest date, yyyy-mm-dd, inclusive. Matches the When or due date (completion date for list "completed"). */
  to?: string;
  /** Only tasks at this priority or higher, e.g. "high" returns high and highest. */
  priority?: "highest" | "high" | "medium" | "low" | "lowest";
  /** Maximum tasks to return. Defaults to 200. */
  limit?: number;
};

/**
 * Get tasks from the user's Markdown tasks folder, filtered by list, area, project, search words and date range.
 * Returns ids for update-task and delete-task, today's date, and the total number of matches.
 */
export default async function tool(input: Input) {
  return queryTasks(await toolContext(), input);
}
