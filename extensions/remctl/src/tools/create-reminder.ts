import type { Tool } from "@raycast/api";
import { addArgs } from "../lib/argv";
import { confirmWrite, write } from "../lib/tools";

type Input = {
  /** The reminder's title. Don't put tags, dates, or priority marks in it; use the fields. */
  title: string;
  /** List name. Omit for the default list. */
  list?: string;
  /** Numeric list id, when names are ambiguous. */
  listId?: number;
  notes?: string;
  /**
   * Due date in local time: "YYYY-MM-DD" for all-day, or "YYYY-MM-DD HH:MM" for a time.
   * Compute it from today's date; don't pass phrases.
   */
  due?: string;
  priority?: "low" | "medium" | "high";
  flagged?: boolean;
  /** Urgent: breaks through Focus with an alarm. */
  urgent?: boolean;
  /**
   * Repeat rule (needs a due date): "daily", "weekly", "monthly", "yearly", "weekly mon,wed,fri",
   * "monthly 1,15", "monthly last-fri", "monthly 2nd-tue", with an optional interval like "weekly x2".
   */
  recurrence?: string;
  /** Alert before the due date: "15m", "1h", "1d"; or an ISO date-time for a fixed alert. */
  alarm?: string;
  /** Reminders' Early Reminder: "15m", "1h", "2d", "1w", or "1mo" before the due date. */
  earlyReminder?: string;
  /** A web URL or app link to attach as a rich link. */
  url?: string;
  /** Tags without the # sign. */
  tags?: string[];
  /** An existing section's name in the list. */
  section?: string;
  /** Create this section in the list and put the reminder in it. */
  newSection?: string;
  /** Subtask titles, in order. */
  subtasks?: string[];
  /** In a shared list: a person's name or email from get-list-details, or "me". */
  assign?: string;
  /** Location alarm: a full street address with town. Check it with lookup-location first. */
  locationAddress?: string;
  /** For a location alarm: remind when arriving (default) or leaving. */
  proximity?: "arriving" | "leaving";
  /** Show the reminder when messaging this person: a phone number, email, or contact name. */
  messagingContact?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  confirmWrite(`Create “${input.title}”?`, [
    { name: "List", value: input.list },
    { name: "Due", value: input.due },
    { name: "Repeats", value: input.recurrence },
    { name: "Priority", value: input.priority },
    { name: "Tags", value: input.tags?.map((tag) => `#${tag}`).join(" ") },
    { name: "Subtasks", value: input.subtasks?.join(", ") },
  ]);

/** Create one reminder. Returns its numeric id (`numericId`) and any warnings. */
export default async function tool(input: Input) {
  // The Reminders Features preference limits the extension's forms, not the AI (see README).
  return write(addArgs(input, { allowPrivate: true }));
}
