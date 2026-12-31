import { read } from "../lib/tools";

type Input = {
  /** Skip this many results; use nextOffset from the previous page. */
  offset?: number;
};

/** Read reminders that can be recovered. Each has a restoreId for restore-reminder. Paged, 50 at a time. */
export default async function tool(input: Input) {
  return read(["deleted", "--limit", "50", "--offset", String(input.offset ?? 0)]);
}
