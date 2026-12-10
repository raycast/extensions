import type { Tool } from "@raycast/api";
import { opt } from "../lib/argv";
import { confirmDestructive, confirmWrite, write } from "../lib/tools";

type Input = {
  /** "edit" replaces the entire filter; see the tool description. */
  action: "create" | "edit" | "pin" | "unpin" | "delete";
  /** The smart list's name. */
  name: string;
  /** Combine filters with all (default) or any. */
  match?: "all" | "any";
  /** Reminders with any of these tags (no # sign). */
  tags?: string[];
  tagMatch?: "all" | "any";
  /** Reminders with any tag at all. */
  anyTag?: boolean;
  flagged?: boolean;
  /** Priorities to include: high, medium, low, none. */
  priorities?: ("high" | "medium" | "low" | "none")[];
  /** Date filter: "any" (has a date) or "today". */
  date?: "any" | "today";
  /** With date "today": include past-due reminders. */
  includePastDue?: boolean;
  /** "YYYY-MM-DD": reminders due on, before, or after this day. */
  dateOn?: string;
  dateBefore?: string;
  dateAfter?: string;
  /** "YYYY-MM-DD,YYYY-MM-DD". */
  dateRange?: string;
  time?: "morning" | "afternoon" | "evening" | "night";
  /** Only reminders from this one list (name). */
  includeList?: string;
  /** Appearance: a color name or "#RRGGBB". */
  color?: string;
  emoji?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  input.action === "delete"
    ? confirmDestructive(`Delete the smart list “${input.name}”?`, [
        { name: "Note", value: "Only the smart list; its reminders stay" },
      ])
    : confirmWrite(`${input.action[0].toUpperCase()}${input.action.slice(1)} the smart list “${input.name}”?`, [
        { name: "Tags", value: input.tags?.join(", ") },
        { name: "Date", value: input.date ?? input.dateOn ?? input.dateRange },
        { name: "Priorities", value: input.priorities?.join(", ") },
        { name: "List", value: input.includeList },
      ]);

/**
 * Create, edit, pin, unpin, or delete a custom smart list. Built-in smart lists can only be pinned.
 * "edit" REPLACES the whole filter with the filters you pass: read the current filter with get-lists
 * first and pass every filter the smart list should keep, plus the change. Appearance alone
 * (color, emoji) can be changed without filters.
 */
export default async function tool(input: Input) {
  if (input.action === "pin" || input.action === "unpin") {
    return write([`list-${input.action}`, "--private", "--json", "--", input.name]);
  }
  if (input.action === "delete")
    return write(["smart-list-delete", "--private", "--force", "--json", "--", input.name]);
  const filters = [
    ...(input.anyTag ? ["--any-tag"] : opt("--tags", input.tags?.length ? input.tags.join(",") : undefined)),
    ...opt("--tag-match", input.tags?.length ? input.tagMatch : undefined),
    ...(input.flagged ? ["--flagged"] : []),
    ...opt("--priority", input.priorities?.length ? input.priorities.join(",") : undefined),
    ...opt("--date", input.date),
    ...(input.includePastDue ? ["--date-today-include-past-due"] : []),
    ...opt("--date-on", input.dateOn),
    ...opt("--date-before", input.dateBefore),
    ...opt("--date-after", input.dateAfter),
    ...opt("--date-range", input.dateRange),
    ...opt("--time", input.time),
    ...opt("--include-list", input.includeList),
  ];
  const appearance = [...opt("--color", input.color), ...opt("--emoji", input.emoji)];
  // RemCTL refuses --match without a filter; an appearance-only edit leaves the filter as it is.
  const match = filters.length ? opt("--match", input.match) : [];
  return write([
    `smart-list-${input.action}`,
    "--private",
    ...match,
    ...filters,
    ...appearance,
    "--json",
    "--",
    input.name,
  ]);
}
