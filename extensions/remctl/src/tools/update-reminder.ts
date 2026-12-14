import type { Tool } from "@raycast/api";
import { editArgs, type ReminderFields } from "../lib/argv";
import { confirmWrite, titlesFor, write } from "../lib/tools";

type Input = {
  /** The reminder's numeric id. */
  reminderId: number;
  title?: string;
  /** Replaces the notes; "" clears them. */
  notes?: string;
  /** "YYYY-MM-DD", "YYYY-MM-DD HH:MM", or "clear". */
  due?: string;
  priority?: "none" | "low" | "medium" | "high";
  flagged?: boolean;
  urgent?: boolean;
  /** Repeat rule (same syntax as create-reminder) or "clear". */
  recurrence?: string;
  /** "15m", "1h", "1d", an ISO date-time, or "clear". */
  alarm?: string;
  /** "15m", "1h", "2d", "1w", "1mo", or "clear". */
  earlyReminder?: string;
  /** Move to this list (name). A move of a reminder with subtasks, or into a shared list, returns a new id. */
  list?: string;
  listId?: number;
  /** Move into this existing section of the reminder's list. */
  section?: string;
  /** Create a section and move the reminder into it. */
  newSection?: string;
  /** Take the reminder out of its section. */
  noSection?: boolean;
  /** Add these tags (no # sign). */
  addTags?: string[];
  /** Replace every tag with these. */
  setTags?: string[];
  removeTags?: string[];
  /** Add a link. */
  addUrl?: string;
  /** Replace every link with this one. */
  setUrl?: string;
  clearUrls?: boolean;
  /** Add subtasks after the existing ones. */
  addSubtasks?: string[];
  /** In a shared list: a person's name or email, or "me". */
  assign?: string;
  unassign?: boolean;
  /** Location alarm address; check it with lookup-location first. */
  locationAddress?: string;
  proximity?: "arriving" | "leaving";
  messagingContact?: string;
};

function fields(input: Input): ReminderFields {
  return {
    title: input.title,
    notes: input.notes,
    due: input.due,
    priority: input.priority,
    flagged: input.flagged,
    urgent: input.urgent,
    recurrence: input.recurrence,
    alarm: input.alarm,
    earlyReminder: input.earlyReminder,
    list: input.list,
    listId: input.listId,
    section: input.section,
    newSection: input.newSection,
    noSection: input.noSection,
    tags: input.addTags,
    setTags: input.setTags,
    removeTags: input.removeTags,
    url: input.addUrl,
    setUrl: input.setUrl,
    clearUrls: input.clearUrls,
    subtasks: input.addSubtasks,
    assign: input.assign,
    unassign: input.unassign,
    locationAddress: input.locationAddress,
    proximity: input.proximity,
    messagingContact: input.messagingContact,
  };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const changes = Object.entries(input)
    .filter(([key, value]) => key !== "reminderId" && value !== undefined)
    .map(([name, value]) => ({ name, value: Array.isArray(value) ? value.join(", ") : String(value) }));
  return confirmWrite(`Update “${titlesFor([input.reminderId])[0]}”?`, changes);
};

/**
 * Change any fields of one reminder. Only pass the fields to change. A list move can't be
 * combined with other changes when RemCTL has to copy the reminder; then move first, and edit the new id.
 */
export default async function tool(input: Input) {
  // The Reminders Features preference limits the extension's forms, not the AI (see README).
  const { args, flagCommand } = editArgs(input.reminderId, fields(input), { allowPrivate: true });
  const results = [];
  if (args) results.push(await write(args));
  if (flagCommand) results.push(await write(flagCommand));
  return results.length === 1 ? results[0] : { results };
}
