import { read } from "../lib/tools";

type Input = {
  /** The reminder's numeric id. */
  reminderId: number;
  /** Also look in Recently Deleted. */
  includeDeleted?: boolean;
};

/** Read everything about one reminder: notes, dates, repeat rule, alerts, tags, links, section, and subtasks. */
export default async function tool(input: Input) {
  return read(["info", String(input.reminderId), ...(input.includeDeleted ? ["--include-deleted"] : [])]);
}
