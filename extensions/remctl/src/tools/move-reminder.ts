import type { Tool } from "@raycast/api";
import { opt } from "../lib/argv";
import { confirmWrite, titlesFor, write } from "../lib/tools";

type Input = {
  /** The reminder to move (numeric id). */
  reminderId: number;
  /** Place it right before this reminder (same list, or same parent for subtasks). */
  beforeId?: number;
  /** Place it right after this reminder. */
  afterId?: number;
  /** Move it to the top. */
  first?: boolean;
  /** Move it to the bottom. */
  last?: boolean;
  /** Make it a subtask of this top-level reminder in the same list. */
  parentId?: number;
  /** Turn a subtask back into an ordinary reminder. */
  topLevel?: boolean;
  /** Reorder inside this custom smart list instead of the reminder's list. */
  smartList?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) =>
  confirmWrite(`Move “${titlesFor([input.reminderId])[0]}”?`, [
    { name: "Before", value: input.beforeId ? titlesFor([input.beforeId])[0] : undefined },
    { name: "After", value: input.afterId ? titlesFor([input.afterId])[0] : undefined },
    { name: "Under", value: input.parentId ? titlesFor([input.parentId])[0] : undefined },
  ]);

/**
 * Change a reminder's position without changing its list: reorder it, nest it under another
 * reminder (indent), or un-nest it (outdent). RemCTL reads the order back and reports verified.
 */
export default async function tool(input: Input) {
  return write([
    "reminder-move",
    String(input.reminderId),
    ...opt("--before", input.beforeId),
    ...opt("--after", input.afterId),
    ...(input.first ? ["--first"] : []),
    ...(input.last ? ["--last"] : []),
    ...opt("--parent", input.parentId),
    ...(input.topLevel ? ["--top-level"] : []),
    ...opt("--smart-list", input.smartList),
    "--private",
  ]);
}
